import { getGeminiApiKey, getPlantNetApiKey } from '../constants/appConfig';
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
    { keywords: ['pelargonium', 'geranio', 'petunia', 'impatiens'], genus: 'Geranio / Petunia' },
    { keywords: ['bonsai', 'juniperus', 'ulmus', 'acer palmatum'], genus: 'Bonsái' },
  ];

  for (const rule of rules) {
    if (rule.keywords.some((kw) => haystack.includes(kw))) {
      return rule.genus;
    }
  }

  return 'Potos / Philodendron';
}

async function identifyWithGemini(base64DataUrl: string, apiKey: string): Promise<PlantIdentificationResult> {
  const base64Only = base64DataUrl.replace(/^data:image\/\w+;base64,/, '');

  const prompt = `Eres un botánico experto. Analiza la foto de esta planta e identifícala con precisión.
Responde ÚNICAMENTE con un objeto JSON válido (sin markdown ni texto extra) con esta estructura exacta:
{
  "commonName": "Nombre común en español claro (ej: Monstera Deliciosa)",
  "scientificName": "Nombre científico (ej: Monstera deliciosa)",
  "matchedCatalogGenus": "El más cercano de esta lista exacta: ${VALID_GENERA.join(' | ')}",
  "confidencePct": 90,
  "recommendedSubstrate": "Uno de: ${VALID_SUBSTRATES.join(' | ')}",
  "recommendedLight": "Uno de: ${VALID_LIGHTS.join(' | ')}",
  "recommendedVentilation": "baja | media | alta",
  "idealTempDayC": 23,
  "idealTempNightC": 17,
  "idealHumidityPct": 60,
  "baseWaterDays": 7,
  "currentStage": "Uno de: ${VALID_STAGES.join(' | ')}",
  "careSummary": "Resumen práctico de 2 a 3 frases sobre riego, luz y cuidados clave en español.",
  "expertTips": ["Consejo práctico 1", "Consejo práctico 2", "Consejo práctico 3"],
  "visualHealthNote": "Evaluación breve del estado visual de la planta en la foto (hidratación, color de hojas, floración)."
}`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: 'image/jpeg',
                data: base64Only,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Gemini API (${response.status}): ${errText.slice(0, 140)}`);
  }

  const data = await response.json();
  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const cleaned = rawText.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  const parsed = JSON.parse(cleaned);

  const matchedGenus = sanitizeEnum(parsed.matchedCatalogGenus, VALID_GENERA, 'Phalaenopsis');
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
 */
async function identifyOfflineFallback(file: File | Blob): Promise<PlantIdentificationResult> {
  const { metrics } = await analyzePhotoInBrowser(file, 'planta_completa');

  let candidates: OrchidGenus[];
  let detectedStage: GrowthStage = 'vegetativo';

  if (metrics.bloomPigmentRatio >= 0.16) {
    detectedStage = 'floracion';
    candidates = ['Phalaenopsis', 'Rosa / Rosal', 'Hortensia / Gardenia'];
  } else if (metrics.greenVigorScore >= 72) {
    candidates = ['Monstera', 'Potos / Philodendron', 'Helecho'];
  } else if (metrics.brightnessMean > 0.58 && metrics.greenVigorScore < 55) {
    candidates = ['Suculenta (Echeveria/Aloe)', 'Cactus', 'Romero / Lavanda'];
  } else {
    candidates = ['Phalaenopsis', 'Sansevieria / Zamioculcas', 'Ficus'];
  }

  const primary = candidates[0];
  const profile = ORCHID_CATALOG[primary];

  return {
    engineUsed: 'offline_fallback',
    commonName: profile.commonName,
    scientificName: primary,
    matchedCatalogGenus: primary,
    confidencePct: 52,
    recommendedSubstrate: profile.preferredSubstrates[0],
    recommendedLight: profile.preferredLight[0],
    recommendedVentilation: 'media',
    idealTempDayC: Math.round((profile.idealTempDayRangeC[0] + profile.idealTempDayRangeC[1]) / 2),
    idealTempNightC: Math.round((profile.idealTempNightRangeC[0] + profile.idealTempNightRangeC[1]) / 2),
    idealHumidityPct: Math.round((profile.idealHumidityRangePct[0] + profile.idealHumidityRangePct[1]) / 2),
    baseWaterDays: profile.baseWaterDays,
    currentStage: detectedStage,
    careSummary: `${profile.velamenNote} (Sugerencia offline: selecciona abajo si corresponde a otra especie).`,
    expertTips: profile.expertTips,
    visualHealthNote: `${metrics.summary} (Clorofila ${metrics.greenVigorScore}/100).`,
    offlineCandidates: candidates,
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

  if (isOnline && geminiKey) {
    try {
      const scanDataUrl = await optimizeImageForWeb(file, 1024, 0.85);
      const result = await identifyWithGemini(scanDataUrl, geminiKey);
      return { result, hdPreviewDataUrl };
    } catch (err) {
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
    } catch (err) {
      console.warn('Fallo PlantNet, usando modo offline:', err);
    }
  }

  const offlineResult = await identifyOfflineFallback(file);
  return { result: offlineResult, hdPreviewDataUrl };
}
