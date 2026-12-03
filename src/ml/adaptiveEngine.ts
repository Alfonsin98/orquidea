import { LIGHT_LABELS, ORCHID_CATALOG, SUBSTRATE_RETENTION_FACTOR } from '../data/orchidCatalog';
import {
  AdaptiveTip,
  BloomOptimizationInsight,
  CareLog,
  FeatureAttribution,
  GlobalMLCollectionStats,
  HealthRiskPrediction,
  Orchid,
  OrchidMLPrediction,
  TipFeedbackRecord,
} from '../types/orchid';
import {
  clamp,
  computeLinearTrendSlope,
  computeZScoreAnomaly,
  dotProduct,
  predictiveStdForPoint,
  solveBayesianRidge,
  solveBayesianRidgeWithUncertainty,
  weightedEuclideanSimilarity,
} from './mathUtils';

/**
 * Normaliza las variables microclimáticas y de manejo en un vector numérico
 * para la regresión adaptativa de riego y abonado.
 */
function extractWaterFeatures(
  orchid: Orchid,
  currentTempDayC: number,
  currentHumidityPct: number,
  lightIntensity: number
): number[] {
  const genusProfile = ORCHID_CATALOG[orchid.genus] ?? ORCHID_CATALOG.Phalaenopsis;
  const substrateFactor = SUBSTRATE_RETENTION_FACTOR[orchid.substrate]?.factor ?? 1.0;
  const potSizeFactor = clamp(orchid.potSizeCm / 12, 0.6, 2.0);
  const tempDeltaFromBaseline = (currentTempDayC - 22) / 10; // >0 acelera evaporación
  const humidityDeltaFromBaseline = (currentHumidityPct - 60) / 30; // >0 alenta secado
  const lightFactor = (lightIntensity - 0.6) * 1.5; // mayor luz -> mayor transpiración
  const potTransparentBonus = orchid.potTransparent ? -0.1 : 0.1;

  return [
    1.0, // sesgo / intercepto
    genusProfile.baseWaterDays / 8.0,
    substrateFactor,
    potSizeFactor,
    tempDeltaFromBaseline,
    humidityDeltaFromBaseline,
    lightFactor,
    potTransparentBonus,
  ];
}

/**
 * Pesos botánicos a priori para el intervalo de riego (días normalizados):
 * Intercepto base ~8 días, modificado por retención del sustrato, tamaño de maceta, calor y humedad.
 */
const WATER_PRIOR_BETA = [
  8.0, // base en corteza 12cm a 22°C y 60% HR
  1.0, // factor de género
  4.5, // factor de sustrato (esfagno retiene más -> suma días)
  2.2, // tamaño de maceta (más grande -> más días)
  -2.0, // temperatura alta (acelera evaporación -> resta días)
  2.5, // humedad alta (alenta evaporación -> suma días)
  -1.5, // luz intensa (aumenta transpiración -> resta días)
  -0.5, // maceta transparente aireada
];

/**
 * Calcula los intervalos históricos observados entre riegos exitosos
 * y los integra con la retroalimentación del usuario ('too_early', 'too_late', 'helpful').
 */
function buildWaterTrainingData(
  orchid: Orchid,
  logs: CareLog[],
  feedbackList: TipFeedbackRecord[]
): { X: number[][]; y: number[]; weights: number[] } {
  const X: number[][] = [];
  const rawY: number[] = [];
  const rawWeights: number[] = [];

  const waterLogs = logs
    .filter((l) => l.orchidId === orchid.id && l.watered)
    .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());

  for (let i = 1; i < waterLogs.length; i++) {
    const prev = waterLogs[i - 1];
    const curr = waterLogs[i];
    const diffDays =
      (new Date(curr.recordedAt).getTime() - new Date(prev.recordedAt).getTime()) /
      (1000 * 60 * 60 * 24);

    if (diffDays >= 1 && diffDays <= 45) {
      const lightScore = LIGHT_LABELS[curr.lightLevel]?.intensityScore ?? 0.65;
      const features = extractWaterFeatures(
        orchid,
        curr.tempDayC || orchid.baselineTempDayC,
        curr.humidityPct || orchid.baselineHumidityPct,
        lightScore
      );
      X.push(features);

      // Si en ese riego la raíz estaba plateada y sana, peso alto; si estaba marrón, menor peso
      let sampleWeight = 1.0;
      if (curr.rootCondition === 'plateadas_secas') {
        sampleWeight = 1.4; // Momento ideal de riego detectado
      } else if (curr.rootCondition === 'verdes_hidratadas') {
        sampleWeight = 0.6; // Riego preventivo cuando aún había humedad
      } else if (curr.rootCondition === 'marrones_blandas') {
        sampleWeight = 0.3; // Posible asfixia radicular
      }

      rawY.push(diffDays);
      rawWeights.push(sampleWeight);
    }
  }

  // Incorporar señales de feedback del usuario para corregir el modelo
  const relevantFeedback = feedbackList.filter(
    (f) => f.orchidId === orchid.id && f.category === 'riego'
  );
  for (const fb of relevantFeedback) {
    if (fb.recordedIntervalDays && fb.recordedIntervalDays > 0) {
      const features = extractWaterFeatures(
        orchid,
        orchid.baselineTempDayC,
        orchid.baselineHumidityPct,
        LIGHT_LABELS[orchid.defaultLight]?.intensityScore ?? 0.65
      );
      let targetInterval = fb.recordedIntervalDays;
      let weight = 1.8;

      if (fb.feedback === 'too_early') {
        targetInterval += 2.0; // El usuario consideró que el aviso fue prematuro
      } else if (fb.feedback === 'too_late') {
        targetInterval = Math.max(1, targetInterval - 2.0); // El usuario notó la planta ya muy seca
      } else if (fb.feedback === 'helpful') {
        weight = 2.2;
      }

      X.push(features);
      rawY.push(targetInterval);
      rawWeights.push(weight);
    }
  }

  return { X, y: rawY, weights: rawWeights };
}

/**
 * Evalúa los riesgos fisiológicos basados en el historial y morfología.
 */
export function evaluateHealthRisks(
  orchid: Orchid,
  recentLogs: CareLog[]
): HealthRiskPrediction[] {
  const risks: HealthRiskPrediction[] = [];
  const latestLog = recentLogs[0];
  const genusProfile = ORCHID_CATALOG[orchid.genus] ?? ORCHID_CATALOG.Phalaenopsis;

  // 1. Riesgo de Pudrición de Raíces / Asfixia
  let rotScore = 0;
  const rotSignals: string[] = [];
  if (latestLog) {
    if (latestLog.rootCondition === 'marrones_blandas') {
      rotScore += 0.55;
      rotSignals.push('Presencia de raíces marrones o blandas en la última revisión');
    }
    if (latestLog.photoMetrics && latestLog.photoMetrics.targetPart === 'raices') {
      if (latestLog.photoMetrics.necrosisRatio > 0.18) {
        rotScore += 0.3;
        rotSignals.push(
          `Análisis visual de raíces detectó ${Math.round(latestLog.photoMetrics.necrosisRatio * 100)}% de tejido oscuro/necrótico`
        );
      }
    }
  }

  // Frecuencia excesiva de riegos en sustratos densos
  const waterLogsIn30Days = recentLogs.filter((l) => {
    const ageDays = (Date.now() - new Date(l.recordedAt).getTime()) / (1000 * 60 * 60 * 24);
    return ageDays <= 30 && l.watered;
  });
  if (orchid.substrate === 'musgo_sphagnum' && waterLogsIn30Days.length >= 7) {
    rotScore += 0.35;
    rotSignals.push('Riegos muy frecuentes en musgo Sphagnum sin permitir aireación');
  }
  rotScore *= genusProfile.rotSensitivity;

  if (rotScore >= 0.35) {
    risks.push({
      riskId: 'root_rot',
      title: 'Riesgo de Pudrición Radicular',
      probability: clamp(Number(rotScore.toFixed(2)), 0.1, 0.95),
      severity: rotScore > 0.65 ? 'alto' : 'moderado',
      signals: rotSignals,
      correctiveAction:
        'Suspende riegos inmediatos, asegura drenaje total y espera a que el velamen seque a tono plateado. Si el sustrato huele agrio, trasplanta a corteza fresca.',
    });
  }

  // 2. Riesgo de Deshidratación
  let dehydScore = 0;
  const dehydSignals: string[] = [];
  if (latestLog) {
    if (latestLog.leafCondition === 'arrugadas_flacidas') {
      dehydScore += 0.45;
      dehydSignals.push('Hojas arrugadas o pérdida de turgencia foliar');
    }
    if (latestLog.pseudobulbCondition === 'muy_arrugados') {
      dehydScore += 0.45;
      dehydSignals.push('Pseudobulbos fuertemente surcados/desinflados');
    }
    if (latestLog.rootCondition === 'deshidratadas_finas') {
      dehydScore += 0.35;
      dehydSignals.push('Raíces resecas o huecas al tacto');
    }
  }
  dehydScore *= 1 - genusProfile.droughtTolerance * 0.4;

  if (dehydScore >= 0.35) {
    risks.push({
      riskId: 'dehydration',
      title: 'Déficit Hídrico y Deshidratación',
      probability: clamp(Number(dehydScore.toFixed(2)), 0.1, 0.95),
      severity: dehydScore > 0.65 ? 'alto' : 'moderado',
      signals: dehydSignals,
      correctiveAction:
        'Realiza riego por inmersión de 12–15 minutos en agua baja en sales para que el velamen recupere grosor. Aumenta la humedad ambiental circundante.',
    });
  }

  // 3. Estrés Lumínico (Exceso o Falta)
  let lightStressScore = 0;
  const lightSignals: string[] = [];
  if (latestLog) {
    if (latestLog.leafCondition === 'amarillentas_clorosis') {
      lightStressScore += 0.38;
      lightSignals.push('Clorosis o decoloración amarillenta en hojas superiores');
    } else if (latestLog.leafCondition === 'verde_oscuro_largo') {
      lightStressScore += 0.35;
      lightSignals.push('Hojas verde bosque oscuro y alargadas (indicador clásico de luz insuficiente)');
    } else if (latestLog.leafCondition === 'rojizas_antocianina') {
      lightStressScore += 0.28;
      lightSignals.push('Bordes con antocianina (pigmentación rojiza de defensa ante radiación alta)');
    }

    if (latestLog.photoMetrics?.chlorosisRatio && latestLog.photoMetrics.chlorosisRatio > 0.16) {
      lightStressScore += 0.25;
      lightSignals.push(
        `Visión local detectó ${Math.round(latestLog.photoMetrics.chlorosisRatio * 100)}% de tono clorótico`
      );
    }
  }

  if (lightStressScore >= 0.35) {
    risks.push({
      riskId: 'light_stress',
      title: 'Estrés Lumínico o Clorosis',
      probability: clamp(Number(lightStressScore.toFixed(2)), 0.1, 0.9),
      severity: lightStressScore > 0.6 ? 'alto' : 'moderado',
      signals: lightSignals,
      correctiveAction:
        'Ajusta la posición: si está verde oscuro muévela a luz filtrada más brillante; si amarillea o enrojece bruscamente, aléjala del sol directo con una cortina.',
    });
  }

  return risks;
}

/**
 * Evalúa factores detonantes para inducción de floración.
 */
export function evaluateBloomOptimization(
  orchid: Orchid,
  recentLogs: CareLog[],
  allCollectionLogs: CareLog[]
): BloomOptimizationInsight {
  const genusProfile = ORCHID_CATALOG[orchid.genus] ?? ORCHID_CATALOG.Phalaenopsis;
  const latestLog = recentLogs[0];
  const dayTemp = latestLog?.tempDayC || orchid.baselineTempDayC;
  const nightTemp = latestLog?.tempNightC || orchid.baselineTempNightC;
  const currentDelta = Math.max(0, dayTemp - nightTemp);
  const targetDelta = genusProfile.bloomDeltaTempC;

  const limitingFactors: string[] = [];
  const actionPlan: string[] = [];
  const featureAttributions: FeatureAttribution[] = [];

  // 1. Salto térmico día-noche
  const deltaRatio = clamp(currentDelta / targetDelta, 0, 1.3);
  featureAttributions.push({
    featureName: 'temp_delta',
    label: 'Salto térmico Día/Noche',
    impactScore: Number((deltaRatio - 0.7).toFixed(2)),
    humanValue: `${currentDelta.toFixed(1)} °C (Óptimo: ${targetDelta} °C)`,
  });
  if (currentDelta < targetDelta - 1.5) {
    limitingFactors.push(
      `Diferencial día/noche actual (${currentDelta.toFixed(1)} °C) insuficiente para detonar yemas florales`
    );
    actionPlan.push(
      `Proporciona noches más frescas (15–18 °C para Phalaenopsis, 12–15 °C para Cattleya/Dendrobium) durante 3 a 4 semanas.`
    );
  }

  // 2. Nivel de Luz
  const lightLevel = latestLog?.lightLevel || orchid.defaultLight;
  const isLightOptimal = genusProfile.preferredLight.includes(lightLevel);
  featureAttributions.push({
    featureName: 'light_suitability',
    label: 'Intensidad Lumínica',
    impactScore: isLightOptimal ? 0.35 : -0.25,
    humanValue: LIGHT_LABELS[lightLevel]?.label ?? 'Media',
  });
  if (!isLightOptimal) {
    limitingFactors.push('La iluminación registrada no coincide con el rango de floración del género');
    actionPlan.push(
      `Reubica la orquídea en ${genusProfile.preferredLight.map((l) => LIGHT_LABELS[l]?.label).join(' o ')}.`
    );
  }

  // 3. Estado vegetativo y madurez
  const leafCount = latestLog?.leafCount ?? 4;
  const matureFoliage = leafCount >= (genusProfile.hasPseudobulbs ? 3 : 4);
  featureAttributions.push({
    featureName: 'foliage_maturity',
    label: 'Masa Foliar / Madurez',
    impactScore: matureFoliage ? 0.3 : -0.3,
    humanValue: `${leafCount} hojas/brotes`,
  });
  if (!matureFoliage) {
    limitingFactors.push('Planta aún juvenil o en recuperación con poca masa fotosintética');
    actionPlan.push('Prioriza abonado equilibrado y crecimiento foliar antes de forzar floración.');
  }

  // 4. Patrones de éxito aprendidos en la colección local
  const successfulBloomLogs = allCollectionLogs.filter(
    (l) => l.eventType === 'floracion' || l.spikeCount > 0
  );
  const matchedPatterns = successfulBloomLogs.length;

  let readinessProbability =
    0.35 * clamp(deltaRatio, 0, 1) +
    0.3 * (isLightOptimal ? 1 : 0.4) +
    0.25 * (matureFoliage ? 1 : 0.3) +
    0.1 * clamp(matchedPatterns / 5, 0, 1);

  if (orchid.currentStage === 'vara_floral' || orchid.currentStage === 'floracion') {
    readinessProbability = Math.max(0.85, readinessProbability);
  }

  if (actionPlan.length === 0) {
    actionPlan.push(
      'Las condiciones actuales son excelentes para el estímulo floral. Mantén riegos ordenados y no trasplantes mientras asome la vara.'
    );
  }

  return {
    readinessProbability: clamp(Number(readinessProbability.toFixed(2)), 0.05, 0.98),
    optimalDayNightDeltaC: targetDelta,
    currentDayNightDeltaC: currentDelta,
    matchedSuccessPatterns: matchedPatterns,
    limitingFactors,
    actionPlan,
    featureAttributions,
  };
}

/**
 * Calcula similitud k-NN ponderada entre una orquídea y otras de la colección
 * para Transfer Learning cuando la planta aún tiene pocos registros propios.
 */
function computeTransferLearningSamples(
  targetOrchid: Orchid,
  allOrchids: Orchid[],
  allCollectionLogs: CareLog[],
  feedbackList: TipFeedbackRecord[]
): {
  X: number[][];
  y: number[];
  weights: number[];
  bestMatchName: string | null;
  bestSimilarityPct: number;
} {
  const X: number[][] = [];
  const y: number[] = [];
  const weights: number[] = [];
  let bestMatchName: string | null = null;
  let bestSim = 0;

  if (!allOrchids || allOrchids.length <= 1) {
    return { X, y, weights, bestMatchName, bestSimilarityPct: 0 };
  }

  const targetVec = [
    ORCHID_CATALOG[targetOrchid.genus]?.baseWaterDays / 10 || 0.8,
    SUBSTRATE_RETENTION_FACTOR[targetOrchid.substrate]?.factor ?? 1.0,
    clamp(targetOrchid.potSizeCm / 12, 0.5, 2.0),
    targetOrchid.baselineTempDayC / 25,
    targetOrchid.baselineHumidityPct / 100,
    LIGHT_LABELS[targetOrchid.defaultLight]?.intensityScore ?? 0.65,
  ];
  const featureWeights = [1.4, 2.0, 1.0, 1.1, 1.1, 0.9];

  for (const peer of allOrchids) {
    if (peer.id === targetOrchid.id) continue;
    const peerVec = [
      ORCHID_CATALOG[peer.genus]?.baseWaterDays / 10 || 0.8,
      SUBSTRATE_RETENTION_FACTOR[peer.substrate]?.factor ?? 1.0,
      clamp(peer.potSizeCm / 12, 0.5, 2.0),
      peer.baselineTempDayC / 25,
      peer.baselineHumidityPct / 100,
      LIGHT_LABELS[peer.defaultLight]?.intensityScore ?? 0.65,
    ];

    const sim = weightedEuclideanSimilarity(targetVec, peerVec, featureWeights);
    if (sim < 0.42) continue;

    const peerLogs = allCollectionLogs.filter((l) => l.orchidId === peer.id);
    const peerData = buildWaterTrainingData(peer, peerLogs, feedbackList);
    if (peerData.X.length === 0) continue;

    if (sim > bestSim) {
      bestSim = sim;
      bestMatchName = peer.name;
    }

    for (let i = 0; i < peerData.X.length; i++) {
      X.push(peerData.X[i]);
      y.push(peerData.y[i]);
      // Atenuar peso de transferencia respecto a datos propios de la planta
      weights.push(peerData.weights[i] * sim * 0.48);
    }
  }

  return {
    X,
    y,
    weights,
    bestMatchName,
    bestSimilarityPct: Math.round(bestSim * 100),
  };
}

/**
 * Motor central de predicción individual: calcula intervalos de riego, fertilización,
 * incertidumbre Bayesiana (± días), transfer learning k-NN, tendencias OLS y anomalías Z-score.
 */
export function predictOrchidNeeds(
  orchid: Orchid,
  orchidLogs: CareLog[],
  allCollectionLogs: CareLog[],
  feedbackList: TipFeedbackRecord[],
  allOrchids: Orchid[] = []
): OrchidMLPrediction {
  const genusProfile = ORCHID_CATALOG[orchid.genus] ?? ORCHID_CATALOG.Phalaenopsis;
  const sortedLogs = [...orchidLogs].sort(
    (a, b) => new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime()
  );
  const latestLog = sortedLogs[0];

  // 1. Extraer datos propios y combinar con Transfer Learning k-NN si la planta tiene pocos registros
  const ownData = buildWaterTrainingData(orchid, sortedLogs, feedbackList);
  const localSamplesUsed = ownData.X.length;

  let transferSourceName: string | null = null;
  let transferSimilarityPct = 0;
  const combinedX = [...ownData.X];
  const combinedY = [...ownData.y];
  const combinedWeights = [...ownData.weights];

  if (localSamplesUsed < 4 && allOrchids.length > 1) {
    const transfer = computeTransferLearningSamples(orchid, allOrchids, allCollectionLogs, feedbackList);
    if (transfer.X.length > 0) {
      combinedX.push(...transfer.X);
      combinedY.push(...transfer.y);
      combinedWeights.push(...transfer.weights);
      transferSourceName = transfer.bestMatchName;
      transferSimilarityPct = transfer.bestSimilarityPct;
    }
  }

  // Prior botánico
  const priorBeta = [...WATER_PRIOR_BETA];
  priorBeta[1] = genusProfile.baseWaterDays / 8.0;

  // Ajuste Bayesiano Ridge con matriz de covarianza posterior e incertidumbre (± días)
  const { beta: learnedBeta, covMatrix, residualStd } = solveBayesianRidgeWithUncertainty(
    combinedX,
    combinedY,
    combinedWeights,
    4.0,
    priorBeta
  );

  const currentFeatures = extractWaterFeatures(
    orchid,
    latestLog?.tempDayC || orchid.baselineTempDayC,
    latestLog?.humidityPct || orchid.baselineHumidityPct,
    LIGHT_LABELS[latestLog?.lightLevel || orchid.defaultLight]?.intensityScore ?? 0.65
  );

  const rawPredictedWaterDays = dotProduct(learnedBeta, currentFeatures);
  const waterIntervalUncertaintyDays = Number(
    predictiveStdForPoint(currentFeatures, covMatrix, residualStd).toFixed(1)
  );
  const substrateFactor = SUBSTRATE_RETENTION_FACTOR[orchid.substrate]?.factor ?? 1.0;
  const botanicalPriorWaterDays = Math.round(genusProfile.baseWaterDays * substrateFactor);
  const predictedWaterIntervalDays = Math.round(
    clamp(rawPredictedWaterDays, 2, 28)
  );

  // Explicabilidad de variables (Feature Attributions)
  const waterAttributions: FeatureAttribution[] = [
    {
      featureName: 'genus_prior',
      label: `Base genética (${genusProfile.genus})`,
      impactScore: 0.3,
      humanValue: `${genusProfile.baseWaterDays} días base`,
    },
    {
      featureName: 'substrate',
      label: `Retención sustrato (${SUBSTRATE_RETENTION_FACTOR[orchid.substrate]?.label})`,
      impactScore: Number(((substrateFactor - 1.0) * 0.8).toFixed(2)),
      humanValue: `Factor x${substrateFactor.toFixed(2)}`,
    },
    {
      featureName: 'temperature',
      label: 'Temperatura ambiente',
      impactScore: Number((-(latestLog?.tempDayC || orchid.baselineTempDayC - 22) * 0.05).toFixed(2)),
      humanValue: `${latestLog?.tempDayC || orchid.baselineTempDayC} °C`,
    },
    {
      featureName: 'humidity',
      label: 'Humedad relativa',
      impactScore: Number((((latestLog?.humidityPct || orchid.baselineHumidityPct) - 60) * 0.03).toFixed(2)),
      humanValue: `${latestLog?.humidityPct || orchid.baselineHumidityPct} %`,
    },
    {
      featureName: 'personal_learning',
      label: 'Ajuste por historial y feedback local',
      impactScore: Number(((predictedWaterIntervalDays - botanicalPriorWaterDays) * 0.1).toFixed(2)),
      humanValue: `${localSamplesUsed} registros usados`,
    },
  ];

  // Cálculo de fechas de último y próximo riego
  const lastWaterLog = sortedLogs.find((l) => l.watered);
  const lastWaterDate = lastWaterLog ? new Date(lastWaterLog.recordedAt) : new Date(orchid.acquiredAt);
  const daysSinceLastWatering = Math.max(
    0,
    Math.floor((Date.now() - lastWaterDate.getTime()) / (1000 * 60 * 60 * 24))
  );
  const daysUntilNextWatering = predictedWaterIntervalDays - daysSinceLastWatering;
  const nextWaterDate = new Date(lastWaterDate.getTime() + predictedWaterIntervalDays * 24 * 60 * 60 * 1000);

  // 2. Predicción Adaptativa de Abonado / Fertilización (acoplada al ritmo de riego y etapa)
  const stageFertMultiplier =
    orchid.currentStage === 'reposo'
      ? 2.2
      : orchid.currentStage === 'recuperacion'
      ? 1.5
      : orchid.currentStage === 'vara_floral' || orchid.currentStage === 'enraizamiento'
      ? 0.85
      : 1.0;
  const waterCycleCoupledDays = Math.max(7, predictedWaterIntervalDays * 2);
  const predictedFertilizeIntervalDays = Math.round(
    clamp((genusProfile.baseFertilizeDays * 0.55 + waterCycleCoupledDays * 0.45) * stageFertMultiplier, 7, 45)
  );
  const lastFertilizeLog = sortedLogs.find((l) => l.fertilized);
  const lastFertilizeDate = lastFertilizeLog
    ? new Date(lastFertilizeLog.recordedAt)
    : new Date(orchid.acquiredAt);
  const daysSinceLastFertilizing = Math.max(
    0,
    Math.floor((Date.now() - lastFertilizeDate.getTime()) / (1000 * 60 * 60 * 24))
  );
  const daysUntilNextFertilizing = predictedFertilizeIntervalDays - daysSinceLastFertilizing;
  const nextFertilizeDate = new Date(
    lastFertilizeDate.getTime() + predictedFertilizeIntervalDays * 24 * 60 * 60 * 1000
  );

  const latestChlorosis = latestLog?.photoMetrics?.chlorosisRatio ?? 0;
  let recommendedFertilizer =
    latestChlorosis >= 0.14
      ? 'crecimiento_30_10_10'
      : orchid.currentStage === 'vara_floral'
      ? 'floracion_10_30_20'
      : orchid.currentStage === 'enraizamiento'
      ? 'calcio_magnesio'
      : 'equilibrado_20_20_20';
  let recommendedFertilizerDose =
    orchid.currentStage === 'reposo'
      ? 'ninguna'
      : orchid.currentStage === 'recuperacion'
      ? 'cuarto'
      : predictedWaterIntervalDays <= 5
      ? 'cuarto'
      : 'media';

  // 3. Índice de Salud, Tendencias OLS (Clorofila/Velamen) y Detección de Anomalías Z-Score
  let healthIndexEstimate = latestLog?.healthScore ?? 80;
  if (latestLog?.photoMetrics?.greenVigorScore) {
    healthIndexEstimate = Math.round(
      healthIndexEstimate * 0.6 + latestLog.photoMetrics.greenVigorScore * 0.4
    );
  }
  const previousLog = sortedLogs[1];
  const healthTrendDelta = previousLog
    ? healthIndexEstimate - (previousLog.healthScore ?? healthIndexEstimate)
    : 0;

  // Tendencia semanal OLS sobre fotos analizadas
  const photoChronological = [...sortedLogs]
    .filter((l) => l.photoMetrics !== null)
    .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime());

  let chlorophyllSlopePerWeek = 0;
  let velamenSlopePerWeek = 0;
  if (photoChronological.length >= 2) {
    const t0 = new Date(photoChronological[0].recordedAt).getTime();
    const msPerWeek = 1000 * 60 * 60 * 24 * 7;
    chlorophyllSlopePerWeek = Number(
      computeLinearTrendSlope(
        photoChronological.map((l) => ({
          t: (new Date(l.recordedAt).getTime() - t0) / msPerWeek,
          y: l.photoMetrics!.greenVigorScore,
        }))
      ).toFixed(1)
    );
    velamenSlopePerWeek = Number(
      computeLinearTrendSlope(
        photoChronological.map((l) => ({
          t: (new Date(l.recordedAt).getTime() - t0) / msPerWeek,
          y: l.photoMetrics!.velamenHydrationScore,
        }))
      ).toFixed(1)
    );
  }

  // Detección de anomalías Z-score en salud general
  let anomalyAlert: string | null = null;
  if (sortedLogs.length >= 3) {
    const prevHealths = sortedLogs.slice(1).map((l) => l.healthScore);
    const { zScore, mean } = computeZScoreAnomaly(prevHealths, healthIndexEstimate);
    if (zScore <= -1.8) {
      anomalyAlert = `Caída anómala detectada (Z=${zScore.toFixed(1)}): salud bajó a ${healthIndexEstimate} vs promedio histórico ${Math.round(mean)}. Revisa raíces y drenaje.`;
    }
  }

  // Nivel de personalización y confianza matemática derivada de incertidumbre Bayesiana
  const effectiveSamples = localSamplesUsed + (transferSourceName ? 1.5 : 0);
  const personalWeightPct = Math.round(clamp((effectiveSamples / (effectiveSamples + 4.5)) * 100, 10, 92));
  const confidencePct = Math.round(
    clamp(94 - waterIntervalUncertaintyDays * 11 + Math.min(12, localSamplesUsed * 1.5), 48, 97)
  );

  // 4. Riesgos y Floración
  const risks = evaluateHealthRisks(orchid, sortedLogs);
  const bloomInsight = evaluateBloomOptimization(orchid, sortedLogs, allCollectionLogs);

  // 5. Tips Adaptativos Explicables (adaptados a Orquídeas vs Plantas Generales)
  const isOrchid = genusProfile.category === 'Orquídeas';
  const tips: AdaptiveTip[] = [];

  // Tip de Riego
  if (daysUntilNextWatering <= 0) {
    tips.push({
      id: `${orchid.id}_water_due`,
      tipKey: 'water_due',
      orchidId: orchid.id,
      orchidName: orchid.name,
      category: 'riego',
      priority: daysUntilNextWatering <= -2 ? 'urgente' : 'alta',
      title: daysUntilNextWatering <= -2 ? '¡Riego atrasado sugerido!' : 'Turno de revisión y riego',
      recommendation: isOrchid
        ? `Se cumplió el ciclo de ${predictedWaterIntervalDays} días adaptado a tu ${genusProfile.commonName}. Revisa si las raíces están plateadas/secas antes de aplicar agua abundante.`
        : `Se cumplió el ciclo de ${predictedWaterIntervalDays} días adaptado a tu ${genusProfile.commonName}. Comprueba al tacto si los primeros 2–3 cm del sustrato están secos antes de regar.`,
      scientificReason: genusProfile.velamenNote,
      mlExplanation: `El modelo calculó ${predictedWaterIntervalDays} días combinando el perfil de ${genusProfile.genus} (${genusProfile.baseWaterDays} d) con retención de ${SUBSTRATE_RETENTION_FACTOR[orchid.substrate]?.label} y ${localSamplesUsed} registros tuyos (${personalWeightPct}% personalización).`,
      confidencePct,
      personalDataWeightPct: personalWeightPct,
    });
  } else {
    tips.push({
      id: `${orchid.id}_water_status`,
      tipKey: 'water_status',
      orchidId: orchid.id,
      orchidName: orchid.name,
      category: 'riego',
      priority: 'normal',
      title: `Próximo riego estimado en ~${daysUntilNextWatering} días`,
      recommendation: isOrchid
        ? `El velamen aún retiene humedad interna. Evita encharcamientos y riega solo cuando el sustrato seque.`
        : `El sustrato aún retiene humedad suficiente para tus ${genusProfile.commonName}. Evita encharcamientos hasta que seque la capa superior.`,
      scientificReason: isOrchid
        ? 'Las raíces epífitas absorben oxígeno cuando el sustrato drena; mantener humedad perpetua ahoga los pelos absorbentes.'
        : 'Alternar ciclos de humedad y aireación permite que las raíces respiren y previene pudrición por hongos.',
      mlExplanation: `Proyección calculada a ${predictedWaterIntervalDays} días de intervalo según temperatura (${latestLog?.tempDayC || orchid.baselineTempDayC}°C) y ventilación registrada.`,
      confidencePct,
      personalDataWeightPct: personalWeightPct,
    });
  }

  // Tip de Nutrición
  if (daysUntilNextFertilizing <= 1 && recommendedFertilizerDose !== 'ninguna') {
    tips.push({
      id: `${orchid.id}_fertilize_due`,
      tipKey: 'fertilize_due',
      orchidId: orchid.id,
      orchidName: orchid.name,
      category: 'fertilizacion',
      priority: 'normal',
      title: 'Nutrición recomendada: Dosis suave',
      recommendation: isOrchid
        ? `Aplica abono suave a 1/4 de la etiqueta. Riega primero con agua clara para humedecer el velamen y evitar quemaduras salinas.`
        : `Aplica fertilizante diluido. Humedece primero la tierra con agua limpia antes de abonar para proteger las raíces.`,
      scientificReason: isOrchid
        ? 'La regla de oro del orquidiófilo es "débil, semanalmente": las sales concentradas deshidratan las puntas verdes de crecimiento.'
        : 'Fertilizar sobre sustrato previamente húmedo evita la acumulación de sales minerales que queman los pelos absorbentes.',
      mlExplanation: `Fase actual: ${orchid.currentStage}. Sugerencia adaptada para no saturar sales en sustrato ${orchid.substrate}.`,
      confidencePct: 80,
      personalDataWeightPct: personalWeightPct,
    });
  }

  // Tip de Floración
  if (bloomInsight.readinessProbability > 0.65 && orchid.currentStage !== 'floracion') {
    tips.push({
      id: `${orchid.id}_bloom_ready`,
      tipKey: 'bloom_ready',
      orchidId: orchid.id,
      orchidName: orchid.name,
      category: 'floracion',
      priority: 'alta',
      title: '¡Condiciones ideales para inducir vara floral!',
      recommendation: bloomInsight.actionPlan[0] || genusProfile.bloomTriggerSummary,
      scientificReason: genusProfile.bloomTriggerSummary,
      mlExplanation: `Probabilidad del ${Math.round(bloomInsight.readinessProbability * 100)}% basada en salto térmico (${bloomInsight.currentDayNightDeltaC.toFixed(1)}°C) y madurez foliar.`,
      confidencePct: Math.round(bloomInsight.readinessProbability * 100),
      personalDataWeightPct: personalWeightPct,
    });
  }

  // Tips adicionales del catálogo
  if (genusProfile.expertTips.length > 0) {
    const tipIndex = Math.abs(orchid.name.length) % genusProfile.expertTips.length;
    tips.push({
      id: `${orchid.id}_expert_${tipIndex}`,
      tipKey: `expert_${tipIndex}`,
      orchidId: orchid.id,
      orchidName: orchid.name,
      category: 'salud_raices',
      priority: 'normal',
      title: `Consejo Botánico para ${genusProfile.genus}`,
      recommendation: genusProfile.expertTips[tipIndex],
      scientificReason: genusProfile.velamenNote,
      mlExplanation: 'Tip botánico de referencia validado para este género en cultivo doméstico.',
      confidencePct: 92,
      personalDataWeightPct: 0,
    });
  }

  return {
    orchidId: orchid.id,
    predictedWaterIntervalDays,
    waterIntervalUncertaintyDays,
    botanicalPriorWaterDays,
    daysSinceLastWatering,
    daysUntilNextWatering,
    nextWaterDateISO: nextWaterDate.toISOString(),
    predictedFertilizeIntervalDays,
    recommendedFertilizer: recommendedFertilizer as any,
    recommendedFertilizerDose: recommendedFertilizerDose as any,
    daysSinceLastFertilizing,
    daysUntilNextFertilizing,
    nextFertilizeDateISO: nextFertilizeDate.toISOString(),
    healthIndexEstimate,
    healthTrendDelta,
    chlorophyllSlopePerWeek,
    velamenSlopePerWeek,
    transferLearningSourceName: transferSourceName,
    transferLearningSimilarityPct: transferSimilarityPct,
    anomalyAlert,
    confidencePct,
    localSamplesUsed,
    personalWeightPct,
    waterAttributions,
    risks,
    bloomInsight,
    tips,
  };
}

/**
 * Agrega estadísticas globales de aprendizaje en toda la colección guardada en el teléfono,
 * incluyendo Validación Cruzada Leave-One-Out (LOOCV) real y pesos Bayesianos posteriores.
 */
export function computeGlobalMLStats(
  orchids: Orchid[],
  logs: CareLog[],
  feedbackList: TipFeedbackRecord[]
): GlobalMLCollectionStats {
  const totalOrchids = orchids.length;
  const totalLogs = logs.length;
  const totalPhotosAnalyzed = logs.filter((l) => l.photoMetrics !== null).length;
  const totalFeedbackSignals = feedbackList.length;

  // Construir dataset global de riegos para entrenar pesos reales y ejecutar LOOCV
  const globalX: number[][] = [];
  const globalY: number[] = [];
  const globalWeights: number[] = [];

  for (const orchid of orchids) {
    const oLogs = logs.filter((l) => l.orchidId === orchid.id);
    const data = buildWaterTrainingData(orchid, oLogs, feedbackList);
    globalX.push(...data.X);
    globalY.push(...data.y);
    globalWeights.push(...data.weights);
  }

  const globalModel = solveBayesianRidgeWithUncertainty(
    globalX,
    globalY,
    globalWeights,
    4.0,
    WATER_PRIOR_BETA
  );

  // Validación cruzada Leave-One-Out (LOOCV) real para medir el MAE en días
  let estimatedWateringErrorDays = 1.6;
  const loocvSampleCount = globalX.length;
  if (loocvSampleCount >= 3) {
    let absErrSum = 0;
    const maxEval = Math.min(loocvSampleCount, 40);
    for (let i = 0; i < maxEval; i++) {
      const trainX = globalX.filter((_, idx) => idx !== i);
      const trainY = globalY.filter((_, idx) => idx !== i);
      const trainW = globalWeights.filter((_, idx) => idx !== i);
      const looBeta = solveBayesianRidge(trainX, trainY, trainW, 4.0, WATER_PRIOR_BETA);
      const pred = clamp(dotProduct(looBeta, globalX[i]), 2, 28);
      absErrSum += Math.abs(globalY[i] - pred);
    }
    estimatedWateringErrorDays = Number((absErrSum / maxEval).toFixed(2));
  } else if (loocvSampleCount > 0) {
    estimatedWateringErrorDays = Number(globalModel.residualStd.toFixed(2));
  }

  let maturityLevel: GlobalMLCollectionStats['maturityLevel'] = 'Semilla Botánica';
  let maturityDescription =
    'El modelo opera con priors científicos de orquideología. Registra tus primeros riegos y fotos para empezar a calibrar pesos específicos de tu hogar.';

  if (totalLogs >= 25 || totalFeedbackSignals >= 8 || loocvSampleCount >= 12) {
    maturityLevel = 'Experto Personalizado';
    maturityDescription =
      'El motor Bayesiano Ridge + Transfer Learning está altamente calibrado con la microclimatología real de tu hogar y validación cruzada continua.';
  } else if (totalLogs >= 10 || totalFeedbackSignals >= 4 || loocvSampleCount >= 5) {
    maturityLevel = 'Modelo Calibrado';
    maturityDescription =
      'Los intervalos de riego y alertas de anomalías Z-score ya reflejan fielmente el secado real de tus macetas y sustratos.';
  } else if (totalLogs >= 3) {
    maturityLevel = 'Aprendizaje Inicial';
    maturityDescription =
      'El modelo ha comenzado a ajustar los tiempos base botánicos con tus primeras observaciones reales.';
  }

  const personalizationRatioPct = Math.round(
    clamp((loocvSampleCount * 6 + totalLogs * 2.5 + totalFeedbackSignals * 5), 12, 94)
  );
  const overallModelConfidencePct = Math.round(
    clamp(88 - estimatedWateringErrorDays * 8 + totalPhotosAnalyzed * 1.2, 54, 97)
  );

  const bloomTriggerRankings: FeatureAttribution[] = [
    {
      featureName: 'temp_delta',
      label: 'Salto térmico Día/Noche',
      impactScore: 0.42,
      humanValue: 'Principal detonante hormonal en epífitas',
    },
    {
      featureName: 'light_accumulated',
      label: 'Horas de luz filtrada brillante',
      impactScore: 0.35,
      humanValue: 'Energía disponible para fotosíntesis de vara',
    },
    {
      featureName: 'dry_cycle_contrast',
      label: 'Ciclo seco-húmedo marcado',
      impactScore: 0.28,
      humanValue: 'Evita marchitamiento de yemas dormidas',
    },
    {
      featureName: 'low_nitrogen_timing',
      label: 'Reducción de nitrógeno en reposo',
      impactScore: 0.22,
      humanValue: 'Favorece floración sobre producción de keikis',
    },
  ];

  return {
    totalOrchids,
    totalLogs,
    totalPhotosAnalyzed,
    totalFeedbackSignals,
    overallModelConfidencePct,
    personalizationRatioPct,
    estimatedWateringErrorDays,
    loocvSampleCount,
    meanUncertaintyDays: Number(globalModel.residualStd.toFixed(1)),
    learnedRidgeWeights: {
      bias: Number((globalModel.beta[0] ?? 8.0).toFixed(2)),
      genus: Number((globalModel.beta[1] ?? 1.0).toFixed(2)),
      substrate_retention: Number((globalModel.beta[2] ?? 4.5).toFixed(2)),
      pot_size: Number((globalModel.beta[3] ?? 2.2).toFixed(2)),
      temp_sensitivity: Number((globalModel.beta[4] ?? -2.0).toFixed(2)),
      humidity_sensitivity: Number((globalModel.beta[5] ?? 2.5).toFixed(2)),
    },
    bloomTriggerRankings,
    maturityLevel,
    maturityDescription,
  };
}
