/**
 * Configuración centralizada de versión, tema visual y preferencias locales de la PWA.
 */
export const APP_VERSION = 'v14';
export const APP_VERSION_LABEL = 'OrquiML v14 (Gemini Latest + Selector de Modelo)';

export type PhotoQualityPreset = 'hd' | 'standard';
export type AppThemeKey = 'morado_rosa' | 'celeste_lila' | 'botanico';

const PHOTO_QUALITY_STORAGE_KEY = 'orquiml_photo_quality';
const THEME_STORAGE_KEY = 'orquiml_theme';
const GEMINI_KEY_STORAGE = 'orquiml_gemini_api_key';
const GEMINI_MODEL_STORAGE = 'orquiml_gemini_model';
const PLANTNET_KEY_STORAGE = 'orquiml_plantnet_api_key';

export function getPreferredGeminiModel(): string {
  try {
    return localStorage.getItem(GEMINI_MODEL_STORAGE)?.trim() || 'auto';
  } catch {
    return 'auto';
  }
}

export function setPreferredGeminiModel(model: string): void {
  try {
    const trimmed = model.trim();
    if (trimmed && trimmed !== 'auto') localStorage.setItem(GEMINI_MODEL_STORAGE, trimmed);
    else localStorage.removeItem(GEMINI_MODEL_STORAGE);
  } catch {
    // ignorar
  }
}

export function getGeminiApiKey(): string {
  try {
    return localStorage.getItem(GEMINI_KEY_STORAGE)?.trim() || '';
  } catch {
    return '';
  }
}

export function setGeminiApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    else localStorage.removeItem(GEMINI_KEY_STORAGE);
  } catch {
    // ignorar
  }
}

export function getPlantNetApiKey(): string {
  try {
    return localStorage.getItem(PLANTNET_KEY_STORAGE)?.trim() || '';
  } catch {
    return '';
  }
}

export function setPlantNetApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) localStorage.setItem(PLANTNET_KEY_STORAGE, trimmed);
    else localStorage.removeItem(PLANTNET_KEY_STORAGE);
  } catch {
    // ignorar
  }
}

export const THEME_OPTIONS: {
  key: AppThemeKey;
  label: string;
  description: string;
  primaryHex: string;
  accentHex: string;
  skyHex: string;
}[] = [
  {
    key: 'morado_rosa',
    label: 'Morado & Rosa Vibrante',
    description: 'Morado intenso, rosa fucsia y detalles celestes',
    primaryHex: '#8B2FC9',
    accentHex: '#EC4899',
    skyHex: '#0EA5E9',
  },
  {
    key: 'celeste_lila',
    label: 'Celeste & Lila Pastel',
    description: 'Celeste cielo luminoso con toques lila y turquesa',
    primaryHex: '#0284C7',
    accentHex: '#A855F7',
    skyHex: '#06B6D4',
  },
  {
    key: 'botanico',
    label: 'Verde Botánico Clásico',
    description: 'Esmeralda natural con acentos púrpura',
    primaryHex: '#1E6B52',
    accentHex: '#8B3D88',
    skyHex: '#1F7AE0',
  },
];

export function getStoredTheme(): AppThemeKey {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'morado_rosa' || saved === 'celeste_lila' || saved === 'botanico') {
      return saved;
    }
  } catch {
    // localStorage no disponible
  }
  return 'morado_rosa';
}

export function applyAppTheme(theme: AppThemeKey): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignorar
  }
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    const found = THEME_OPTIONS.find((t) => t.key === theme);
    if (metaTheme && found) {
      metaTheme.setAttribute('content', found.primaryHex);
    }
  }
}

export function getPhotoQualityPreset(): PhotoQualityPreset {
  try {
    const saved = localStorage.getItem(PHOTO_QUALITY_STORAGE_KEY);
    if (saved === 'standard' || saved === 'hd') return saved;
  } catch {
    // localStorage no disponible
  }
  return 'hd';
}

export function setPhotoQualityPreset(preset: PhotoQualityPreset): void {
  try {
    localStorage.setItem(PHOTO_QUALITY_STORAGE_KEY, preset);
  } catch {
    // ignorar error de almacenamiento
  }
}

export function getPreferredPhotoMaxDim(): number {
  return getPhotoQualityPreset() === 'standard' ? 1200 : 1600;
}
