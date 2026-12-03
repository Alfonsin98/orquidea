export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function sigmoid(z: number): number {
  const safeZ = clamp(z, -30, 30);
  return 1 / (1 + Math.exp(-safeZ));
}

/**
 * Resuelve el posterior Bayesiano Ridge en forma cerrada:
 *   (X^T W X + lambda * I) * beta = X^T W y + lambda * priorBeta
 * Cuando no hay muestras (N = 0), retorna exactamente priorBeta.
 * A medida que N crece en SQLite, los pesos convergen hacia la evidencia empírica del usuario.
 */
export function solveBayesianRidge(
  X: number[][],
  y: number[],
  sampleWeights: number[],
  lambda: number,
  priorBeta: number[]
): number[] {
  const d = priorBeta.length;
  if (d === 0) return [];
  if (X.length === 0 || X.length !== y.length) {
    return [...priorBeta];
  }

  // Construir A = X^T W X + lambda * I  (d x d)
  // y b = X^T W y + lambda * priorBeta  (d)
  const A: number[][] = Array.from({ length: d }, (_, i) =>
    Array.from({ length: d }, (__, j) => (i === j ? lambda : 0))
  );
  const b: number[] = priorBeta.map((p) => lambda * p);

  for (let n = 0; n < X.length; n++) {
    const row = X[n];
    const w = Math.max(0.01, sampleWeights[n] ?? 1);
    const target = y[n];
    for (let i = 0; i < d; i++) {
      const wXi = w * (row[i] ?? 0);
      b[i] += wXi * target;
      for (let j = 0; j < d; j++) {
        A[i][j] += wXi * (row[j] ?? 0);
      }
    }
  }

  return gaussianEliminationSolve(A, b, priorBeta);
}

/**
 * Eliminación Gaussiana con pivoteo parcial para matriz lineal densa pequeña (d <= 20).
 */
export function gaussianEliminationSolve(
  matrix: number[][],
  rhs: number[],
  fallback: number[]
): number[] {
  const n = rhs.length;
  const aug: number[][] = matrix.map((row, i) => [...row, rhs[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const candidate = Math.abs(aug[r][col]);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = r;
      }
    }

    if (maxAbs < 1e-10) {
      return [...fallback];
    }

    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivotVal = aug[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = aug[r][col] / pivotVal;
      for (let c = col; c <= n; c++) {
        aug[r][c] -= factor * aug[col][c];
      }
    }
  }

  const solution = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = aug[i][n];
    for (let j = i + 1; j < n; j++) {
      sum -= aug[i][j] * solution[j];
    }
    solution[i] = sum / aug[i][i];
  }

  return solution;
}

export function dotProduct(a: number[], b: number[]): number {
  let acc = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    acc += a[i] * b[i];
  }
  return acc;
}

export function weightedEuclideanSimilarity(
  a: number[],
  b: number[],
  weights: number[]
): number {
  let sqDist = 0;
  let wSum = 0;
  const len = Math.min(a.length, b.length, weights.length);
  for (let i = 0; i < len; i++) {
    const diff = a[i] - b[i];
    const w = weights[i];
    sqDist += w * diff * diff;
    wSum += w;
  }
  const normalizedDist = Math.sqrt(sqDist / Math.max(1e-6, wSum));
  return Math.exp(-2.2 * normalizedDist);
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function base64ToUint8Array(base64Input: string): Uint8Array {
  const clean = base64Input.replace(/^data:[^;]+;base64,/, '').replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const byteLength = Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
  const bytes = new Uint8Array(byteLength);

  let byteIdx = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c1 = BASE64_CHARS.indexOf(clean[i]);
    const c2 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c3 = clean[i + 2] === '=' ? 0 : Math.max(0, BASE64_CHARS.indexOf(clean[i + 2]));
    const c4 = clean[i + 3] === '=' ? 0 : Math.max(0, BASE64_CHARS.indexOf(clean[i + 3]));

    const triple = (c1 << 18) | (c2 << 12) | (c3 << 6) | c4;
    if (byteIdx < byteLength) bytes[byteIdx++] = (triple >> 16) & 0xff;
    if (byteIdx < byteLength) bytes[byteIdx++] = (triple >> 8) & 0xff;
    if (byteIdx < byteLength) bytes[byteIdx++] = triple & 0xff;
  }

  return bytes;
}

export function rgbToHsv(r255: number, g255: number, b255: number): {
  h: number;
  s: number;
  v: number;
} {
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta > 1e-5) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
  }
  if (h < 0) h += 360;

  const s = max === 0 ? 0 : delta / max;
  const v = max;
  return { h, s, v };
}

/**
 * Inversión de matriz cuadrada pequeña (d x d) mediante Gauss-Jordan con pivoteo parcial.
 */
export function invertMatrix(matrix: number[][]): number[][] | null {
  const n = matrix.length;
  if (n === 0) return [];
  const aug: number[][] = matrix.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (__, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const candidate = Math.abs(aug[r][col]);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-10) return null;

    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivotVal = aug[col][col];
    for (let c = 0; c < 2 * n; c++) {
      aug[col][c] /= pivotVal;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      for (let c = 0; c < 2 * n; c++) {
        aug[r][c] -= factor * aug[col][c];
      }
    }
  }

  return aug.map((row) => row.slice(n));
}

/**
 * Resuelve el posterior Bayesiano Ridge completo y retorna:
 * - beta: pesos aprendidos
 * - covMatrix: matriz de covarianza posterior aproximada (sigma^2 * A^-1)
 * - residualStd: desviación estándar empírica de los residuos
 */
export function solveBayesianRidgeWithUncertainty(
  X: number[][],
  y: number[],
  sampleWeights: number[],
  lambda: number,
  priorBeta: number[]
): {
  beta: number[];
  covMatrix: number[][] | null;
  residualStd: number;
} {
  const d = priorBeta.length;
  if (d === 0) return { beta: [], covMatrix: null, residualStd: 1.5 };
  if (X.length === 0 || X.length !== y.length) {
    return { beta: [...priorBeta], covMatrix: null, residualStd: 1.6 };
  }

  const A: number[][] = Array.from({ length: d }, (_, i) =>
    Array.from({ length: d }, (__, j) => (i === j ? lambda : 0))
  );
  const b: number[] = priorBeta.map((p) => lambda * p);

  for (let n = 0; n < X.length; n++) {
    const row = X[n];
    const w = Math.max(0.01, sampleWeights[n] ?? 1);
    const target = y[n];
    for (let i = 0; i < d; i++) {
      const wXi = w * (row[i] ?? 0);
      b[i] += wXi * target;
      for (let j = 0; j < d; j++) {
        A[i][j] += wXi * (row[j] ?? 0);
      }
    }
  }

  const beta = gaussianEliminationSolve(A, b, priorBeta);

  // Calcular varianza residual ponderada (con piso Bayesiano para evitar sobreconfianza en muestras pequeñas)
  let sqErrSum = 0;
  let wTotal = 0;
  for (let n = 0; n < X.length; n++) {
    const pred = dotProduct(beta, X[n]);
    const err = y[n] - pred;
    const w = Math.max(0.01, sampleWeights[n] ?? 1);
    sqErrSum += w * err * err;
    wTotal += w;
  }
  const empiricalVar = (sqErrSum + 2.2) / (wTotal + 2.0);
  const residualStd = Math.sqrt(clamp(empiricalVar, 0.25, 9.0));

  const aInv = invertMatrix(A);
  const covMatrix = aInv
    ? aInv.map((row) => row.map((val) => val * empiricalVar))
    : null;

  return { beta, covMatrix, residualStd };
}

/**
 * Calcula la desviación estándar predictiva (incertidumbre ± días) para un vector x.
 */
export function predictiveStdForPoint(
  x: number[],
  covMatrix: number[][] | null,
  residualStd: number
): number {
  if (!covMatrix) return residualStd;
  let xCovX = 0;
  for (let i = 0; i < x.length; i++) {
    let rowSum = 0;
    for (let j = 0; j < x.length; j++) {
      rowSum += (covMatrix[i]?.[j] ?? 0) * (x[j] ?? 0);
    }
    xCovX += (x[i] ?? 0) * rowSum;
  }
  return Math.sqrt(clamp(residualStd * residualStd + Math.max(0, xCovX), 0.25, 12.0));
}

/**
 * Regresión lineal ordinaria (OLS) sobre pares (t, y) para detectar tendencias temporales.
 * Retorna la pendiente (cambio de y por unidad de t).
 */
export function computeLinearTrendSlope(points: { t: number; y: number }[]): number {
  if (points.length < 2) return 0;
  let sumT = 0;
  let sumY = 0;
  for (const p of points) {
    sumT += p.t;
    sumY += p.y;
  }
  const meanT = sumT / points.length;
  const meanY = sumY / points.length;

  let num = 0;
  let den = 0;
  for (const p of points) {
    const dt = p.t - meanT;
    num += dt * (p.y - meanY);
    den += dt * dt;
  }
  if (Math.abs(den) < 1e-8) return 0;
  return num / den;
}

/**
 * Calcula Z-score del último valor respecto a la serie histórica previa.
 */
export function computeZScoreAnomaly(history: number[], currentValue: number): {
  mean: number;
  std: number;
  zScore: number;
} {
  if (history.length < 2) {
    return { mean: currentValue, std: 1, zScore: 0 };
  }
  const mean = history.reduce((acc, v) => acc + v, 0) / history.length;
  const variance =
    history.reduce((acc, v) => acc + (v - mean) ** 2, 0) / Math.max(1, history.length - 1);
  const std = Math.max(1.5, Math.sqrt(variance));
  const zScore = (currentValue - mean) / std;
  return { mean, std, zScore };
}

