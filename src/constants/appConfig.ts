/**
 * Configuración centralizada de versión y preferencias locales de la PWA.
 */
export const APP_VERSION = 'v5';
export const APP_VERSION_LABEL = 'OrquiML v5 (Offline Pro + Calendario + Gráficas)';

export type PhotoQualityPreset = 'hd' | 'standard';

const PHOTO_QUALITY_STORAGE_KEY = 'orquiml_photo_quality';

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
