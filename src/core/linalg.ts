import type {
  ComplexNum,
  Eigen2x2Result,
  FourSubspacesResult,
  GramSchmidtResult,
  GramSchmidtStep,
  InertiaIndices,
  LeastSquaresResult,
  LinearSystemSolution,
  LowRankApproxResult,
  Mat,
  Pca2DResult,
  QuadraticDefiniteness,
  RrefResult,
  RrefStep,
  SvdResult,
  SymmetricEigenResult,
  Vec2,
  Vec3,
  VecN,
} from './types';

export const EPS = 1e-9;

function fmtLatexNum(x: number, digits = 2): string {
  if (!Number.isFinite(x)) {
    if (Number.isNaN(x)) return '\\text{NaN}';
    return x > 0 ? '\\infty' : '-\\infty';
  }
  const cleaned = Math.abs(x) < 1e-10 ? 0 : x;
  const trimmed = cleaned
    .toFixed(digits)
    .replace(/(\.\d*?[1-9])0+$/, '$1')
    .replace(/\.0+$/, '');
  return trimmed === '-0' ? '0' : trimmed;
}

function matToLatexInline(M: Mat, augColIndex?: number): string {
  if (M.length === 0) return '\\begin{bmatrix}\\end{bmatrix}';
  const cols = M[0]?.length ?? 0;
  if (augColIndex !== undefined && augColIndex > 0 && augColIndex < cols) {
    const spec = `${'c'.repeat(augColIndex)}|${'c'.repeat(cols - augColIndex)}`;
    const rows = M.map((r) => r.map((v) => fmtLatexNum(v)).join(' & '));
    return `\\left[\\begin{array}{${spec}} ${rows.join(' \\\\ ')} \\end{array}\\right]`;
  }
  const rows = M.map((r) => r.map((v) => fmtLatexNum(v)).join(' & '));
  return `\\begin{bmatrix} ${rows.join(' \\\\ ')} \\end{bmatrix}`;
}

function vecToLatexInline(v: VecN): string {
  return `\\begin{bmatrix} ${v.map((x) => fmtLatexNum(x)).join(' \\\\ ')} \\end{bmatrix}`;
}

// ============================================================
// Vector Operations
// ============================================================

export function vecAdd(a: VecN, b: VecN): VecN {
  if (a.length !== b.length) {
    throw new Error(`vecAdd dimension mismatch: ${a.length} vs ${b.length}`);
  }
  return a.map((v, i) => v + b[i]);
}

export function vecSub(a: VecN, b: VecN): VecN {
  if (a.length !== b.length) {
    throw new Error(`vecSub dimension mismatch: ${a.length} vs ${b.length}`);
  }
  return a.map((v, i) => v - b[i]);
}

export function vecScale(a: VecN, s: number): VecN {
  return a.map((v) => v * s);
}

export function dot(a: VecN, b: VecN): number {
  if (a.length !== b.length) {
    throw new Error(`dot dimension mismatch: ${a.length} vs ${b.length}`);
  }
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

export function cross3(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function normSq(a: VecN): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    sum += a[i] * a[i];
  }
  return sum;
}

export function norm(a: VecN): number {
  return Math.sqrt(normSq(a));
}

export function normalize(a: VecN, tol = EPS): VecN {
  const n = norm(a);
  if (n < tol) {
    return a.map(() => 0);
  }
  return a.map((v) => v / n);
}

export function project(u: VecN, v: VecN, tol = EPS): VecN {
  const denom = normSq(v);
  if (denom < tol) {
    return u.map(() => 0);
  }
  const scale = dot(u, v) / denom;
  return vecScale(v, scale);
}

export function angleBetween(a: VecN, b: VecN, tol = EPS): number {
  const na = norm(a);
  const nb = norm(b);
  if (na < tol || nb < tol) {
    return 0;
  }
  const cosTheta = Math.max(-1, Math.min(1, dot(a, b) / (na * nb)));
  return Math.acos(cosTheta);
}

export function linearDependence(
  vectors: VecN[],
  tol = EPS
): {
  dependent: boolean;
  rank: number;
  pivotIndices: number[];
  coefficients: number[] | null;
} {
  const k = vectors.length;
  if (k === 0) {
    return { dependent: false, rank: 0, pivotIndices: [], coefficients: null };
  }
  const m = vectors[0].length;
  const A: Mat = Array.from({ length: m }, (_, row) =>
    vectors.map((v) => {
      if (v.length !== m) {
        throw new Error('linearDependence: all vectors must have the same dimension');
      }
      return v[row];
    })
  );
  const res = rrefWithSteps(A, undefined, tol);
  const dependent = res.rank < k;
  if (!dependent) {
    return {
      dependent: false,
      rank: res.rank,
      pivotIndices: res.pivotCols,
      coefficients: null,
    };
  }
  const freeCol = res.freeCols[0];
  const coeffs = new Array<number>(k).fill(0);
  coeffs[freeCol] = 1;
  for (const { row, col } of res.pivots) {
    coeffs[col] = -res.rrefA[row][freeCol];
  }
  return {
    dependent: true,
    rank: res.rank,
    pivotIndices: res.pivotCols,
    coefficients: coeffs,
  };
}

export function maximalIndependentSubset(
  vectors: VecN[],
  tol = EPS
): { indices: number[]; basis: VecN[]; rank: number } {
  if (vectors.length === 0) {
    return { indices: [], basis: [], rank: 0 };
  }
  const m = vectors[0].length;
  const A: Mat = Array.from({ length: m }, (_, row) =>
    vectors.map((v) => {
      if (v.length !== m) {
        throw new Error('maximalIndependentSubset: all vectors must have the same dimension');
      }
      return v[row];
    })
  );
  const res = rrefWithSteps(A, undefined, tol);
  return {
    indices: res.pivotCols,
    basis: res.pivotCols.map((idx) => [...vectors[idx]]),
    rank: res.rank,
  };
}

// ============================================================
// Matrix Operations
// ============================================================

export function matIdentity(n: number): Mat {
  return Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
  );
}

export function matZeros(m: number, n: number): Mat {
  return Array.from({ length: m }, () => new Array<number>(n).fill(0));
}

export function matClone(A: Mat): Mat {
  return A.map((row) => [...row]);
}

export function matShape(A: Mat): { rows: number; cols: number } {
  const rows = A.length;
  const cols = rows > 0 ? A[0].length : 0;
  return { rows, cols };
}

export function matTranspose(A: Mat): Mat {
  const { rows, cols } = matShape(A);
  if (rows === 0 || cols === 0) {
    return matZeros(cols, rows);
  }
  return Array.from({ length: cols }, (_, j) =>
    Array.from({ length: rows }, (_, i) => A[i][j])
  );
}

export function matAdd(A: Mat, B: Mat): Mat {
  const sa = matShape(A);
  const sb = matShape(B);
  if (sa.rows !== sb.rows || sa.cols !== sb.cols) {
    throw new Error(`matAdd dimension mismatch: ${sa.rows}x${sa.cols} vs ${sb.rows}x${sb.cols}`);
  }
  return A.map((row, i) => row.map((v, j) => v + B[i][j]));
}

export function matSub(A: Mat, B: Mat): Mat {
  const sa = matShape(A);
  const sb = matShape(B);
  if (sa.rows !== sb.rows || sa.cols !== sb.cols) {
    throw new Error(`matSub dimension mismatch: ${sa.rows}x${sa.cols} vs ${sb.rows}x${sb.cols}`);
  }
  return A.map((row, i) => row.map((v, j) => v - B[i][j]));
}

export function matScale(A: Mat, s: number): Mat {
  return A.map((row) => row.map((v) => v * s));
}

export function matMul(A: Mat, B: Mat): Mat {
  const sa = matShape(A);
  const sb = matShape(B);
  if (sa.cols !== sb.rows) {
    throw new Error(`matMul dimension mismatch: ${sa.rows}x${sa.cols} * ${sb.rows}x${sb.cols}`);
  }
  const C = matZeros(sa.rows, sb.cols);
  for (let i = 0; i < sa.rows; i++) {
    for (let k = 0; k < sa.cols; k++) {
      const aik = A[i][k];
      if (aik === 0) continue;
      for (let j = 0; j < sb.cols; j++) {
        C[i][j] += aik * B[k][j];
      }
    }
  }
  return C;
}

export function matVecMul(A: Mat, x: VecN): VecN {
  const { rows, cols } = matShape(A);
  if (cols !== x.length) {
    throw new Error(`matVecMul dimension mismatch: ${rows}x${cols} * ${x.length}`);
  }
  return A.map((row) => {
    let sum = 0;
    for (let j = 0; j < cols; j++) {
      sum += row[j] * x[j];
    }
    return sum;
  });
}

export function matFrobNorm(A: Mat): number {
  let sum = 0;
  for (let i = 0; i < A.length; i++) {
    const row = A[i];
    for (let j = 0; j < row.length; j++) {
      sum += row[j] * row[j];
    }
  }
  return Math.sqrt(sum);
}

export function matMaxAbsDiff(A: Mat, B: Mat): number {
  const sa = matShape(A);
  const sb = matShape(B);
  if (sa.rows !== sb.rows || sa.cols !== sb.cols) {
    throw new Error(`matMaxAbsDiff dimension mismatch: ${sa.rows}x${sa.cols} vs ${sb.rows}x${sb.cols}`);
  }
  let maxDiff = 0;
  for (let i = 0; i < sa.rows; i++) {
    for (let j = 0; j < sa.cols; j++) {
      const d = Math.abs(A[i][j] - B[i][j]);
      if (d > maxDiff) maxDiff = d;
    }
  }
  return maxDiff;
}

export function rowSwap(A: Mat, i: number, j: number): Mat {
  const M = matClone(A);
  const tmp = M[i];
  M[i] = M[j];
  M[j] = tmp;
  return M;
}

export function rowScale(A: Mat, i: number, factor: number): Mat {
  const M = matClone(A);
  M[i] = M[i].map((v) => v * factor);
  return M;
}

export function rowAdd(A: Mat, target: number, source: number, factor: number): Mat {
  const M = matClone(A);
  for (let j = 0; j < M[target].length; j++) {
    M[target][j] += factor * M[source][j];
  }
  return M;
}

// ============================================================
// RREF, Determinant, Inverse, Linear Systems & Subspaces
// ============================================================

export function rrefWithSteps(A: Mat, b?: VecN, tol = EPS): RrefResult {
  const { rows: m, cols: n } = matShape(A);
  const hasB = b !== undefined;
  if (hasB && b.length !== m) {
    throw new Error(`rrefWithSteps: b length (${b.length}) != rows (${m})`);
  }

  const augCol = hasB ? n : undefined;
  const M: Mat = Array.from({ length: m }, (_, i) =>
    hasB ? [...A[i], b[i]] : [...A[i]]
  );
  const totalCols = hasB ? n + 1 : n;

  const steps: RrefStep[] = [
    {
      kind: 'init',
      description: '初始矩阵',
      latex: matToLatexInline(M, augCol),
      matrix: matClone(M),
    },
  ];

  const pivots: Array<{ row: number; col: number }> = [];
  const pivotCols: number[] = [];
  const freeCols: number[] = [];
  let pivotRow = 0;
  let swaps = 0;
  let detAccum = 1;

  for (let col = 0; col < n; col++) {
    if (pivotRow >= m) {
      freeCols.push(col);
      continue;
    }

    let bestRow = pivotRow;
    let bestAbs = Math.abs(M[pivotRow][col]);
    for (let r = pivotRow + 1; r < m; r++) {
      const a = Math.abs(M[r][col]);
      if (a > bestAbs) {
        bestAbs = a;
        bestRow = r;
      }
    }

    if (bestAbs < tol) {
      for (let r = pivotRow; r < m; r++) {
        if (Math.abs(M[r][col]) < tol) M[r][col] = 0;
      }
      freeCols.push(col);
      continue;
    }

    if (bestRow !== pivotRow) {
      const tmp = M[pivotRow];
      M[pivotRow] = M[bestRow];
      M[bestRow] = tmp;
      swaps++;
      steps.push({
        kind: 'swap',
        description: `交换第 ${pivotRow + 1} 行与第 ${bestRow + 1} 行`,
        latex: `R_{${pivotRow + 1}} \\leftrightarrow R_{${bestRow + 1}} \\Rightarrow ${matToLatexInline(M, augCol)}`,
        matrix: matClone(M),
        pivotRow,
        pivotCol: col,
        targetRow: pivotRow,
        sourceRow: bestRow,
      });
    }

    const pivVal = M[pivotRow][col];
    detAccum *= pivVal;

    if (Math.abs(pivVal - 1) >= tol) {
      const invPiv = 1 / pivVal;
      for (let j = 0; j < totalCols; j++) {
        M[pivotRow][j] *= invPiv;
      }
      M[pivotRow][col] = 1;
      steps.push({
        kind: 'scale',
        description: `第 ${pivotRow + 1} 行除以主元 ${fmtLatexNum(pivVal)}`,
        latex: `R_{${pivotRow + 1}} \\leftarrow \\frac{1}{${fmtLatexNum(pivVal)}} R_{${pivotRow + 1}} \\Rightarrow ${matToLatexInline(M, augCol)}`,
        matrix: matClone(M),
        pivotRow,
        pivotCol: col,
        targetRow: pivotRow,
        factor: invPiv,
      });
    } else {
      M[pivotRow][col] = 1;
    }

    for (let r = 0; r < m; r++) {
      if (r === pivotRow) continue;
      if (Math.abs(M[r][col]) >= tol) {
        const factor = -M[r][col];
        for (let j = 0; j < totalCols; j++) {
          M[r][j] += factor * M[pivotRow][j];
        }
        M[r][col] = 0;
        const signStr = factor >= 0 ? `+ ${fmtLatexNum(factor)}` : `- ${fmtLatexNum(-factor)}`;
        steps.push({
          kind: 'eliminate',
          description: `用第 ${pivotRow + 1} 行消去第 ${r + 1} 行第 ${col + 1} 列`,
          latex: `R_{${r + 1}} \\leftarrow R_{${r + 1}} ${signStr} R_{${pivotRow + 1}} \\Rightarrow ${matToLatexInline(M, augCol)}`,
          matrix: matClone(M),
          pivotRow,
          pivotCol: col,
          targetRow: r,
          sourceRow: pivotRow,
          factor,
        });
      } else {
        M[r][col] = 0;
      }
    }

    pivots.push({ row: pivotRow, col });
    pivotCols.push(col);
    pivotRow++;
  }

  for (let i = 0; i < m; i++) {
    for (let j = 0; j < totalCols; j++) {
      if (Math.abs(M[i][j]) < tol * 0.01 || Object.is(M[i][j], -0)) {
        M[i][j] = 0;
      }
    }
  }

  const rrefA = M.map((row) => row.slice(0, n));
  const rrefB = hasB ? M.map((row) => row[n]) : null;

  let consistent = true;
  if (hasB && rrefB) {
    for (let r = 0; r < m; r++) {
      let rowZero = true;
      for (let c = 0; c < n; c++) {
        if (Math.abs(rrefA[r][c]) >= tol) {
          rowZero = false;
          break;
        }
      }
      if (rowZero && Math.abs(rrefB[r]) >= tol) {
        consistent = false;
        break;
      }
    }
  }

  const rankVal = pivots.length;
  const rawDetFactor =
    m === n && m > 0 && rankVal === n ? (swaps % 2 === 0 ? 1 : -1) * detAccum : 0;
  const detFactor = rawDetFactor === 0 ? 0 : rawDetFactor;

  return {
    rref: M,
    rrefA,
    rrefB,
    steps,
    pivots,
    pivotCols,
    freeCols,
    rank: rankVal,
    detFactor,
    consistent,
  };
}

export function determinant(A: Mat, tol = EPS): number {
  const { rows: m, cols: n } = matShape(A);
  if (m !== n) {
    throw new Error(`determinant requires square matrix, got ${m}x${n}`);
  }
  if (n === 0) return 1;
  if (n === 1) return A[0][0] === 0 ? 0 : A[0][0];
  if (n === 2) {
    const res = A[0][0] * A[1][1] - A[0][1] * A[1][0];
    return res === 0 ? 0 : res;
  }
  if (n === 3) {
    const res =
      A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) -
      A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) +
      A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
    return res === 0 ? 0 : res;
  }

  const M = matClone(A);
  let det = 1;
  for (let k = 0; k < n; k++) {
    let bestRow = k;
    let bestAbs = Math.abs(M[k][k]);
    for (let r = k + 1; r < n; r++) {
      const a = Math.abs(M[r][k]);
      if (a > bestAbs) {
        bestAbs = a;
        bestRow = r;
      }
    }
    if (bestAbs < tol) return 0;
    if (bestRow !== k) {
      const tmp = M[k];
      M[k] = M[bestRow];
      M[bestRow] = tmp;
      det = -det;
    }
    const piv = M[k][k];
    det *= piv;
    for (let r = k + 1; r < n; r++) {
      const factor = M[r][k] / piv;
      if (factor === 0) continue;
      for (let c = k + 1; c < n; c++) {
        M[r][c] -= factor * M[k][c];
      }
    }
  }
  return det === 0 ? 0 : det;
}

export function inverse(A: Mat, tol = EPS): Mat | null {
  const { rows: m, cols: n } = matShape(A);
  if (m !== n) return null;
  if (n === 0) return [];

  const aug: Mat = A.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let bestRow = col;
    let bestAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const a = Math.abs(aug[r][col]);
      if (a > bestAbs) {
        bestAbs = a;
        bestRow = r;
      }
    }
    if (bestAbs < tol) return null;

    if (bestRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[bestRow];
      aug[bestRow] = tmp;
    }

    const piv = aug[col][col];
    for (let j = 0; j < 2 * n; j++) {
      aug[col][j] /= piv;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (Math.abs(factor) < tol * 0.01) continue;
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) =>
    row.slice(n).map((v) => (Math.abs(v) < 1e-13 ? 0 : v))
  );
}

export function rank(A: Mat, tol = EPS): number {
  return rrefWithSteps(A, undefined, tol).rank;
}

function extractNullSpace(rrefRes: RrefResult, numCols: number): VecN[] {
  return rrefRes.freeCols.map((freeCol) => {
    const v = new Array<number>(numCols).fill(0);
    v[freeCol] = 1;
    for (const { row, col } of rrefRes.pivots) {
      const val = -rrefRes.rrefA[row][freeCol];
      v[col] = Math.abs(val) < 1e-13 ? 0 : val;
    }
    return v;
  });
}

export function solveLinearSystem(
  A: Mat,
  b: VecN,
  tol = EPS
): LinearSystemSolution {
  const { cols: n } = matShape(A);
  const rref = rrefWithSteps(A, b, tol);
  if (!rref.consistent) {
    return {
      consistent: false,
      solutionType: 'inconsistent',
      particular: null,
      nullSpaceBasis: [],
      rref,
    };
  }

  const particular = new Array<number>(n).fill(0);
  if (rref.rrefB) {
    for (const { row, col } of rref.pivots) {
      particular[col] = rref.rrefB[row];
    }
  }

  const nullSpaceBasis = extractNullSpace(rref, n);
  return {
    consistent: true,
    solutionType: nullSpaceBasis.length === 0 ? 'unique' : 'infinite',
    particular,
    nullSpaceBasis,
    rref,
  };
}

export function fourSubspaces(A: Mat, tol = EPS): FourSubspacesResult {
  const { rows: m, cols: n } = matShape(A);
  const r = rrefWithSteps(A, undefined, tol);
  const colSpace = r.pivotCols.map((col) => A.map((row) => row[col]));
  const rowSpace = r.rrefA.slice(0, r.rank).map((row) => [...row]);
  const nullSpace = extractNullSpace(r, n);
  const rT = rrefWithSteps(matTranspose(A), undefined, tol);
  const leftNullSpace = extractNullSpace(rT, m);

  return {
    rank: r.rank,
    colSpace,
    nullSpace,
    rowSpace,
    leftNullSpace,
  };
}

// ============================================================
// Orthogonality & Least Squares
// ============================================================

export function gramSchmidtWithSteps(
  vectors: VecN[],
  tol = EPS
): GramSchmidtResult {
  const k = vectors.length;
  if (k === 0) {
    return { orthonormal: [], qMatrix: [], rMatrix: [], steps: [] };
  }
  const m = vectors[0].length;
  const orthonormal: VecN[] = [];
  const steps: GramSchmidtStep[] = [];
  const rCols: number[][] = [];

  for (let i = 0; i < k; i++) {
    const v = [...vectors[i]];
    if (v.length !== m) {
      throw new Error('gramSchmidtWithSteps: all vectors must share the same dimension');
    }
    let u = [...v];
    const projections: VecN[] = [];
    const colCoeffs: number[] = [];

    for (let j = 0; j < orthonormal.length; j++) {
      const qj = orthonormal[j];
      const coeff = dot(u, qj);
      const proj = vecScale(qj, coeff);
      u = vecSub(u, proj);
      projections.push(proj);
      colCoeffs.push(coeff);
    }

    const uNorm = norm(u);
    if (uNorm < tol) {
      const zeroVec = new Array<number>(m).fill(0);
      rCols.push(colCoeffs);
      steps.push({
        index: i,
        inputVector: v,
        projections,
        orthogonal: zeroVec,
        orthonormal: [...zeroVec],
        dependent: true,
        latex: `u_{${i + 1}} = 0 \\quad (\\text{与前面向量线性相关})`,
      });
    } else {
      const q = vecScale(u, 1 / uNorm);
      orthonormal.push(q);
      colCoeffs.push(uNorm);
      rCols.push(colCoeffs);
      const projTerms = projections
        .map(
          (_, j) =>
            `${fmtLatexNum(colCoeffs[j])} q_{${j + 1}}`
        )
        .join(' - ');
      const formula =
        projections.length > 0
          ? `u_{${i + 1}} = v_{${i + 1}} - (${projTerms}) = ${vecToLatexInline(u)},\\; q_{${orthonormal.length}} = ${vecToLatexInline(q)}`
          : `u_{${i + 1}} = v_{${i + 1}} = ${vecToLatexInline(u)},\\; q_{${orthonormal.length}} = ${vecToLatexInline(q)}`;
      steps.push({
        index: i,
        inputVector: v,
        projections,
        orthogonal: u,
        orthonormal: q,
        dependent: false,
        latex: formula,
      });
    }
  }

  const r = orthonormal.length;
  const qMatrix: Mat = Array.from({ length: m }, (_, row) =>
    Array.from({ length: r }, (_, col) => orthonormal[col][row])
  );
  const rMatrix: Mat = Array.from({ length: r }, (_, row) =>
    Array.from({ length: k }, (_, col) => rCols[col][row] ?? 0)
  );

  return {
    orthonormal,
    qMatrix,
    rMatrix,
    steps,
  };
}

export function leastSquares(
  A: Mat,
  b: VecN,
  tol = EPS
): LeastSquaresResult {
  const { rows: m, cols: n } = matShape(A);
  if (b.length !== m) {
    throw new Error(`leastSquares: b length (${b.length}) != rows (${m})`);
  }

  const At = matTranspose(A);
  const normalMatrix = matMul(At, A);
  const Atb = matVecMul(At, b);

  if (n === 0 || m === 0) {
    const residual = [...b];
    const residualNorm = norm(residual);
    return {
      xHat: new Array<number>(n).fill(0),
      projection: new Array<number>(m).fill(0),
      residual,
      residualNorm,
      rSquared: residualNorm < tol ? 1 : 0,
      normalMatrix,
      isFullColRank: false,
    };
  }

  const sRes = svd(A, tol);
  const isFullColRank = sRes.rank === n;
  const invAtA = isFullColRank ? inverse(normalMatrix, tol) : null;

  let xHat: VecN;
  if (isFullColRank && invAtA) {
    xHat = matVecMul(invAtA, Atb);
  } else {
    xHat = new Array<number>(n).fill(0);
    const Ut = matTranspose(sRes.U);
    for (let i = 0; i < sRes.S.length; i++) {
      if (sRes.S[i] > tol) {
        const coeff = dot(Ut[i], b) / sRes.S[i];
        for (let j = 0; j < n; j++) {
          xHat[j] += coeff * sRes.V[j][i];
        }
      }
    }
  }

  const projection = matVecMul(A, xHat);
  const residual = vecSub(b, projection);
  const residualNorm = norm(residual);

  const meanB = b.reduce((acc, v) => acc + v, 0) / m;
  let ssTot = 0;
  for (let i = 0; i < m; i++) {
    const d = b[i] - meanB;
    ssTot += d * d;
  }
  const ssRes = normSq(residual);
  const rSquared =
    ssTot < tol ? (residualNorm < tol ? 1 : 0) : 1 - ssRes / ssTot;

  return {
    xHat,
    projection,
    residual,
    residualNorm,
    rSquared,
    normalMatrix,
    isFullColRank,
  };
}

// ============================================================
// Eigenvalues, Eigenvectors & Diagonalization
// ============================================================

function eigenvector2x2(A: Mat, lambda: number, tol: number): Vec2 {
  const m00 = A[0][0] - lambda;
  const m01 = A[0][1];
  const m10 = A[1][0];
  const m11 = A[1][1] - lambda;

  const n0Sq = m00 * m00 + m01 * m01;
  const n1Sq = m10 * m10 + m11 * m11;
  const cand: Vec2 = n0Sq >= n1Sq ? [-m01, m00] : [-m11, m10];
  const cNorm = norm(cand);
  if (cNorm < tol) {
    return [1, 0];
  }
  return [cand[0] / cNorm, cand[1] / cNorm];
}

function canonicalizeEigenvector2D(v: Vec2): Vec2 {
  const [x, y] = v;
  if (x < -1e-9 || (Math.abs(x) <= 1e-9 && y < -1e-9)) {
    return [-x === 0 ? 0 : -x, -y === 0 ? 0 : -y];
  }
  return [x === 0 ? 0 : x, y === 0 ? 0 : y];
}

export function eigen2x2(A: Mat, tol = EPS): Eigen2x2Result {
  const { rows, cols } = matShape(A);
  if (rows !== 2 || cols !== 2) {
    throw new Error(`eigen2x2 requires 2x2 matrix, got ${rows}x${cols}`);
  }
  const a = A[0][0];
  const b = A[0][1];
  const c = A[1][0];
  const d = A[1][1];

  const trace = a + d;
  const det = a * d - b * c;
  const diff = a - d;
  const rawDisc = diff * diff + 4 * b * c;
  const discriminant = Math.abs(rawDisc) < tol ? 0 : rawDisc;

  if (discriminant < 0) {
    const re = trace / 2;
    const im = Math.sqrt(-discriminant) / 2;
    const eigenvalues: [ComplexNum, ComplexNum] = [
      { re, im },
      { re, im: -im },
    ];
    return {
      trace,
      det,
      discriminant,
      isComplex: true,
      eigenvalues,
      realPairs: [],
      defective: false,
    };
  }

  const sq = Math.sqrt(discriminant);
  const l1 = (trace + sq) / 2;
  const l2 = (trace - sq) / 2;
  const eigenvalues: [ComplexNum, ComplexNum] = [
    { re: l1, im: 0 },
    { re: l2, im: 0 },
  ];

  if (Math.abs(l1 - l2) < tol) {
    const isScalar =
      Math.abs(a - d) < tol && Math.abs(b) < tol && Math.abs(c) < tol;
    if (isScalar) {
      return {
        trace,
        det,
        discriminant,
        isComplex: false,
        eigenvalues,
        realPairs: [
          { eigenvalue: l1, eigenvector: [1, 0] },
          { eigenvalue: l2, eigenvector: [0, 1] },
        ],
        defective: false,
      };
    }
    const v1 = canonicalizeEigenvector2D(eigenvector2x2(A, l1, tol));
    return {
      trace,
      det,
      discriminant,
      isComplex: false,
      eigenvalues,
      realPairs: [{ eigenvalue: l1, eigenvector: v1 }],
      defective: true,
    };
  }

  const v1 = canonicalizeEigenvector2D(eigenvector2x2(A, l1, tol));
  const v2 = canonicalizeEigenvector2D(eigenvector2x2(A, l2, tol));
  return {
    trace,
    det,
    discriminant,
    isComplex: false,
    eigenvalues,
    realPairs: [
      { eigenvalue: l1, eigenvector: v1 },
      { eigenvalue: l2, eigenvector: v2 },
    ],
    defective: false,
  };
}

export function symmetrize(A: Mat): Mat {
  const { rows, cols } = matShape(A);
  if (rows !== cols) {
    throw new Error(`symmetrize requires square matrix, got ${rows}x${cols}`);
  }
  return Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => 0.5 * (A[i][j] + A[j][i]))
  );
}

export function eigenSymmetric(
  A: Mat,
  maxIter?: number,
  tol = EPS
): SymmetricEigenResult {
  const S = symmetrize(A);
  const n = S.length;
  if (n === 0) {
    return { eigenvalues: [], eigenvectors: [], Q: [], D: [], iterations: 0 };
  }
  if (n === 1) {
    return {
      eigenvalues: [S[0][0]],
      eigenvectors: [[1]],
      Q: [[1]],
      D: [[S[0][0]]],
      iterations: 0,
    };
  }

  const budget = maxIter ?? Math.max(200, 50 * n * n);
  const Q = matIdentity(n);
  const relTol = tol * Math.max(1, matFrobNorm(S));
  let iterations = 0;

  for (let iter = 0; iter < budget; iter++) {
    let p = 0;
    let q = 1;
    let maxOff = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const val = Math.abs(S[i][j]);
        if (val > maxOff) {
          maxOff = val;
          p = i;
          q = j;
        }
      }
    }

    if (maxOff <= relTol) {
      break;
    }

    iterations++;
    const spq = S[p][q];
    const diff = S[q][q] - S[p][p];
    const tau = diff / (2 * spq);
    const t =
      tau >= 0
        ? 1 / (tau + Math.sqrt(1 + tau * tau))
        : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    const spp = S[p][p];
    const sqq = S[q][q];
    S[p][p] = spp - t * spq;
    S[q][q] = sqq + t * spq;
    S[p][q] = 0;
    S[q][p] = 0;

    for (let r = 0; r < n; r++) {
      if (r === p || r === q) continue;
      const srp = S[r][p];
      const srq = S[r][q];
      const nrp = c * srp - s * srq;
      const nrq = s * srp + c * srq;
      S[r][p] = nrp;
      S[p][r] = nrp;
      S[r][q] = nrq;
      S[q][r] = nrq;
    }

    for (let r = 0; r < n; r++) {
      const qrp = Q[r][p];
      const qrq = Q[r][q];
      Q[r][p] = c * qrp - s * qrq;
      Q[r][q] = s * qrp + c * qrq;
    }
  }

  const pairs = Array.from({ length: n }, (_, i) => ({
    val: S[i][i],
    vec: normalize(Q.map((row) => row[i]), 1e-15),
  }));
  pairs.sort((a, b) => b.val - a.val);

  const eigenvalues = pairs.map((p) => (Math.abs(p.val) < 1e-15 ? 0 : p.val));
  const eigenvectors = pairs.map((p) => p.vec);
  const QSorted: Mat = Array.from({ length: n }, (_, row) =>
    Array.from({ length: n }, (_, col) => eigenvectors[col][row])
  );
  const D = matZeros(n, n);
  for (let i = 0; i < n; i++) {
    D[i][i] = eigenvalues[i];
  }

  return {
    eigenvalues,
    eigenvectors,
    Q: QSorted,
    D,
    iterations,
  };
}

export function eigenSymmetric3x3(
  A: Mat,
  maxIter?: number,
  tol = EPS
): SymmetricEigenResult {
  const { rows, cols } = matShape(A);
  if (rows !== 3 || cols !== 3) {
    throw new Error(`eigenSymmetric3x3 requires 3x3 matrix, got ${rows}x${cols}`);
  }
  return eigenSymmetric(A, maxIter, tol);
}

export function verifyDiagonalization(
  A: Mat,
  P: Mat,
  D: Mat,
  tol = EPS
): { valid: boolean; maxError: number; reconstructed: Mat } {
  const { rows, cols } = matShape(A);
  const pInv = inverse(P, tol);
  if (!pInv) {
    return {
      valid: false,
      maxError: Infinity,
      reconstructed: matZeros(rows, cols),
    };
  }
  const reconstructed = matMul(matMul(P, D), pInv);
  const maxError = matMaxAbsDiff(A, reconstructed);
  const scaleTol = Math.max(tol, tol * matFrobNorm(A));
  return {
    valid: maxError <= scaleTol,
    maxError,
    reconstructed,
  };
}

// ============================================================
// Quadratic Forms & Inertia
// ============================================================

export function leadingPrincipalMinors(A: Mat, tol = EPS): number[] {
  const S = symmetrize(A);
  const n = S.length;
  const minors: number[] = [];
  for (let k = 1; k <= n; k++) {
    const sub = S.slice(0, k).map((row) => row.slice(0, k));
    minors.push(determinant(sub, tol));
  }
  return minors;
}

export function inertiaIndices(A: Mat, tol = EPS): InertiaIndices {
  const S = symmetrize(A);
  const eig = eigenSymmetric(S, undefined, tol);
  let positive = 0;
  let negative = 0;
  let zero = 0;
  for (const ev of eig.eigenvalues) {
    if (ev > tol) positive++;
    else if (ev < -tol) negative++;
    else zero++;
  }
  return {
    positive,
    negative,
    zero,
    eigenvalues: eig.eigenvalues,
  };
}

export function classifyQuadraticForm(
  A: Mat,
  tol = EPS
): QuadraticDefiniteness {
  const { positive, negative, zero } = inertiaIndices(A, tol);
  if (positive > 0 && negative > 0) {
    return 'indefinite';
  }
  if (positive > 0 && negative === 0 && zero === 0) {
    return 'positive-definite';
  }
  if (negative > 0 && positive === 0 && zero === 0) {
    return 'negative-definite';
  }
  if (positive >= 0 && negative === 0 && zero > 0) {
    return 'positive-semidefinite';
  }
  return 'negative-semidefinite';
}

export function evalQuadraticForm(A: Mat, x: VecN): number {
  return dot(x, matVecMul(A, x));
}

// ============================================================
// SVD, Low-Rank Approximation & PCA
// ============================================================

function completeOrthonormalBasis(
  seedCols: VecN[],
  dim: number,
  tol: number
): VecN[] {
  const basis: VecN[] = [];
  for (const col of seedCols) {
    let v = [...col];
    for (const q of basis) {
      v = vecSub(v, vecScale(q, dot(v, q)));
    }
    const vn = norm(v);
    if (vn > tol) {
      basis.push(vecScale(v, 1 / vn));
    }
  }

  for (let eIdx = 0; eIdx < dim && basis.length < dim; eIdx++) {
    let v = new Array<number>(dim).fill(0);
    v[eIdx] = 1;
    for (const q of basis) {
      v = vecSub(v, vecScale(q, dot(v, q)));
    }
    const vn = norm(v);
    if (vn > 1e-12) {
      basis.push(vecScale(v, 1 / vn));
    }
  }

  return basis.slice(0, dim);
}

export function svd(A: Mat, tol = EPS): SvdResult {
  const { rows: m, cols: n } = matShape(A);
  if (m === 0 || n === 0) {
    return {
      U: matZeros(m, m),
      S: [],
      Sigma: matZeros(m, n),
      V: matZeros(n, n),
      Vt: matZeros(n, n),
      rank: 0,
      conditionNumber: Infinity,
    };
  }

  const k = Math.min(m, n);
  const jacobiTol = Math.min(tol * tol, 1e-13);
  const At = matTranspose(A);
  let uCols: VecN[];
  let vCols: VecN[];
  let singularValues: number[];

  const SIGMA_CUTOFF = 1e-13;
  if (m >= n) {
    const G = matMul(At, A);
    const eig = eigenSymmetric(G, undefined, jacobiTol);
    const rawV = completeOrthonormalBasis(eig.eigenvectors, n, 1e-12);
    const paired = rawV.map((v) => {
      const av = matVecMul(A, v);
      return { v, av, s: norm(av) };
    });
    paired.sort((a, b) => b.s - a.s);

    vCols = paired.map((p) => p.v);
    singularValues = paired
      .slice(0, k)
      .map((p) => (p.s < SIGMA_CUTOFF ? 0 : p.s));

    const seedU: VecN[] = [];
    for (let i = 0; i < k; i++) {
      if (singularValues[i] > SIGMA_CUTOFF) {
        seedU.push(vecScale(paired[i].av, 1 / singularValues[i]));
      }
    }
    uCols = completeOrthonormalBasis(seedU, m, 1e-12);
  } else {
    const G = matMul(A, At);
    const eig = eigenSymmetric(G, undefined, jacobiTol);
    const rawU = completeOrthonormalBasis(eig.eigenvectors, m, 1e-12);
    const paired = rawU.map((u) => {
      const atu = matVecMul(At, u);
      return { u, atu, s: norm(atu) };
    });
    paired.sort((a, b) => b.s - a.s);

    uCols = paired.map((p) => p.u);
    singularValues = paired
      .slice(0, k)
      .map((p) => (p.s < SIGMA_CUTOFF ? 0 : p.s));

    const seedV: VecN[] = [];
    for (let i = 0; i < k; i++) {
      if (singularValues[i] > SIGMA_CUTOFF) {
        seedV.push(vecScale(paired[i].atu, 1 / singularValues[i]));
      }
    }
    vCols = completeOrthonormalBasis(seedV, n, 1e-12);
  }

  const U: Mat = Array.from({ length: m }, (_, r) =>
    Array.from({ length: m }, (_, c) => uCols[c][r])
  );
  const V: Mat = Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => vCols[c][r])
  );
  const Vt = matTranspose(V);
  const Sigma = matZeros(m, n);
  for (let i = 0; i < k; i++) {
    Sigma[i][i] = singularValues[i];
  }

  const rankVal = singularValues.filter((s) => s > tol).length;
  const conditionNumber =
    rankVal < k || singularValues[k - 1] <= tol
      ? Infinity
      : singularValues[0] / singularValues[k - 1];

  return {
    U,
    S: singularValues,
    Sigma,
    V,
    Vt,
    rank: rankVal,
    conditionNumber,
  };
}

export function svd2x2(A: Mat, tol = EPS): SvdResult {
  const { rows, cols } = matShape(A);
  if (rows !== 2 || cols !== 2) {
    throw new Error(`svd2x2 requires 2x2 matrix, got ${rows}x${cols}`);
  }
  return svd(A, tol);
}

export function lowRankApprox(A: Mat, k: number): LowRankApproxResult {
  const { rows: m, cols: n } = matShape(A);
  const svdRes = svd(A);
  const kClamped = Math.max(0, Math.min(Math.floor(k), svdRes.S.length));

  const approx = matZeros(m, n);
  for (let r = 0; r < kClamped; r++) {
    const sr = svdRes.S[r];
    if (sr === 0) continue;
    for (let i = 0; i < m; i++) {
      const uir = sr * svdRes.U[i][r];
      for (let j = 0; j < n; j++) {
        approx[i][j] += uir * svdRes.Vt[r][j];
      }
    }
  }

  const compressionRatio = (m * n) / Math.max(1, kClamped * (m + n + 1));
  const frobA = matFrobNorm(A);
  if (frobA < EPS) {
    return {
      approx,
      relativeFrobError: 0,
      energyRetained: 1,
      compressionRatio,
    };
  }

  const diffNorm = matFrobNorm(matSub(A, approx));
  const relativeFrobError = diffNorm / frobA;
  const totalEnergy = svdRes.S.reduce((acc, s) => acc + s * s, 0);
  const retainedEnergy = svdRes.S
    .slice(0, kClamped)
    .reduce((acc, s) => acc + s * s, 0);
  const energyRetained =
    totalEnergy > 0 ? Math.min(1, retainedEnergy / totalEnergy) : 1;

  return {
    approx,
    relativeFrobError,
    energyRetained,
    compressionRatio,
  };
}

export function pca2D(points: Vec2[]): Pca2DResult {
  const n = points.length;
  if (n === 0) {
    return {
      mean: [0, 0],
      centered: [],
      eigenvalues: [0, 0],
      components: [
        [1, 0],
        [0, 1],
      ],
      projected1D: [],
      reconstructed1D: [],
      explainedVarianceRatio: [1, 0],
    };
  }

  let sx = 0;
  let sy = 0;
  for (const [x, y] of points) {
    sx += x;
    sy += y;
  }
  const mean: Vec2 = [sx / n, sy / n];
  const centered: Vec2[] = points.map(([x, y]) => [x - mean[0], y - mean[1]]);

  if (n <= 1) {
    return {
      mean,
      centered,
      eigenvalues: [0, 0],
      components: [
        [1, 0],
        [0, 1],
      ],
      projected1D: [0],
      reconstructed1D: [[mean[0], mean[1]]],
      explainedVarianceRatio: [1, 0],
    };
  }

  let cxx = 0;
  let cxy = 0;
  let cyy = 0;
  for (const [cx, cy] of centered) {
    cxx += cx * cx;
    cxy += cx * cy;
    cyy += cy * cy;
  }
  const invDenom = 1 / (n - 1);
  const cov: Mat = [
    [cxx * invDenom, cxy * invDenom],
    [cxy * invDenom, cyy * invDenom],
  ];

  const eig = eigenSymmetric(cov);
  const l0 = Math.max(0, eig.eigenvalues[0]);
  const l1 = Math.max(0, eig.eigenvalues[1]);
  const totalVar = l0 + l1;

  if (totalVar < EPS) {
    return {
      mean,
      centered,
      eigenvalues: [0, 0],
      components: [
        [1, 0],
        [0, 1],
      ],
      projected1D: centered.map(() => 0),
      reconstructed1D: points.map(() => [mean[0], mean[1]]),
      explainedVarianceRatio: [1, 0],
    };
  }

  const pc1: Vec2 = [eig.eigenvectors[0][0], eig.eigenvectors[0][1]];
  const pc2: Vec2 = [eig.eigenvectors[1][0], eig.eigenvectors[1][1]];
  const projected1D = centered.map(([cx, cy]) => cx * pc1[0] + cy * pc1[1]);
  const reconstructed1D: Vec2[] = projected1D.map((t) => [
    mean[0] + t * pc1[0],
    mean[1] + t * pc1[1],
  ]);

  return {
    mean,
    centered,
    eigenvalues: [l0, l1],
    components: [pc1, pc2],
    projected1D,
    reconstructed1D,
    explainedVarianceRatio: [l0 / totalVar, l1 / totalVar],
  };
}
