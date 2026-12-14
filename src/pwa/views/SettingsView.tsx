import React, { useEffect, useRef, useState } from 'react';
import { Download, Upload, RefreshCw, ShieldCheck, Share, Smartphone, Check, Camera, Palette, Sparkles, KeyRound } from 'lucide-react';
import {
  exportDatabaseBackup,
  getStorageUsageInfo,
  importDatabaseBackup,
  resetToDemoData,
} from '../../db/indexedDb';
import {
  APP_VERSION_LABEL,
  AppThemeKey,
  applyAppTheme,
  getGeminiApiKey,
  getPhotoQualityPreset,
  getPlantNetApiKey,
  getPreferredGeminiModel,
  getStoredTheme,
  PhotoQualityPreset,
  setGeminiApiKey,
  setPhotoQualityPreset,
  setPlantNetApiKey,
  setPreferredGeminiModel,
  THEME_OPTIONS,
} from '../../constants/appConfig';
import { testGeminiConnection } from '../../ml/plantIdentifier';

interface Props {
  onDataChanged: () => void;
  showToast: (msg: string) => void;
}

export const SettingsView: React.FC<Props> = ({ onDataChanged, showToast }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [storageInfo, setStorageInfo] = useState<{ usedMB: number; quotaMB: number | null; persisted: boolean } | null>(null);
  const [photoQuality, setPhotoQuality] = useState<PhotoQualityPreset>(() => getPhotoQualityPreset());
  const [activeTheme, setActiveTheme] = useState<AppThemeKey>(() => getStoredTheme());
  const [geminiKey, setGeminiKeyState] = useState(() => getGeminiApiKey());
  const [geminiModel, setGeminiModelState] = useState(() => getPreferredGeminiModel());
  const [discoveredModels, setDiscoveredModels] = useState<string[]>([]);
  const [plantNetKey, setPlantNetKeyState] = useState(() => getPlantNetApiKey());
  const [testingKey, setTestingKey] = useState(false);
  const [keyTestStatus, setKeyTestStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSaveAiKeys = async () => {
    setGeminiApiKey(geminiKey);
    setPreferredGeminiModel(geminiModel);
    setPlantNetApiKey(plantNetKey);
    if (geminiKey.trim()) {
      setTestingKey(true);
      const res = await testGeminiConnection(geminiKey);
      if (res.availableModels && res.availableModels.length > 0) {
        setDiscoveredModels(res.availableModels);
      }
      setKeyTestStatus(res);
      setTestingKey(false);
      showToast(res.ok ? res.message : 'Clave guardada, revisa el aviso de prueba.');
    } else {
      setKeyTestStatus(null);
      showToast('¡Claves de IA guardadas localmente!');
    }
  };

  useEffect(() => {
    getStorageUsageInfo().then(setStorageInfo);
  }, []);

  const handleThemeChange = (theme: AppThemeKey) => {
    applyAppTheme(theme);
    setActiveTheme(theme);
    const label = THEME_OPTIONS.find((t) => t.key === theme)?.label || theme;
    showToast(`Tema aplicado: ${label}`);
  };

  const handleQualityChange = (preset: PhotoQualityPreset) => {
    setPhotoQualityPreset(preset);
    setPhotoQuality(preset);
    showToast(preset === 'hd' ? 'Calidad fotográfica: HD (1600px)' : 'Calidad fotográfica: Estándar (1200px)');
  };

  const handleExport = async () => {
    try {
      setLoading(true);
      const { fileName, shared } = await exportDatabaseBackup();
      showToast(shared ? `Respaldo listo para guardar (${fileName})` : `¡Respaldo descargado: ${fileName}!`);
    } catch (e: any) {
      alert(`Error al exportar: ${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      setLoading(true);
      const text = await file.text();
      const res = await importDatabaseBackup(text);
      showToast(`¡Restauradas ${res.orchidsRestored} orquídeas y ${res.logsRestored} bitácoras!`);
      onDataChanged();
    } catch (e: any) {
      alert(`Error al importar respaldo: ${e.message}`);
    } finally {
      setLoading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCheckUpdates = async () => {
    try {
      setLoading(true);
      showToast('Buscando última versión...');
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const reg of registrations) {
          await reg.update();
        }
      }
      setTimeout(() => {
        window.location.reload();
      }, 500);
    } catch (e: any) {
      alert(`Error al actualizar: ${e.message}`);
      setLoading(false);
    }
  };

  const handleReset = async () => {
    if (confirm('¿Deseas reiniciar la base de datos con las orquídeas y bitácoras botánicas de demostración?')) {
      try {
        setLoading(true);
        await resetToDemoData();
        showToast('¡Datos de prueba restablecidos con éxito!');
        onDataChanged();
      } catch (e: any) {
        alert(e.message);
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div>
      <div className="responsive-grid-2">
        {/* Columna 1: Tema, Actualizaciones y Respaldo */}
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', letterSpacing: '0.8px', margin: '0 0 8px 4px' }}>
            PALETA DE COLORES Y TEMA VISUAL
          </div>
          <div className="card" style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <Palette size={18} color="var(--color-primary)" />
              <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--color-text)' }}>Personaliza los colores de tu app</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {THEME_OPTIONS.map((t) => {
                const isSelected = activeTheme === t.key;
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => handleThemeChange(t.key)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: isSelected ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                      backgroundColor: isSelected ? 'var(--color-primary-light)' : '#FFF',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ display: 'flex', gap: 3 }}>
                        <span style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: t.primaryHex, display: 'inline-block' }} />
                        <span style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: t.accentHex, display: 'inline-block' }} />
                        <span style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: t.skyHex, display: 'inline-block' }} />
                      </div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)' }}>{t.label}</div>
                        <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>{t.description}</div>
                      </div>
                    </div>
                    {isSelected && <Check size={16} color="var(--color-primary-dark)" />}
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', letterSpacing: '0.8px', margin: '0 0 8px 4px' }}>
            ESCÁNER IA DE PLANTAS POR FOTO (OPCIONAL / GRATIS)
          </div>
          <div className="card" style={{ marginBottom: 14, borderColor: '#E5CEF6', backgroundColor: '#FDF9FF' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <Sparkles size={18} color="var(--color-primary)" />
              <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--color-primary-dark)' }}>
                Reconocimiento Automático Pro (Gemini / PlantNet)
              </span>
            </div>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: '17px', margin: '0 0 10px 0' }}>
              Pega una clave gratuita para que al subir una foto la IA reconozca la especie exacta y rellene todos sus cuidados. Se guarda solo en tu iPhone.
            </p>

            <div className="form-group" style={{ marginBottom: 8 }}>
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <KeyRound size={12} />
                <span>Google Gemini API Key (Recomendada - Gratis en aistudio.google.com)</span>
              </label>
              <input
                type="password"
                className="form-input"
                placeholder="AIza..."
                value={geminiKey}
                onChange={(e) => setGeminiKeyState(e.target.value)}
              />
            </div>

            <div className="form-group" style={{ marginBottom: 8 }}>
              <label className="form-label">Versión / Modelo de Gemini</label>
              <select
                className="form-input"
                value={geminiModel}
                onChange={(e) => {
                  setGeminiModelState(e.target.value);
                  setPreferredGeminiModel(e.target.value);
                }}
              >
                <option value="auto">Automático (El más nuevo disponible en tu cuenta)</option>
                <option value="gemini-flash-latest">gemini-flash-latest (Último Flash oficial)</option>
                <option value="gemini-pro-latest">gemini-pro-latest (Último Pro oficial)</option>
                <option value="gemini-3.5-flash">gemini-3.5-flash</option>
                <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
                <option value="gemini-3.5-pro">gemini-3.5-pro</option>
                {discoveredModels
                  .filter(
                    (m) =>
                      ![
                        'gemini-flash-latest',
                        'gemini-pro-latest',
                        'gemini-3.5-flash',
                        'gemini-3.5-flash-lite',
                        'gemini-3.5-pro',
                      ].includes(m)
                  )
                  .map((m) => (
                    <option key={m} value={m}>
                      {m} (Disponible en tu cuenta)
                    </option>
                  ))}
              </select>
            </div>

            <div className="form-group" style={{ marginBottom: 10 }}>
              <label className="form-label" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <KeyRound size={12} />
                <span>PlantNet API Key (Alternativa - Gratis en my.plantnet.org)</span>
              </label>
              <input
                type="password"
                className="form-input"
                placeholder="2b10..."
                value={plantNetKey}
                onChange={(e) => setPlantNetKeyState(e.target.value)}
              />
            </div>

            <button
              type="button"
              onClick={handleSaveAiKeys}
              disabled={testingKey}
              className="btn-primary"
              style={{ width: '100%', padding: '9px 12px', fontSize: 12.5, borderRadius: 10 }}
            >
              <Check size={15} />
              <span>{testingKey ? 'Probando conexión...' : 'Guardar y Probar Claves de IA'}</span>
            </button>

            {keyTestStatus && (
              <div
                style={{
                  marginTop: 8,
                  padding: '7px 10px',
                  borderRadius: 8,
                  fontSize: 11.5,
                  backgroundColor: keyTestStatus.ok ? 'var(--color-success-light)' : '#FFFBEB',
                  color: keyTestStatus.ok ? '#065F46' : '#92400E',
                  border: `1px solid ${keyTestStatus.ok ? '#A7F3D0' : '#FDE68A'}`,
                }}
              >
                {keyTestStatus.message}
              </div>
            )}
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', letterSpacing: '0.8px', margin: '0 0 8px 4px' }}>
            ACTUALIZACIONES DE LA APLICACIÓN
          </div>
          <div className="card" style={{ marginBottom: 14 }}>
            <p style={{ fontSize: 12.5, color: 'var(--color-text-secondary)', lineHeight: '18px', margin: '0 0 10px 0' }}>
              Versión actual: <strong>{APP_VERSION_LABEL}</strong>. Si se realizaron cambios recientes en el código, puedes forzar la descarga de la última versión aquí:
            </p>
            <button
              onClick={handleCheckUpdates}
              disabled={loading}
              className="btn-primary"
              style={{ width: '100%', padding: '10px 14px', fontSize: 13, borderRadius: 10 }}
            >
              <RefreshCw size={16} />
              <span>{loading ? 'Actualizando...' : 'Comprobar y Forzar Actualización'}</span>
            </button>
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', letterSpacing: '0.8px', margin: '0 0 8px 4px' }}>
            CALIDAD DE FOTOS Y ALMACENAMIENTO
          </div>
          <div className="card" style={{ marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Camera size={17} color="var(--color-primary)" />
              <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--color-text)' }}>Resolución al guardar fotos</span>
            </div>
            <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
              <button
                type="button"
                onClick={() => handleQualityChange('hd')}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: '1px solid',
                  borderColor: photoQuality === 'hd' ? 'var(--color-primary)' : 'var(--color-border)',
                  backgroundColor: photoQuality === 'hd' ? 'var(--color-primary-light)' : '#FFF',
                  color: photoQuality === 'hd' ? 'var(--color-primary-dark)' : 'var(--color-text-secondary)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                HD (1600px)
              </button>
              <button
                type="button"
                onClick={() => handleQualityChange('standard')}
                style={{
                  flex: 1,
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: '1px solid',
                  borderColor: photoQuality === 'standard' ? 'var(--color-primary)' : 'var(--color-border)',
                  backgroundColor: photoQuality === 'standard' ? 'var(--color-primary-light)' : '#FFF',
                  color: photoQuality === 'standard' ? 'var(--color-primary-dark)' : 'var(--color-text-secondary)',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Estándar (1200px)
              </button>
            </div>
            {storageInfo && (
              <div style={{ fontSize: 11.5, color: 'var(--color-text-secondary)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 6, borderTop: '1px solid #EDF2EE' }}>
                <span>Espacio usado: <strong>{storageInfo.usedMB} MB</strong></span>
                <span className={`badge ${storageInfo.persisted ? 'badge-primary' : 'badge-neutral'}`}>
                  {storageInfo.persisted ? 'Almacenamiento Protegido' : 'Almacenamiento Local'}
                </span>
              </div>
            )}
          </div>

          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', letterSpacing: '0.8px', margin: '0 0 8px 4px' }}>
            RESPALDO Y BASE DE DATOS LOCAL
          </div>
          <div className="card">
            <p style={{ fontSize: 12.5, color: 'var(--color-text-secondary)', lineHeight: '18px', margin: '0 0 12px 0' }}>
              Tus datos se guardan en el almacenamiento interno de tu teléfono (IndexedDB). Puedes
              descargar una copia de seguridad o transferirla entre dispositivos:
            </p>

            <button
              onClick={handleExport}
              disabled={loading}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                padding: '12px 0',
                background: 'none',
                border: 'none',
                borderBottom: '1px solid #EDF2EE',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Download size={20} color="var(--color-primary)" />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>Exportar Respaldo (JSON)</div>
                  <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Descargar archivo con tu colección y fotos</div>
                </div>
              </div>
            </button>

            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                padding: '12px 0',
                background: 'none',
                border: 'none',
                borderBottom: '1px solid #EDF2EE',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Upload size={20} color="var(--color-orchid)" />
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--color-text)' }}>Importar Respaldo (JSON)</div>
                  <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Restaurar archivo anterior</div>
                </div>
              </div>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />

            <button
              onClick={handleReset}
              disabled={loading}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                width: '100%',
                padding: '12px 0 4px 0',
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              <RefreshCw size={18} color="var(--color-amber)" />
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--color-amber)' }}>Restablecer Datos de Prueba</div>
                <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Cargar orquídeas y bitácoras botánicas iniciales</div>
              </div>
            </button>
          </div>

          {/* Privacidad 100% Offline */}
          <div className="card" style={{ backgroundColor: '#FAFDFB', borderColor: '#D4E6DC' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <ShieldCheck size={20} color="var(--color-success)" />
              <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: 'var(--color-primary-dark)' }}>
                Privacidad y Almacenamiento 100% Local
              </h4>
            </div>
            <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: '17px', margin: 0 }}>
              Todas tus fotos, bitácoras y cálculos de inteligencia artificial corren dentro de tu propio
              dispositivo. No enviamos datos a servidores externos ni requieres cuentas para usar la app.
            </p>
          </div>
        </div>

        {/* Columna 2: Guía de Instalación Móvil */}
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', letterSpacing: '0.8px', margin: '0 0 8px 4px' }}>
            ACCESO COMO APLICACIÓN NATIVA
          </div>
          <div className="card" style={{ backgroundColor: '#FAFDFB', borderColor: '#D4E6DC' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Smartphone size={20} color="var(--color-primary)" />
              <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: 'var(--color-primary-dark)' }}>
                Cómo instalar como App en tu iPhone / Android
              </h4>
            </div>
            <p style={{ fontSize: 12.5, color: 'var(--color-text-secondary)', lineHeight: '18px', margin: '0 0 10px 0' }}>
              Para tenerla en la pantalla de inicio de tu teléfono y que funcione sin internet ni PC:
            </p>
            <ol style={{ paddingLeft: 18, margin: 0, fontSize: 12, color: 'var(--color-text)', lineHeight: '22px' }}>
              <li>Abre esta página en <strong>Safari</strong> (iPhone) o <strong>Chrome</strong> (Android).</li>
              <li>En iPhone toca el botón <strong>Compartir</strong> (icono <Share size={12} style={{ display: 'inline' }} />). En Android toca los tres puntos (⋮).</li>
              <li>Selecciona <strong>{'\u201C'}Agregar a pantalla de inicio{'\u201D'}</strong>.</li>
              <li>Toca <strong>{'\u201C'}Agregar{'\u201D'}</strong> arriba a la derecha.</li>
            </ol>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 12, fontSize: 11.5, color: 'var(--color-primary-dark)', fontWeight: 600 }}>
              <Check size={14} />
              <span>¡Quedará instalada como app nativa a pantalla completa y 100% offline!</span>
            </div>
          </div>
        </div>
      </div>

      <div style={{ textAlign: 'center', fontSize: 11, color: 'var(--color-text-muted)', marginTop: 24 }}>
        OrquiML PWA Offline • Motor Bayesiano Ridge & Canvas Vision Local
      </div>
    </div>
  );
};

