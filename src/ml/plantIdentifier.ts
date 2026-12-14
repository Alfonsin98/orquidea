import { getGeminiApiKey, getPlantNetApiKey, getPreferredGeminiModel } from '../constants/appConfig';
import { ORCHID_CATALOG } from '../data/orchidCatalog';
import {
  GrowthStage,
  LightLevel,
  OrchidGenus,
  SubstrateType,
  VentilationLevel,
} from '../types/orchid';
import { analyzePhotoInBrowser, optimizeImageForWeb } from './photoVisionWeb';

export interface PlantIdentificationResult {
  engineUsed: 'gemini' | 'plantnet' | 'offline_fallback';
  commonName: string;
  scientificName: string;
  matchedCatalogGenus: OrchidGenus;
  confidencePct: number;
  recommendedSubstrate: SubstrateType;
  recommendedLight: LightLevel;
  recommendedVentilation: VentilationLevel;
  idealTempDayC: number;
  idealTempNightC: number;
  idealHumidityPct: number;
  baseWaterDays: number;
  currentStage: GrowthStage;
  careSummary: string;
  expertTips: string[];
  visualHealthNote: string;
  offlineCandidates?: OrchidGenus[];
  fallbackReason?: string;
}

const VALID_GENERA = Object.keys(ORCHID_CATALOG) as OrchidGenus[];
const VALID_SUBSTRATES: SubstrateType[] = [
  'corteza_pino',
  'musgo_sphagnum',
  'mixto_corteza_musgo',
  'arcilla_expandida',
  'montada_corcho',
  'piedra_volcanica',
  'tierra_universal',
  'sustrato_cactus',
  'fibra_coco_perlita',
  'humus_compost',
];
const VALID_LIGHTS: LightLevel[] = [
  'sombra_baja',
  'sombra_luminosa',
  'luz_filtrada_brillante',
  'sol_matutino_suave',
  'luz_artificial_led',
  'sol_directo_fuerte',
];
const VALID_STAGES: GrowthStage[] = [
  'vegetativo',
  'enraizamiento',
  'vara_floral',
  'floracion',
  'reposo',
  'recuperacion',
];

function sanitizeEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/**
 * Mapea un nombre científico o común (ej. de PlantNet) al perfil más cercano de nuestro catálogo.
 */
export function matchPlantNameToCatalog(scientificName: string, commonNames: string[] = []): OrchidGenus {
  const haystack = `${scientificName} ${commonNames.join(' ')}`.toLowerCase();

  const rules: { keywords: string[]; genus: OrchidGenus }[] = [
    { keywords: ['phalaenopsis', 'moth orchid', 'mariposa'], genus: 'Phalaenopsis' },
    { keywords: ['cattleya', 'laelia'], genus: 'Cattleya' },
    { keywords: ['dendrobium'], genus: 'Dendrobium' },
    { keywords: ['oncidium', 'odontoglossum', 'dancing lady'], genus: 'Oncidium' },
    { keywords: ['vanda', 'ascocenda'], genus: 'Vanda' },
    { keywords: ['miltoniopsis', 'miltonia'], genus: 'Miltoniopsis' },
    { keywords: ['paphiopedilum', 'cypripedium', 'lady slipper'], genus: 'Paphiopedilum' },
    { keywords: ['cymbidium'], genus: 'Cymbidium' },
    { keywords: ['monstera', 'costilla de adan'], genus: 'Monstera' },
    { keywords: ['epipremnum', 'pothos', 'potos', 'philodendron', 'scindapsus'], genus: 'Potos / Philodendron' },
    { keywords: ['ficus', 'lyrata', 'elastica', 'benjamina'], genus: 'Ficus' },
    { keywords: ['calathea', 'goeppertia', 'maranta', 'ctenanthe', 'stromanthe'], genus: 'Calathea / Maranta' },
    { keywords: ['anthurium', 'spathiphyllum', 'anturio', 'cuna de moises'], genus: 'Anthurium / Spathiphyllum' },
    { keywords: ['echeveria', 'aloe', 'crassula', 'sedum', 'haworthia', 'kalanchoe', 'aeonium', 'suculenta'], genus: 'Suculenta (Echeveria/Aloe)' },
    { keywords: ['cactus', 'cactaceae', 'opuntia', 'mammillaria', 'echinocactus', 'cereus'], genus: 'Cactus' },
    { keywords: ['sansevieria', 'dracaena trifasciata', 'zamioculcas', 'lengua de suegra'], genus: 'Sansevieria / Zamioculcas' },
    { keywords: ['ocimum', 'albahaca', 'mentha', 'menta', 'coriandrum', 'cilantro', 'petroselinum', 'perejil'], genus: 'Aromática (Albahaca/Menta)' },
    { keywords: ['rosmarinus', 'salvia rosmarinus', 'romero', 'lavandula', 'lavanda', 'thymus', 'tomillo', 'origanum', 'oregano'], genus: 'Romero / Lavanda' },
    { keywords: ['solanum lycopersicum', 'tomate', 'capsicum', 'aji', 'pimiento', 'fragaria', 'frutilla', 'fresa'], genus: 'Hortaliza (Tomate/Ají)' },
    { keywords: ['nephrolepis', 'adiantum', 'asplenium', 'pteris', 'helecho', 'fern'], genus: 'Helecho' },
    { keywords: ['rosa', 'rosal', 'rose'], genus: 'Rosa / Rosal' },
    { keywords: ['hydrangea', 'hortensia', 'gardenia', 'azalea', 'rhododendron'], genus: 'Hortensia / Gardenia' },
    { keywords: ['pelargonium', 'geranio', 'petunia', 'impatiens', 'begonia', 'cyclamen', 'ciclamen', 'saintpaulia'], genus: 'Geranio / Petunia' },
    { keywords: ['euphorbia pulcherrima', 'poinsettia', 'corona del inca', 'flor de pascua', 'nochebuena', 'pascuero'], genus: 'Corona del Inca / Poinsettia' },
    { keywords: ['dypsis', 'chamaedorea', 'howea', 'areca', 'kentia', 'palmera', 'palm'], genus: 'Palmera de Interior' },
    { keywords: ['bonsai', 'juniperus', 'ulmus', 'acer palmatum'], genus: 'Bonsái' },
  ];

  for (const rule of rules) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return rule.genus;
    }
  }

  return 'Potos / Philodendron';
}

let cachedWorkingGeminiModel: string | null = null;

function scoreGeminiModel(name: string): number {
  if (
    name.includes('embedding') ||
    name.includes('aqa') ||
    name.includes('tts') ||
    name.includes('image') ||
    name.includes('robotics') ||
    name.includes('computer-use') ||
    name.includes('audio') ||
    name.includes('thinking') ||
    name.includes('1.5') ||
    name.includes('2.0')
  ) {
    return -1000;
  }

  let score = 0;
  if (name === 'gemini-flash-latest') score += 360;
  else if (name === 'gemini-pro-latest') score += 340;

  const verMatch = name.match(/gemini-(\d+)(?:\.(\d+))?/);
  if (verMatch) {
    const major = parseInt(verMatch[1], 10) || 0;
    const minor = parseInt(verMatch[2] || '0', 10) || 0;
    score += major * 100 + minor * 10;
  }

  if (name.includes('flash')) score += 25;
  else if (name.includes('pro')) score += 18;
  if (name.includes('lite')) score -= 8;
  if (name.includes('preview') || name.includes('exp')) score -= 2;

  return score;
}

async function discoverGeminiModels(apiKey: string): Promise<{
  candidates: string[];
  usableModels: string[];
  listError?: string;
}> {
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
    );
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      const errMsg = errJson?.error?.message || `HTTP ${res.status}`;
      return { candidates: [], usableModels: [], listError: errMsg };
    }
    const data = await res.json();
    const models: { name: string; supportedGenerationMethods?: string[] }[] = data?.models || [];
    const usableModels = models
      .filter((m) => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map((m) => m.name.replace(/^models\//, ''));

    // Ordenar dinámicamente de la versión más nueva (4.x, 3.5, flash-latest, 3.0, 2.5) a la más antigua
    const sorted = [...usableModels]
      .filter((name) => scoreGeminiModel(name) > 0)
      .sort((a, b) => scoreGeminiModel(b) - scoreGeminiModel(a));

    const candidates = sorted.length > 0 ? sorted : usableModels.filter((n) => !n.includes('embedding') && !n.includes('tts'));
    return { candidates, usableModels };
  } catch (e: any) {
    return { candidates: [], usableModels: [], listError: e?.message || 'Error de red' };
  }
}

async function callGeminiModel(base64Only: string, prompt: string, model: string, apiKey: string) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: 'image/jpeg',
                data: base64Only,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.15,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    let errMsg = `HTTP ${response.status}`;
    try {
      const errJson = await response.json();
      errMsg = errJson?.error?.message || errMsg;
    } catch {
      const errText = await response.text().catch(() => '');
      if (errText) errMsg = errText.slice(0, 140);
    }
    const err = new Error(`Gemini ${model} (${response.status}): ${errMsg}`) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

  return response.json();
}

export async function testGeminiConnection(apiKey: string): Promise<{
  ok: boolean;
  model?: string;
  availableModels?: string[];
  message: string;
}> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return { ok: false, message: 'Ingresa una clave primero.' };
  }
  const discovery = await discoverGeminiModels(cleanKey);
  if (discovery.listError) {
    return { ok: false, message: `Clave rechazada por Google: ${discovery.listError}` };
  }

  const preferred = getPreferredGeminiModel();
  const toTry: string[] = [];
  if (preferred && preferred !== 'auto') {
    toTry.push(preferred);
  }
  for (const m of discovery.candidates.slice(0, 6)) {
    if (!toTry.includes(m)) toTry.push(m);
  }
  if (toTry.length === 0) {
    toTry.push('gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-2.5-flash');
  }

  let lastError = 'Sin respuesta';

  for (const model of toTry) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(cleanKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'Responde solo: OK' }] }],
          }),
        }
      );
      if (res.ok) {
        cachedWorkingGeminiModel = model;
        return {
          ok: true,
          model,
          availableModels: discovery.candidates.slice(0, 10),
          message: `¡Conectado correctamente con ${model}!`,
        };
      }
      const json = await res.json().catch(() => ({}));
      const msg = json?.error?.message || `HTTP ${res.status}`;
      lastError = `${model} (${res.status}): ${msg}`;
    } catch (e: any) {
      lastError = e?.message || 'Error de red';
    }
  }

  const listHint = discovery.usableModels.length > 0 ? ` | Modelos en tu cuenta: ${discovery.usableModels.slice(0, 6).join(', ')}` : '';
  return { ok: false, availableModels: discovery.candidates.slice(0, 10), message: `${lastError}${listHint}` };
}

async function identifyWithGemini(base64DataUrl: string, apiKey: string): Promise<PlantIdentificationResult> {
  const base64Only = base64DataUrl.replace(/^data:image\/\w+;base64,/, '');

  const prompt = `Eres un botánico experto en identificación de plantas ornamentales, de interior, jardín, huerta y orquídeas (incluyendo nombres comunes de Chile y Latinoamérica como "Corona del Inca" = Euphorbia pulcherrima / Poinsettia).
Analiza cuidadosamente las hojas, brácteas, flores, tallos y forma general de la planta en la foto.
IMPORTANTE: No asumas que es una orquídea a menos que veas claramente flores o pseudobulbos/velamen de orquídea. Si es una planta común de jardín o interior, identifícala con su nombre real.

Responde ÚNICAMENTE con un objeto JSON válido (sin markdown ni texto extra):
{
  "commonName": "Nombre común claro en español (ej: Corona del Inca / Flor de Pascua)",
  "scientificName": "Nombre científico exacto (ej: Euphorbia pulcherrima)",
  "matchedCatalogGenus": "El perfil más cercano de esta lista exacta: ${VALID_GENERA.join(' | ')}",
  "confidencePct": 90,
  "recommendedSubstrate": "Uno de: ${VALID_SUBSTRATES.join(' | ')}",
  "recommendedLight": "Uno de: ${VALID_LIGHTS.join(' | ')}",
  "recommendedVentilation": "baja | media | alta",
  "idealTempDayC": 22,
  "idealTempNightC": 16,
  "idealHumidityPct": 55,
  "baseWaterDays": 6,
  "currentStage": "Uno de: ${VALID_STAGES.join(' | ')}",
  "careSummary": "Resumen práctico de 2 a 3 frases sobre riego, luz y cuidados clave en español para esta especie.",
  "expertTips": ["Consejo práctico 1", "Consejo práctico 2", "Consejo práctico 3"],
  "visualHealthNote": "Evaluación breve del estado visual de la planta en la foto."
}`;

  const preferred = getPreferredGeminiModel();
  const candidateModels: string[] = [];
  if (preferred && preferred !== 'auto') {
    candidateModels.push(preferred);
  }
  if (cachedWorkingGeminiModel && !candidateModels.includes(cachedWorkingGeminiModel)) {
    candidateModels.push(cachedWorkingGeminiModel);
  }
  const discovery = await discoverGeminiModels(apiKey);
  if (discovery.listError) {
    throw new Error(`Clave Gemini inválida o bloqueada: ${discovery.listError}`);
  }
  for (const m of discovery.candidates) {
    if (!candidateModels.includes(m)) candidateModels.push(m);
  }
  if (candidateModels.length === 0) {
    candidateModels.push('gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-2.5-flash');
  }

  let data: any = null;
  let lastErr: any = null;
  for (const model of candidateModels.slice(0, 5)) {
    try {
      data = await callGeminiModel(base64Only, prompt, model, apiKey);
      cachedWorkingGeminiModel = model;
      break;
    } catch (err: any) {
      lastErr = err;
      if (cachedWorkingGeminiModel === model) {
        cachedWorkingGeminiModel = null;
      }
    }
  }
  if (!data) {
    throw lastErr || new Error('No se pudo conectar con ningún modelo Gemini disponible.');
  }

  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = rawText.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  const parsed = JSON.parse(cleaned);

  const matchedGenus = sanitizeEnum(parsed.matchedCatalogGenus, VALID_GENERA, 'Geranio / Petunia');
  const catalogProfile = ORCHID_CATALOG[matchedGenus];

  return {
    engineUsed: 'gemini',
    commonName: String(parsed.commonName || catalogProfile.commonName),
    scientificName: String(parsed.scientificName || matchedGenus),
    matchedCatalogGenus: matchedGenus,
    confidencePct: Math.max(10, Math.min(99, Number(parsed.confidencePct) || 88)),
    recommendedSubstrate: sanitizeEnum(
      parsed.recommendedSubstrate,
      VALID_SUBSTRATES,
      catalogProfile.preferredSubstrates[0]
    ),
    recommendedLight: sanitizeEnum(
      parsed.recommendedLight,
      VALID_LIGHTS,
      catalogProfile.preferredLight[0]
    ),
    recommendedVentilation: sanitizeEnum(
      parsed.recommendedVentilation,
      ['baja', 'media', 'alta'] as const,
      'media'
    ),
    idealTempDayC: Number(parsed.idealTempDayC) || Math.round((catalogProfile.idealTempDayRangeC[0] + catalogProfile.idealTempDayRangeC[1]) / 2),
    idealTempNightC: Number(parsed.idealTempNightC) || Math.round((catalogProfile.idealTempNightRangeC[0] + catalogProfile.idealTempNightRangeC[1]) / 2),
    idealHumidityPct: Number(parsed.idealHumidityPct) || Math.round((catalogProfile.idealHumidityRangePct[0] + catalogProfile.idealHumidityRangePct[1]) / 2),
    baseWaterDays: Number(parsed.baseWaterDays) || catalogProfile.baseWaterDays,
    currentStage: sanitizeEnum(parsed.currentStage, VALID_STAGES, 'vegetativo'),
    careSummary: String(parsed.careSummary || catalogProfile.velamenNote),
    expertTips: Array.isArray(parsed.expertTips) && parsed.expertTips.length > 0
      ? parsed.expertTips.map(String).slice(0, 3)
      : catalogProfile.expertTips,
    visualHealthNote: String(parsed.visualHealthNote || 'Planta analizada visualmente con Gemini Vision.'),
  };
}

async function identifyWithPlantNet(imageBlob: Blob, apiKey: string): Promise<PlantIdentificationResult> {
  const formData = new FormData();
  formData.append('images', imageBlob, 'plant.jpg');
  formData.append('organs', 'auto');

  const url = `https://my-api.plantnet.org/v2/identify/all?api-key=${encodeURIComponent(apiKey)}&lang=es`;
  const response = await fetch(url, {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    throw new Error(`PlantNet API (${response.status})`);
  }

  const data = await response.json();
  const top = data?.results?.[0];
  if (!top) {
    throw new Error('PlantNet no encontró coincidencias claras.');
  }

  const sciName = top.species?.scientificNameWithoutAuthor || 'Especie identificada';
  const commonNames: string[] = top.species?.commonNames || [];
  const matchedGenus = matchPlantNameToCatalog(sciName, commonNames);
  const profile = ORCHID_CATALOG[matchedGenus];

  return {
    engineUsed: 'plantnet',
    commonName: commonNames[0] || profile.commonName,
    scientificName: sciName,
    matchedCatalogGenus: matchedGenus,
    confidencePct: Math.max(15, Math.min(99, Math.round((top.score || 0.7) * 100))),
    recommendedSubstrate: profile.preferredSubstrates[0],
    recommendedLight: profile.preferredLight[0],
    recommendedVentilation: 'media',
    idealTempDayC: Math.round((profile.idealTempDayRangeC[0] + profile.idealTempDayRangeC[1]) / 2),
    idealTempNightC: Math.round((profile.idealTempNightRangeC[0] + profile.idealTempNightRangeC[1]) / 2),
    idealHumidityPct: Math.round((profile.idealHumidityRangePct[0] + profile.idealHumidityRangePct[1]) / 2),
    baseWaterDays: profile.baseWaterDays,
    currentStage: 'vegetativo',
    careSummary: `${profile.velamenNote} ${profile.bloomTriggerSummary}`,
    expertTips: profile.expertTips,
    visualHealthNote: `Identificada por PlantNet (${sciName}) con ${Math.round((top.score || 0.7) * 100)}% de similitud.`,
  };
}

/**
 * Clasificador visual local 100% offline como respaldo cuando no hay internet o API Key.
 * Nunca asume que una foto sin API Key es exactamente una especie; sugiere candidatos y lo indica con claridad.
 */
async function identifyOfflineFallback(
  file: File | Blob,
  fallbackReason: string
): Promise<PlantIdentificationResult> {
  const { metrics } = await analyzePhotoInBrowser(file, 'planta_completa');

  let candidates: OrchidGenus[];
  let detectedStage: GrowthStage = 'vegetativo';
  let label = 'Planta de Interior / Jardín (Modo Offline)';

  if (metrics.anthocyaninRatio >= 0.08 || metrics.bloomPigmentRatio >= 0.14) {
    detectedStage = 'floracion';
    label = 'Planta con Flor o Brácteas (Modo Offline)';
    candidates = ['Corona del Inca / Poinsettia', 'Rosa / Rosal', 'Geranio / Petunia', 'Phalaenopsis'];
  } else if (metrics.greenVigorScore >= 72) {
    label = 'Planta Tropical de Follaje (Modo Offline)';
    candidates = ['Monstera', 'Potos / Philodendron', 'Helecho', 'Palmera de Interior'];
  } else if (metrics.brightnessMean > 0.58 && metrics.greenVigorScore < 55) {
    label = 'Suculenta o Aromática (Modo Offline)';
    candidates = ['Suculenta (Echeveria/Aloe)', 'Cactus', 'Romero / Lavanda'];
  } else {
    candidates = ['Potos / Philodendron', 'Ficus', 'Sansevieria / Zamioculcas', 'Phalaenopsis'];
  }

  const primary = candidates[0];
  const profile = ORCHID_CATALOG[primary];

  return {
    engineUsed: 'offline_fallback',
    commonName: label,
    scientificName: primary,
    matchedCatalogGenus: primary,
    confidencePct: 45,
    recommendedSubstrate: profile.preferredSubstrates[0],
    recommendedLight: profile.preferredLight[0],
    recommendedVentilation: 'media',
    idealTempDayC: Math.round((profile.idealTempDayRangeC[0] + profile.idealTempDayRangeC[1]) / 2),
    idealTempNightC: Math.round((profile.idealTempNightRangeC[0] + profile.idealTempNightRangeC[1]) / 2),
    idealHumidityPct: Math.round((profile.idealHumidityRangePct[0] + profile.idealHumidityRangePct[1]) / 2),
    baseWaterDays: profile.baseWaterDays,
    currentStage: detectedStage,
    careSummary: `${profile.velamenNote}`,
    expertTips: profile.expertTips,
    visualHealthNote: `${metrics.summary} (Clorofila ${metrics.greenVigorScore}/100).`,
    offlineCandidates: candidates,
    fallbackReason,
  };
}

/**
 * Motor Híbrido Pro de Identificación de Plantas por Foto:
 * 1. Intenta Gemini Vision (si hay clave y conexión) -> identificación precisa + cuidados a medida.
 * 2. Si no, intenta PlantNet (si hay clave y conexión) -> identificación botánica + perfil del catálogo.
 * 3. Si está sin internet o sin claves, ejecuta el analizador visual local offline en Canvas.
 */
export async function identifyPlantFromPhoto(file: File | Blob): Promise<{
  result: PlantIdentificationResult;
  hdPreviewDataUrl: string;
}> {
  const hdPreviewDataUrl = await optimizeImageForWeb(file, 1600, 0.88);

  const geminiKey = getGeminiApiKey();
  const plantNetKey = getPlantNetApiKey();
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  let failureMsg = '';

  if (isOnline && geminiKey) {
    try {
      const scanDataUrl = await optimizeImageForWeb(file, 1024, 0.85);
      const result = await identifyWithGemini(scanDataUrl, geminiKey);
      return { result, hdPreviewDataUrl };
    } catch (err: any) {
      failureMsg = err?.message || 'Error al consultar Gemini Vision';
      console.warn('Fallo Gemini Vision, intentando respaldo:', err);
    }
  }

  if (isOnline && plantNetKey) {
    try {
      const scanDataUrl = await optimizeImageForWeb(file, 1024, 0.85);
      const res = await fetch(scanDataUrl);
      const blob = await res.blob();
      const result = await identifyWithPlantNet(blob, plantNetKey);
      return { result, hdPreviewDataUrl };
    } catch (err: any) {
      failureMsg = err?.message || 'Error al consultar PlantNet';
      console.warn('Fallo PlantNet, usando modo offline:', err);
    }
  }

  const fallbackReason = !isOnline
    ? 'Sin conexión a internet: usando estimación visual local.'
    : !geminiKey && !plantNetKey
    ? 'Falta configurar una API Key gratuita (Gemini o PlantNet) en la pestaña Respaldo para identificar especies exactas.'
    : `No se pudo usar la IA en la nube (${failureMsg}).`;

  const offlineResult = await identifyOfflineFallback(file, fallbackReason);
  return { result: offlineResult, hdPreviewDataUrl };
}
