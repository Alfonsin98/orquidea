import React, { useRef, useState } from 'react';
import { Droplet, Sun, Moon, ThermometerSnowflake, Layers, Flower2, Sparkles, Camera, Image as ImageIcon, Plus } from 'lucide-react';
import { LIGHT_LABELS, ORCHID_CATALOG, SUBSTRATE_RETENTION_FACTOR } from '../../data/orchidCatalog';
import { Orchid, OrchidGenus, PlantCategory } from '../../types/orchid';
import { identifyPlantFromPhoto, PlantIdentificationResult } from '../../ml/plantIdentifier';

const GENERA_KEYS = Object.keys(ORCHID_CATALOG) as OrchidGenus[];
const CATEGORIES: ('Todas' | PlantCategory)[] = [
  'Todas',
  'Orquídeas',
  'Tropicales de Interior',
  'Suculentas y Cactus',
  'Huerta y Aromáticas',
  'Jardín y Flor',
  'Helechos y Bonsái',
];

interface CatalogProps {
  onSaveScannedPlant?: (orchid: Orchid) => void;
}

export const CatalogView: React.FC<CatalogProps> = ({ onSaveScannedPlant }) => {
  const [mode, setMode] = useState<'generos' | 'sustratos'>('generos');
  const [selectedCategory, setSelectedCategory] = useState<'Todas' | PlantCategory>('Todas');
  const [selectedGenus, setSelectedGenus] = useState<OrchidGenus>('Phalaenopsis');

  const scanCameraRef = useRef<HTMLInputElement>(null);
  const scanGalleryRef = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);
  const [scanResult, setScanResult] = useState<{ result: PlantIdentificationResult; photoUri: string } | null>(null);

  const handleQuickScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setScanning(true);
      const { result, hdPreviewDataUrl } = await identifyPlantFromPhoto(file);
      setScanResult({ result, photoUri: hdPreviewDataUrl });
      setSelectedCategory('Todas');
      setSelectedGenus(result.matchedCatalogGenus);
    } catch (err: any) {
      alert(`Error al escanear planta: ${err.message}`);
    } finally {
      setScanning(false);
    }
  };

  const handleAddScannedToCollection = () => {
    if (!scanResult || !onSaveScannedPlant) return;
    const r = scanResult.result;
    const newPlant: Orchid = {
      id: `orchid_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: r.commonName,
      genus: r.matchedCatalogGenus,
      speciesOrHybrid: r.scientificName,
      acquiredAt: new Date().toISOString(),
      lastRepottedAt: new Date().toISOString(),
      substrate: r.recommendedSubstrate,
      potTransparent: ORCHID_CATALOG[r.matchedCatalogGenus]?.category === 'Orquídeas',
      potSizeCm: 14,
      locationName: 'Interior luminoso',
      defaultLight: r.recommendedLight,
      defaultVentilation: r.recommendedVentilation,
      baselineTempDayC: r.idealTempDayC,
      baselineTempNightC: r.idealTempNightC,
      baselineHumidityPct: r.idealHumidityPct,
      currentStage: r.currentStage,
      coverPhotoUri: scanResult.photoUri,
      notes: `${r.careSummary}\n\nCuidados clave:\n${r.expertTips.map((t) => `• ${t}`).join('\n')}`,
      isDemo: false,
      createdAt: new Date().toISOString(),
    };
    onSaveScannedPlant(newPlant);
  };

  const visibleGenera = GENERA_KEYS.filter(
    (g) => selectedCategory === 'Todas' || ORCHID_CATALOG[g].category === selectedCategory
  );

  const activeGenus = visibleGenera.includes(selectedGenus) ? selectedGenus : visibleGenera[0] || 'Phalaenopsis';
  const profile = ORCHID_CATALOG[activeGenus];

  return (
    <div>
      {/* Escáner Rápido con IA */}
      <div className="card" style={{ backgroundColor: 'var(--color-surface-alt)', borderColor: 'var(--color-border)', marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, flexWrap: 'wrap', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: 14, color: 'var(--color-primary-dark)' }}>
            <Sparkles size={17} color="var(--color-orchid)" />
            <span>Escáner Rápido de Plantas con IA</span>
          </div>
          <span className="badge badge-orchid">Vivero / Hogar</span>
        </div>
        <p style={{ fontSize: 12, color: 'var(--color-text-secondary)', margin: '0 0 10px 0', lineHeight: '17px' }}>
          Toma o sube la foto de cualquier planta para saber qué especie es y qué cuidados necesita al instante.
        </p>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={() => scanCameraRef.current?.click()}
            disabled={scanning}
            className="btn-primary"
            style={{ flex: 1, padding: '9px 12px', fontSize: 12.5, borderRadius: 10 }}
          >
            <Camera size={15} />
            <span>{scanning ? 'Analizando...' : 'Escanear con Cámara'}</span>
          </button>
          <button
            type="button"
            onClick={() => scanGalleryRef.current?.click()}
            disabled={scanning}
            style={{
              flex: 1,
              padding: '9px 12px',
              borderRadius: 10,
              border: '1px solid var(--color-primary)',
              backgroundColor: '#FFF',
              color: 'var(--color-primary-dark)',
              fontSize: 12.5,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <ImageIcon size={15} />
            <span>Subir Foto</span>
          </button>
        </div>
        <input ref={scanCameraRef} type="file" accept="image/*" capture="environment" onChange={handleQuickScan} style={{ display: 'none' }} />
        <input ref={scanGalleryRef} type="file" accept="image/*" onChange={handleQuickScan} style={{ display: 'none' }} />

        {scanResult && (
          <div style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: '#FFF', border: '1px solid var(--color-border)' }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
              <img
                src={scanResult.photoUri}
                alt={scanResult.result.commonName}
                style={{ width: 64, height: 64, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }}
              />
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                  <strong style={{ fontSize: 14, color: 'var(--color-text)' }}>{scanResult.result.commonName}</strong>
                  <span className="badge badge-primary">{scanResult.result.confidencePct}%</span>
                </div>
                <div style={{ fontSize: 12, fontStyle: 'italic', color: 'var(--color-text-secondary)' }}>
                  {scanResult.result.scientificName}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--color-primary-dark)', marginTop: 2 }}>
                  Riego c/ <strong>{scanResult.result.baseWaterDays} días</strong> • Luz: <strong>{LIGHT_LABELS[scanResult.result.recommendedLight]?.label}</strong>
                </div>
              </div>
            </div>

            <p style={{ fontSize: 12.5, color: 'var(--color-text)', margin: '0 0 8px 0', lineHeight: '17px' }}>
              {scanResult.result.careSummary}
            </p>
            {scanResult.result.fallbackReason && (
              <div style={{ marginBottom: 8, padding: '6px 8px', borderRadius: 8, backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', fontSize: 11, color: '#92400E', lineHeight: '15px' }}>
                ⚠️ {scanResult.result.fallbackReason}
              </div>
            )}
            <div style={{ fontSize: 11.5, color: 'var(--color-text-secondary)', marginBottom: 10 }}>
              <strong>Sustrato sugerido:</strong> {SUBSTRATE_RETENTION_FACTOR[scanResult.result.recommendedSubstrate]?.label} •{' '}
              <strong>Temp ideal:</strong> {scanResult.result.idealTempNightC}–{scanResult.result.idealTempDayC}°C •{' '}
              <strong>HR:</strong> {scanResult.result.idealHumidityPct}%
            </div>

            {onSaveScannedPlant && (
              <button
                type="button"
                onClick={handleAddScannedToCollection}
                className="btn-primary"
                style={{ width: '100%', padding: '9px 12px', fontSize: 12.5, borderRadius: 10 }}
              >
                <Plus size={15} />
                <span>Guardar en Mi Colección con Estos Cuidados</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Switch superior */}
      <div
        style={{
          display: 'flex',
          backgroundColor: '#E4EDE7',
          borderRadius: 12,
          padding: 3,
          marginBottom: 14,
        }}
      >
        <button
          onClick={() => setMode('generos')}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: '8px 0',
            borderRadius: 10,
            border: 'none',
            backgroundColor: mode === 'generos' ? 'var(--color-primary)' : 'transparent',
            color: mode === 'generos' ? '#FFF' : 'var(--color-text-secondary)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <Flower2 size={16} />
          <span>Plantas ({GENERA_KEYS.length})</span>
        </button>

        <button
          onClick={() => setMode('sustratos')}
          style={{
            flex: 1,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            padding: '8px 0',
            borderRadius: 10,
            border: 'none',
            backgroundColor: mode === 'sustratos' ? 'var(--color-primary)' : 'transparent',
            color: mode === 'sustratos' ? '#FFF' : 'var(--color-text-secondary)',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          <Layers size={16} />
          <span>Sustratos</span>
        </button>
      </div>

      {mode === 'generos' ? (
        <div>
          {/* Filtro por Categoría */}
          <div className="filters-container" style={{ marginBottom: 8 }}>
            {CATEGORIES.map((cat) => {
              const isActive = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: 16,
                    border: '1px solid',
                    borderColor: isActive ? 'var(--color-orchid)' : 'var(--color-border)',
                    backgroundColor: isActive ? 'var(--color-orchid)' : '#FFF',
                    color: isActive ? '#FFF' : 'var(--color-text-secondary)',
                    fontSize: 11.5,
                    fontWeight: 700,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* Píldoras horizontales de especies */}
          <div className="filters-container">
            {visibleGenera.map((g) => {
              const isActive = activeGenus === g;
              return (
                <button
                  key={g}
                  onClick={() => setSelectedGenus(g)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 18,
                    border: '1px solid',
                    borderColor: isActive ? 'var(--color-primary)' : 'var(--color-border)',
                    backgroundColor: isActive ? 'var(--color-primary)' : '#FFF',
                    color: isActive ? '#FFF' : 'var(--color-text-secondary)',
                    fontSize: 12,
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                >
                  {g}
                </button>
              );
            })}
          </div>

          {/* Ficha técnica del género */}
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: 'var(--color-text)' }}>{profile.genus}</h3>
                <div style={{ fontSize: 13, color: 'var(--color-text-secondary)', fontStyle: 'italic', marginTop: 2 }}>
                  {profile.commonName}
                </div>
              </div>
              <span className="badge badge-primary">{profile.growthHabit.toUpperCase()}</span>
            </div>

            {/* Cuadrícula de parámetros */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 8,
                backgroundColor: '#F3F8F5',
                borderRadius: 12,
                padding: 10,
                marginBottom: 14,
                textAlign: 'center',
              }}
            >
              <div style={{ padding: 6 }}>
                <Droplet size={18} color="var(--color-water)" style={{ margin: '0 auto 2px auto' }} />
                <div style={{ fontSize: 13, fontWeight: 700 }}>~{profile.baseWaterDays} días</div>
                <div style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>Riego base</div>
              </div>

              <div style={{ padding: 6 }}>
                <Sun size={18} color="var(--color-amber)" style={{ margin: '0 auto 2px auto' }} />
                <div style={{ fontSize: 13, fontWeight: 700 }}>
                  {profile.idealTempDayRangeC[0]}–{profile.idealTempDayRangeC[1]}°C
                </div>
                <div style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>Día ideal</div>
              </div>

              <div style={{ padding: 6 }}>
                <Moon size={18} color="var(--color-orchid)" style={{ margin: '0 auto 2px auto' }} />
                <div style={{ fontSize: 13, fontWeight: 700 }}>
                  {profile.idealTempNightRangeC[0]}–{profile.idealTempNightRangeC[1]}°C
                </div>
                <div style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>Noche ideal</div>
              </div>

              <div style={{ padding: 6 }}>
                <ThermometerSnowflake size={18} color="var(--color-primary)" style={{ margin: '0 auto 2px auto' }} />
                <div style={{ fontSize: 13, fontWeight: 700 }}>≥ {profile.bloomDeltaTempC}°C</div>
                <div style={{ fontSize: 10, color: 'var(--color-text-muted)' }}>Salto térmico flor</div>
              </div>
            </div>

            {/* Diagnóstico de raíces */}
            <div style={{ marginBottom: 12, paddingBottom: 10, borderBottom: '1px solid #EDF2EE' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)', marginBottom: 4 }}>
                🌿 Diagnóstico de Raíces y Velamen
              </div>
              <div style={{ fontSize: 12.5, lineHeight: '18px', color: 'var(--color-text-secondary)' }}>
                {profile.velamenNote}
              </div>
            </div>

            {/* Estímulo de Floración */}
            <div style={{ marginBottom: 14, paddingBottom: 10, borderBottom: '1px solid #EDF2EE' }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-orchid-deep)', marginBottom: 4 }}>
                🌸 Inducción de Floración
              </div>
              <div style={{ fontSize: 12.5, lineHeight: '18px', color: 'var(--color-text-secondary)' }}>
                {profile.bloomTriggerSummary}
              </div>
            </div>

            {/* Tips de cultivo */}
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-text)', marginBottom: 8 }}>
                Consejos Clave de Experto:
              </div>
              {profile.expertTips.map((tip, idx) => (
                <div key={idx} style={{ display: 'flex', gap: 8, marginBottom: 8, fontSize: 12.5, lineHeight: '17px' }}>
                  <span
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 10,
                      backgroundColor: 'var(--color-primary-light)',
                      color: 'var(--color-primary-dark)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 11,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {idx + 1}
                  </span>
                  <span style={{ color: 'var(--color-text)' }}>{tip}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div>
          <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', lineHeight: '18px', margin: '0 0 12px 0' }}>
            El sustrato es el factor #1 que determina cuántos días tarda en secar la maceta. El
            motor de Machine Learning aplica un factor de retención sobre cada riego registrado:
          </p>

          <div className="responsive-grid-3">
            {Object.entries(SUBSTRATE_RETENTION_FACTOR).map(([key, item]) => (
              <div key={key} className="card" style={{ margin: 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <h4 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>{item.label}</h4>
                  <span
                    className={`badge ${item.factor > 1.2 ? 'badge-water' : item.factor < 0.8 ? 'badge-amber' : 'badge-primary'}`}
                  >
                    Retención x{item.factor.toFixed(2)}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--color-text-secondary)', lineHeight: '17px', marginBottom: 8 }}>
                  {item.description}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 6, borderTop: '1px solid #EEF4F0', fontSize: 11.5 }}>
                  <span style={{ color: 'var(--color-text-muted)' }}>Vida útil recomendada:</span>
                  <strong style={{ color: 'var(--color-primary-dark)' }}>{item.maxRecommendedMonths} meses</strong>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

