import React from 'react';
import { CareLog } from '../../types/orchid';

interface Props {
  logs: CareLog[];
}

/**
 * Gráfica SVG ligera sin dependencias externas que muestra la evolución temporal
 * de la Clorofila Foliar y la Hidratación del Velamen en los registros con foto.
 */
export const EvolutionChart: React.FC<Props> = ({ logs }) => {
  const pointsData = logs
    .filter((l) => l.photoMetrics)
    .sort((a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime())
    .slice(-12);

  if (pointsData.length < 2) {
    return null;
  }

  const width = 340;
  const height = 135;
  const padLeft = 28;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 24;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const getX = (idx: number) =>
    padLeft + (idx / Math.max(1, pointsData.length - 1)) * innerW;

  const getY = (score: number) =>
    padTop + innerH - (Math.max(0, Math.min(100, score)) / 100) * innerH;

  const greenPoints = pointsData
    .map((l, idx) => `${getX(idx).toFixed(1)},${getY(l.photoMetrics!.greenVigorScore).toFixed(1)}`)
    .join(' ');

  const velamenPoints = pointsData
    .map((l, idx) => `${getX(idx).toFixed(1)},${getY(l.photoMetrics!.velamenHydrationScore).toFixed(1)}`)
    .join(' ');

  return (
    <div className="card" style={{ backgroundColor: '#FAFDFB', borderColor: '#D4E6DC', marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, flexWrap: 'wrap', gap: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--color-primary-dark)' }}>
          Evolución Botánica ({pointsData.length} mediciones)
        </div>
        <div style={{ display: 'flex', gap: 10, fontSize: 11, fontWeight: 600 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--color-success)' }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#1D8348', display: 'inline-block' }} />
            Clorofila
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--color-water)' }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#1F7AE0', display: 'inline-block' }} />
            Velamen
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
      >
        {/* Líneas guía horizontales (0%, 50%, 100%) */}
        {[0, 50, 100].map((val) => {
          const y = getY(val);
          return (
            <g key={val}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#E2EBE5"
                strokeWidth="1"
                strokeDasharray={val === 50 ? '3,3' : undefined}
              />
              <text
                x={padLeft - 5}
                y={y + 3}
                textAnchor="end"
                fontSize="8.5"
                fill="#7B9086"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Línea de Hidratación del Velamen */}
        <polyline
          fill="none"
          stroke="#1F7AE0"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={velamenPoints}
        />

        {/* Línea de Vigor de Clorofila */}
        <polyline
          fill="none"
          stroke="#1D8348"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={greenPoints}
        />

        {/* Puntos y etiquetas de fechas */}
        {pointsData.map((l, idx) => {
          const x = getX(idx);
          const yGreen = getY(l.photoMetrics!.greenVigorScore);
          const yVelamen = getY(l.photoMetrics!.velamenHydrationScore);
          const showLabel = idx === 0 || idx === pointsData.length - 1 || pointsData.length <= 5;
          const dateLabel = new Date(l.recordedAt).toLocaleDateString(undefined, {
            day: '2-digit',
            month: '2-digit',
          });

          return (
            <g key={l.id}>
              <circle cx={x} cy={yVelamen} r="3" fill="#FFF" stroke="#1F7AE0" strokeWidth="1.8" />
              <circle cx={x} cy={yGreen} r="3.2" fill="#FFF" stroke="#1D8348" strokeWidth="2" />
              {showLabel && (
                <text
                  x={x}
                  y={height - 6}
                  textAnchor={idx === 0 ? 'start' : idx === pointsData.length - 1 ? 'end' : 'middle'}
                  fontSize="8.5"
                  fill="#4E6359"
                >
                  {dateLabel}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
};
