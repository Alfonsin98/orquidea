import React, { useRef, useState } from 'react';
import { X, Camera, Save, Sparkles, Image as ImageIcon, CheckCircle2 } from 'lucide-react';
import { GrowthStage, LightLevel, Orchid, OrchidGenus, PlantCategory, SubstrateType, VentilationLevel } from '../../types/orchid';
import { GROWTH_STAGE_LABELS, LIGHT_LABELS, ORCHID_CATALOG, SUBSTRATE_RETENTION_FACTOR } from '../../data/orchidCatalog';
import { identifyPlantFromPhoto, PlantIdentificationResult } from '../../ml/plantIdentifier';

interface Props {
  initialOrchid?: Orchid | null;
  onClose: () => void;
  onSave: (orchid: Orchid) => void;
}

const PLANT_CATEGORIES: PlantCategory[] = [
  'Orquídeas',
  'Tropicales de Interior',
  'Suculentas y Cactus',
  'Huerta y Aromáticas',
  'Jardín y Flor',
  'Helechos y Bonsái',
];

const GENERA = Object.keys(ORCHID_CATALOG) as OrchidGenus[];

const SUBSTRATES = Object.keys(SUBSTRATE_RETENTION_FACTOR) as SubstrateType[];

const STAGES: GrowthStage[] = [
  'vegetativo',
  'enraizamiento',
  'vara_floral',
  'floracion',
  'reposo',
  'recuperacion',
];

export const NewOrchidModal: React.FC<Props> = ({ initialOrchid, onClose, onSave }) => {
  const fileCameraRef = useRef<HTMLInputElement>(null);
  const fileGalleryRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState(initialOrchid?.name || '');
  const [genus, setGenus] = useState<OrchidGenus>(initialOrchid?.genus || 'Phalaenopsis');
  const [speciesOrHybrid, setSpeciesOrHybrid] = useState(initialOrchid?.speciesOrHybrid || '');
  const [substrate, setSubstrate] = useState<SubstrateType>(initialOrchid?.substrate || 'corteza_pino');
  const [potTransparent, setPotTransparent] = useState(initialOrchid?.potTransparent ?? true);
  const [potSizeCm, setPotSizeCm] = useState(initialOrchid?.potSizeCm?.toString() || '12');
  const [locationName, setLocationName] = useState(initialOrchid?.locationName || 'Interior luminoso');
  const [defaultLight, setDefaultLight] = useState<LightLevel>(initialOrchid?.defaultLight || 'luz_filtrada_brillante');
  const defaultVentilation: VentilationLevel = initialOrchid?.defaultVentilation || 'media';
  const [tempDay, setTempDay] = useState(initialOrchid?.baselineTempDayC?.toString() || '23');
  const [tempNight, setTempNight] = useState(initialOrchid?.baselineTempNightC?.toString() || '18');
  const [humidity, setHumidity] = useState(initialOrchid?.baselineHumidityPct?.toString() || '60');
  const [currentStage, setCurrentStage] = useState<GrowthStage>(initialOrchid?.currentStage || 'vegetativo');
  const [coverPhotoUri, setCoverPhotoUri] = useState<string | null>(initialOrchid?.coverPhotoUri || null);
  const [notes, setNotes] = useState(initialOrchid?.notes || '');

  const [optimizingPhoto, setOptimizingPhoto] = useState(false);
  const [aiResult, setAiResult] = useState<PlantIdentificationResult | null>(null);

  const applyIdentificationToForm = (res: PlantIdentificationResult, overrideGenus?: OrchidGenus) => {
    const targetGenus = overrideGenus || res.matchedCatalogGenus;
    const profile = ORCHID_CATALOG[targetGenus];
    setGenus(targetGenus);
    if (!initialOrchid) {
      setName(overrideGenus ? profile.commonName.split('/')[0].trim() : res.commonName);
      setSpeciesOrHybrid(overrideGenus ? targetGenus : res.scientificName);
    }
    setSubstrate(overrideGenus ? profile.preferredSubstrates[0] : res.recommendedSubstrate);
    setDefaultLight(overrideGenus ? profile.preferredLight[0] : res.recommendedLight);
    setCurrentStage(res.currentStage);
    setTempDay((overrideGenus ? Math.round((profile.idealTempDayRangeC[0] + profile.idealTempDayRangeC[1]) / 2) : res.idealTempDayC).toString());
    setTempNight((overrideGenus ? Math.round((profile.idealTempNightRangeC[0] + profile.idealTempNightRangeC[1]) / 2) : res.idealTempNightC).toString());
    setHumidity((overrideGenus ? Math.round((profile.idealHumidityRangePct[0] + profile.idealHumidityRangePct[1]) / 2) : res.idealHumidityPct).toString());

    const tipsText = (overrideGenus ? profile.expertTips : res.expertTips)
      .map((t) => `• ${t}`)
      .join('\n');
    const summaryText = overrideGenus ? profile.velamenNote : res.careSummary;
    setNotes(`${summaryText}\n\nCuidados clave:\n${tipsText}`);
  };

  const handlePhotoFile = async (file: File) => {
    try {
      setOptimizingPhoto(true);
      const { result, hdPreviewDataUrl } = await identifyPlantFromPhoto(file);
      setCoverPhotoUri(hdPreviewDataUrl);
      setAiResult(result);
      applyIdentificationToForm(result);
    } catch (err) {
      console.error('Error procesando e identificando foto:', err);
    } finally {
      setOptimizingPhoto(false);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await handlePhotoFile(file);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert('Por favor ingresa un nombre para tu orquídea.');
      return;
    }

    const orchidToSave: Orchid = {
      id: initialOrchid?.id || `orchid_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: name.trim(),
      genus,
      speciesOrHybrid: speciesOrHybrid.trim() || genus,
      acquiredAt: initialOrchid?.acquiredAt || new Date().toISOString(),
      lastRepottedAt: initialOrchid?.lastRepottedAt || new Date().toISOString(),
      substrate,
      potTransparent,
      potSizeCm: parseFloat(potSizeCm) || 12.0,
      locationName: locationName.trim() || 'Interior',
      defaultLight,
      defaultVentilation,
      baselineTempDayC: parseFloat(tempDay) || 23.0,
      baselineTempNightC: parseFloat(tempNight) || 18.0,
      baselineHumidityPct: parseFloat(humidity) || 60.0,
      currentStage,
      coverPhotoUri,
      notes: notes.trim(),
      isDemo: false,
      createdAt: initialOrchid?.createdAt || new Date().toISOString(),
    };

    onSave(orchidToSave);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet modal-sheet-large" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{initialOrchid ? 'Editar Planta' : 'Nueva Planta + Escáner IA'}</h3>
          <button className="modal-close-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          {/* Escáner IA & Foto de Portada */}
          <div className="card" style={{ backgroundColor: 'var(--color-surface-alt)', borderColor: 'var(--color-border)', marginBottom: 14 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
              <div
                onClick={() => fileGalleryRef.current?.click()}
                style={{
                  width: 78,
                  height: 78,
                  borderRadius: 14,
                  border: '1.5px dashed var(--color-primary)',
                  backgroundColor: '#FFF',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  overflow: 'hidden',
                  flexShrink: 0,
                }}
              >
                {optimizingPhoto ? (
                  <span style={{ fontSize: 9.5, color: 'var(--color-primary)', fontWeight: 700, textAlign: 'center', padding: 4 }}>
                    Analizando IA...
                  </span>
                ) : coverPhotoUri ? (
                  <img src={coverPhotoUri} alt="Portada" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <>
                    <Sparkles size={22} color="var(--color-primary)" />
                    <span style={{ fontSize: 9.5, color: 'var(--color-primary-dark)', fontWeight: 700, marginTop: 2 }}>Foto IA</span>
                  </>
                )}
              </div>

              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--color-primary-dark)', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Sparkles size={15} />
                  <span>Identificar Planta con Foto</span>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--color-text-secondary)', marginTop: 2, marginBottom: 8 }}>
                  Sube una foto y la IA detectará la especie y rellenará sus cuidados automáticamente.
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => fileCameraRef.current?.click()}
                    disabled={optimizingPhoto}
                    style={{
                      flex: 1,
                      padding: '7px 8px',
                      borderRadius: 10,
                      border: 'none',
                      background: 'var(--btn-gradient, var(--color-primary))',
                      color: '#FFF',
                      fontSize: 11.5,
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      cursor: 'pointer',
                    }}
                  >
                    <Camera size={14} />
                    <span>Cámara</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileGalleryRef.current?.click()}
                    disabled={optimizingPhoto}
                    style={{
                      flex: 1,
                      padding: '7px 8px',
                      borderRadius: 10,
                      border: '1px solid var(--color-primary)',
                      backgroundColor: '#FFF',
                      color: 'var(--color-primary-dark)',
                      fontSize: 11.5,
                      fontWeight: 700,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      cursor: 'pointer',
                    }}
                  >
                    <ImageIcon size={14} />
                    <span>Galería</span>
                  </button>
                </div>
              </div>
            </div>

            <input ref={fileCameraRef} type="file" accept="image/*" capture="environment" onChange={handlePhotoSelect} style={{ display: 'none' }} />
            <input ref={fileGalleryRef} type="file" accept="image/*" onChange={handlePhotoSelect} style={{ display: 'none' }} />

            {/* Resultado de Identificación IA */}
            {aiResult && (
              <div style={{ marginTop: 10, padding: 10, borderRadius: 12, backgroundColor: '#FFF', border: '1px solid var(--color-border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 6 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 800, color: 'var(--color-primary-dark)' }}>
                    <CheckCircle2 size={15} color="var(--color-success)" />
                    {aiResult.engineUsed === 'gemini'
                      ? 'Identificada con Gemini Vision'
                      : aiResult.engineUsed === 'plantnet'
                      ? 'Identificada con PlantNet'
                      : 'Sugerencia Visual Offline'}
                  </span>
                  <span className="badge badge-primary">{aiResult.confidencePct}% conf.</span>
                </div>
                <div style={{ fontSize: 12, color: 'var(--color-text)', marginBottom: 4 }}>
                  <strong>{aiResult.commonName}</strong> (<em>{aiResult.scientificName}</em>) • Riego base cada <strong>{aiResult.baseWaterDays} días</strong>
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--color-text-secondary)', lineHeight: '16px' }}>
                  {aiResult.visualHealthNote}
                </div>

                {aiResult.fallbackReason && (
                  <div style={{ marginTop: 6, padding: '6px 8px', borderRadius: 8, backgroundColor: '#FFFBEB', border: '1px solid #FDE68A', fontSize: 11, color: '#92400E', lineHeight: '15px' }}>
                    ⚠️ {aiResult.fallbackReason}
                  </div>
                )}

                {aiResult.offlineCandidates && aiResult.offlineCandidates.length > 0 && (
                  <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px solid var(--color-divider)' }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--color-text-muted)', marginBottom: 4 }}>
                      Candidatos locales (toca para rellenar cuidados):
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {aiResult.offlineCandidates.map((cand) => (
                        <button
                          key={cand}
                          type="button"
                          onClick={() => applyIdentificationToForm(aiResult, cand)}
                          style={{
                            padding: '4px 9px',
                            borderRadius: 8,
                            border: '1px solid var(--color-primary)',
                            backgroundColor: genus === cand ? 'var(--color-primary)' : '#FFF',
                            color: genus === cand ? '#FFF' : 'var(--color-primary-dark)',
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          {cand}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Nombre y Especie en fila de 2 columnas */}
          <div className="form-row-2col">
            <div className="form-group">
              <label className="form-label">Nombre de la Planta *</label>
              <input
                type="text"
                className="form-input"
                placeholder="Ej: Phalaenopsis Cascada Blanca"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label">Especie o Híbrido (Opcional)</label>
              <input
                type="text"
                className="form-input"
                placeholder="Ej: Phal. aphrodite, Cattleya walkeriana"
                value={speciesOrHybrid}
                onChange={(e) => setSpeciesOrHybrid(e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Tipo / Especie Botánica</label>
            <select
              className="form-input"
              value={genus}
              onChange={(e) => {
                const nextGenus = e.target.value as OrchidGenus;
                setGenus(nextGenus);
                if (!initialOrchid) {
                  const prefSub = ORCHID_CATALOG[nextGenus]?.preferredSubstrates[0];
                  if (prefSub) setSubstrate(prefSub);
                }
              }}
            >
              {PLANT_CATEGORIES.map((cat) => {
                const groupItems = GENERA.filter((g) => ORCHID_CATALOG[g].category === cat);
                if (groupItems.length === 0) return null;
                return (
                  <optgroup key={cat} label={cat}>
                    {groupItems.map((g) => (
                      <option key={g} value={g}>
                        {g} — {ORCHID_CATALOG[g].commonName}
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </div>

          <div className="form-group">
            <label className="form-label">Etapa de Crecimiento</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {STAGES.map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => setCurrentStage(s)}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 10,
                    border: '1px solid',
                    borderColor: currentStage === s ? 'var(--color-primary)' : '#DFE7E2',
                    backgroundColor: currentStage === s ? 'var(--color-primary)' : '#F0F5F2',
                    color: currentStage === s ? '#FFF' : 'var(--color-text-secondary)',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {GROWTH_STAGE_LABELS[s]}
                </button>
              ))}
            </div>
          </div>

          {/* Sustrato y Maceta */}
          <div className="form-group">
            <label className="form-label">Tipo de Sustrato</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {SUBSTRATES.map((sub) => (
                <button
                  type="button"
                  key={sub}
                  onClick={() => setSubstrate(sub)}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 10,
                    border: '1px solid',
                    borderColor: substrate === sub ? 'var(--color-primary)' : '#DFE7E2',
                    backgroundColor: substrate === sub ? 'var(--color-primary)' : '#F0F5F2',
                    color: substrate === sub ? '#FFF' : 'var(--color-text-secondary)',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {SUBSTRATE_RETENTION_FACTOR[sub]?.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700 }}>Maceta Transparente</div>
              <div style={{ fontSize: 11, color: 'var(--color-text-muted)' }}>Permite fotosíntesis en raíces</div>
            </div>
            <input
              type="checkbox"
              checked={potTransparent}
              onChange={(e) => setPotTransparent(e.target.checked)}
              style={{ width: 18, height: 18, accentColor: 'var(--color-primary)' }}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div className="form-group">
              <label className="form-label">Diámetro Maceta (cm)</label>
              <input
                type="number"
                className="form-input"
                value={potSizeCm}
                onChange={(e) => setPotSizeCm(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Ubicación</label>
              <input
                type="text"
                className="form-input"
                placeholder="Ej: Ventana Este"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Nivel de Luz</label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {(Object.keys(LIGHT_LABELS) as LightLevel[]).map((l) => (
                <button
                  type="button"
                  key={l}
                  onClick={() => setDefaultLight(l)}
                  style={{
                    padding: '5px 8px',
                    borderRadius: 8,
                    border: '1px solid',
                    borderColor: defaultLight === l ? 'var(--color-primary)' : '#DFE7E2',
                    backgroundColor: defaultLight === l ? 'var(--color-primary)' : '#F0F5F2',
                    color: defaultLight === l ? '#FFF' : 'var(--color-text-secondary)',
                    fontSize: 11,
                    cursor: 'pointer',
                  }}
                >
                  {LIGHT_LABELS[l]?.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
            <div className="form-group">
              <label className="form-label">Temp Día (°C)</label>
              <input
                type="number"
                className="form-input"
                value={tempDay}
                onChange={(e) => setTempDay(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Temp Noche (°C)</label>
              <input
                type="number"
                className="form-input"
                value={tempNight}
                onChange={(e) => setTempNight(e.target.value)}
              />
            </div>
            <div className="form-group">
              <label className="form-label">Humedad (%)</label>
              <input
                type="number"
                className="form-input"
                value={humidity}
                onChange={(e) => setHumidity(e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Notas</label>
            <textarea
              className="form-input"
              rows={2}
              placeholder="Ej: Comprada en vivero, brotando raíz nueva..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <button type="submit" className="btn-primary" style={{ marginTop: 10 }}>
            <Save size={18} />
            <span>{initialOrchid ? 'Actualizar Orquídea' : 'Guardar en Teléfono'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};

