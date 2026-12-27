import { describe, expect, it } from 'vitest';
import {
  EPS,
  angleBetween,
  classifyQuadraticForm,
  cross3,
  determinant,
  dot,
  eigen2x2,
  eigenSymmetric,
  eigenSymmetric3x3,
  evalQuadraticForm,
  fourSubspaces,
  gramSchmidtWithSteps,
  inertiaIndices,
  inverse,
  leadingPrincipalMinors,
  leastSquares,
  linearDependence,
  lowRankApprox,
  matAdd,
  matClone,
  matFrobNorm,
  matIdentity,
  matMaxAbsDiff,
  matMul,
  matScale,
  matShape,
  matSub,
  matTranspose,
  matVecMul,
  matZeros,
  maximalIndependentSubset,
  norm,
  normSq,
  normalize,
  pca2D,
  project,
  rank,
  rowAdd,
  rowScale,
  rowSwap,
  rrefWithSteps,
  solveLinearSystem,
  svd,
  svd2x2,
  symmetrize,
  vecAdd,
  vecScale,
  vecSub,
  verifyDiagonalization,
} from '../src/core/linalg';
import type { Mat, Vec2, Vec3, VecN } from '../src/core/types';

function expectMatrixClose(actual: Mat, expected: Mat, tol = 1e-7): void {
  expect(matShape(actual)).toEqual(matShape(expected));
  expect(matMaxAbsDiff(actual, expected)).toBeLessThanOrEqual(tol);
}

function expectVecClose(actual: VecN, expected: VecN, tol = 1e-7): void {
  expect(actual.length).toBe(expected.length);
  for (let i = 0; i < actual.length; i++) {
    expect(actual[i]).toBeCloseTo(expected[i], -Math.log10(tol));
  }
}

function deterministicMatrix(rows: number, cols: number, seed = 17): Mat {
  let s = seed >>> 0;
  const next = () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return ((s / 0xffffffff) - 0.5) * 4;
  };
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => Number(next().toFixed(4)))
  );
}

describe('1. Vector Operations & Linear Dependence', () => {
  it('supports 2D/3D add, sub, scale, dot, norm, and rejects mismatched dimensions', () => {
    expect(vecAdd([1, -2], [3, 5])).toEqual([4, 3]);
    expect(vecSub([4, 3, 2], [1, 5, -1])).toEqual([3, -2, 3]);
    expect(vecScale([2, -3, 0.5], -2)).toEqual([-4, 6, -1]);
    expect(dot([1, 2, 3], [4, -5, 6])).toBe(12);
    expect(normSq([3, 4])).toBe(25);
    expect(norm([3, 4])).toBe(5);

    expect(() => vecAdd([1, 2], [1, 2, 3])).toThrow();
    expect(() => vecSub([1, 2], [1])).toThrow();
    expect(() => dot([1, 2], [1, 2, 3])).toThrow();
  });

  it('cross3 satisfies orthogonality, anti-commutativity, and parallel zeroing', () => {
    const a: Vec3 = [2, -3, 4];
    const b: Vec3 = [-1, 5, 2];
    const axb = cross3(a, b);
    const bxa = cross3(b, a);

    expect(cross3([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
    expect(dot(a, axb)).toBeCloseTo(0, 10);
    expect(dot(b, axb)).toBeCloseTo(0, 10);
    expectVecClose(axb, vecScale(bxa, -1), 1e-12);
    expect(cross3([2, 4, -6], [-1, -2, 3])).toEqual([0, 0, 0]);
  });

  it('normalize and project handle normal vectors and zero-vector guards without NaN', () => {
    const n = normalize([3, 4]);
    expectVecClose(n, [0.6, 0.8], 1e-12);
    expect(norm(n)).toBeCloseTo(1, 12);

    const zNorm = normalize([0, 0, 0]);
    expect(zNorm).toEqual([0, 0, 0]);
    expect(normalize([1e-12, -1e-12])).toEqual([0, 0]);

    const u: Vec3 = [3, 4, 5];
    const v: Vec3 = [1, 1, 0];
    const p = project(u, v);
    expectVecClose(p, [3.5, 3.5, 0], 1e-12);
    expect(dot(vecSub(u, p), v)).toBeCloseTo(0, 12);

    expect(project([1, 2, 3], [0, 0, 0])).toEqual([0, 0, 0]);
  });

  it('angleBetween handles orthogonal/opposite/zero vectors and cosine clamping', () => {
    expect(angleBetween([1, 0], [0, 1])).toBeCloseTo(Math.PI / 2, 12);
    expect(angleBetween([2, 0], [-5, 0])).toBeCloseTo(Math.PI, 12);
    expect(angleBetween([1e8, 1e8], [1e8, 1e8])).toBeLessThan(1e-6);
    expect(Number.isNaN(angleBetween([1e8, 1e8], [1e8, 1e8]))).toBe(false);
    expect(angleBetween([0, 0], [1, 2])).toBe(0);
    expect(angleBetween([1, 2], [0, 0])).toBe(0);
  });

  it('linearDependence and maximalIndependentSubset identify rank, pivot indices, and relations', () => {
    expect(linearDependence([])).toEqual({
      dependent: false,
      rank: 0,
      pivotIndices: [],
      coefficients: null,
    });
    expect(maximalIndependentSubset([])).toEqual({
      indices: [],
      basis: [],
      rank: 0,
    });

    const indep = linearDependence([
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 1],
    ]);
    expect(indep.dependent).toBe(false);
    expect(indep.rank).toBe(3);
    expect(indep.pivotIndices).toEqual([0, 1, 2]);
    expect(indep.coefficients).toBeNull();

    const vecs: VecN[] = [
      [1, 2, 3],
      [2, 4, 6],
      [0, 1, -1],
      [1, 3, 2],
    ];
    const dep = linearDependence(vecs);
    expect(dep.dependent).toBe(true);
    expect(dep.rank).toBe(2);
    expect(dep.pivotIndices).toEqual([0, 2]);
    expect(dep.coefficients).not.toBeNull();
    const c = dep.coefficients!;
    expect(c.some((x) => Math.abs(x) > EPS)).toBe(true);
    const combo = vecs.reduce<VecN>(
      (acc, v, idx) => vecAdd(acc, vecScale(v, c[idx])),
      [0, 0, 0]
    );
    expectVecClose(combo, [0, 0, 0], 1e-10);

    const mis = maximalIndependentSubset(vecs);
    expect(mis.rank).toBe(2);
    expect(mis.indices).toEqual([0, 2]);
    expect(mis.basis).toEqual([
      [1, 2, 3],
      [0, 1, -1],
    ]);
  });
});

describe('2. Matrix Ops, RREF, Determinant, Inverse & Four Subspaces', () => {
  it('matrix arithmetic and non-mutating elementary row operations', () => {
    const A: Mat = [
      [1, 2, 3],
      [4, 5, 6],
    ];
    const B: Mat = [
      [-1, 0, 2],
      [3, -2, 1],
    ];
    expectMatrixClose(matAdd(A, B), [
      [0, 2, 5],
      [7, 3, 7],
    ]);
    expectMatrixClose(matSub(A, B), [
      [2, 2, 1],
      [1, 7, 5],
    ]);
    expectMatrixClose(matScale(A, 2), [
      [2, 4, 6],
      [8, 10, 12],
    ]);
    expectMatrixClose(matTranspose(A), [
      [1, 4],
      [2, 5],
      [3, 6],
    ]);
    expect(matVecMul(A, [1, 0, -1])).toEqual([-2, -2]);
    expect(matFrobNorm(matIdentity(4))).toBeCloseTo(2, 12);
    expect(matZeros(2, 3)).toEqual([
      [0, 0, 0],
      [0, 0, 0],
    ]);

    const orig = matClone(A);
    const swapped = rowSwap(A, 0, 1);
    const scaled = rowScale(A, 0, 3);
    const added = rowAdd(A, 1, 0, -2);
    expect(A).toEqual(orig);
    expect(swapped).toEqual([
      [4, 5, 6],
      [1, 2, 3],
    ]);
    expect(scaled).toEqual([
      [3, 6, 9],
      [4, 5, 6],
    ]);
    expect(added).toEqual([
      [1, 2, 3],
      [2, 1, 0],
    ]);
  });

  it('rrefWithSteps records steps, pivots, freeCols, rank, and detFactor accurately', () => {
    const A: Mat = [
      [0, 2, 4],
      [1, -1, 1],
      [2, 0, 6],
    ];
    const r = rrefWithSteps(A);
    expect(r.steps[0].kind).toBe('init');
    expect(r.steps.length).toBeGreaterThan(3);
    expect(r.steps.some((s) => s.kind === 'swap')).toBe(true);
    expect(r.steps.some((s) => s.kind === 'scale')).toBe(true);
    expect(r.steps.some((s) => s.kind === 'eliminate')).toBe(true);
    expect(r.rank).toBe(2);
    expect(r.pivots).toEqual([
      { row: 0, col: 0 },
      { row: 1, col: 1 },
    ]);
    expect(r.pivotCols).toEqual([0, 1]);
    expect(r.freeCols).toEqual([2]);
    expect(r.detFactor).toBe(0);
    expectMatrixClose(r.rrefA, [
      [1, 0, 3],
      [0, 1, 2],
      [0, 0, 0],
    ]);

    const fullRank: Mat = [
      [0, 1, 2],
      [1, 2, 1],
      [2, 7, 9],
    ];
    const rf = rrefWithSteps(fullRank);
    expect(rf.rank).toBe(3);
    expect(rf.freeCols).toEqual([]);
    expect(rf.detFactor).toBeCloseTo(determinant(fullRank), 10);
  });

  it('satisfies det(AB) = det(A)det(B), det(A^T) = det(A), and A*inv(A) = I across 2x2, 3x3, 4x4', () => {
    for (const n of [2, 3, 4]) {
      const A = deterministicMatrix(n, n, 100 + n);
      const B = deterministicMatrix(n, n, 200 + n);
      const detA = determinant(A);
      const detB = determinant(B);
      expect(Math.abs(detA)).toBeGreaterThan(1e-3);
      expect(Math.abs(detB)).toBeGreaterThan(1e-3);

      expect(determinant(matMul(A, B))).toBeCloseTo(detA * detB, 8);
      expect(determinant(matTranspose(A))).toBeCloseTo(detA, 8);

      const invA = inverse(A);
      expect(invA).not.toBeNull();
      expectMatrixClose(matMul(A, invA!), matIdentity(n), 1e-8);
      expectMatrixClose(matMul(invA!, A), matIdentity(n), 1e-8);
    }

    expect(
      inverse([
        [1, 2],
        [2, 4],
      ])
    ).toBeNull();
    expect(
      inverse([
        [1, 2, 3],
        [4, 5, 6],
      ])
    ).toBeNull();
    expect(() =>
      determinant([
        [1, 2, 3],
        [4, 5, 6],
      ])
    ).toThrow();
  });

  it('solveLinearSystem handles unique, infinite, and inconsistent systems', () => {
    // Unique 3x3
    const A1: Mat = [
      [2, 1, -1],
      [-3, -1, 2],
      [-2, 1, 2],
    ];
    const b1 = [8, -11, -3];
    const s1 = solveLinearSystem(A1, b1);
    expect(s1.consistent).toBe(true);
    expect(s1.solutionType).toBe('unique');
    expect(s1.nullSpaceBasis).toEqual([]);
    expectVecClose(s1.particular!, [2, 3, -1], 1e-9);
    expectVecClose(matVecMul(A1, s1.particular!), b1, 1e-9);

    // Infinite 3x4 (rank 2 -> 2 free variables)
    const A2: Mat = [
      [1, 2, -1, 1],
      [2, 4, -2, 2],
      [0, 1, 1, -1],
    ];
    const b2 = [3, 6, 1];
    const s2 = solveLinearSystem(A2, b2);
    expect(s2.consistent).toBe(true);
    expect(s2.solutionType).toBe('infinite');
    expect(s2.nullSpaceBasis.length).toBe(2);
    for (const [t0, t1] of [
      [0, 0],
      [2.5, -1.25],
      [-3, 4],
    ]) {
      const x = vecAdd(
        s2.particular!,
        vecAdd(
          vecScale(s2.nullSpaceBasis[0], t0),
          vecScale(s2.nullSpaceBasis[1], t1)
        )
      );
      expectVecClose(matVecMul(A2, x), b2, 1e-9);
    }

    // Inconsistent
    const A3: Mat = [
      [1, 1, 1],
      [2, 2, 2],
      [1, -1, 0],
    ];
    const s3 = solveLinearSystem(A3, [1, 5, 0]);
    expect(s3.consistent).toBe(false);
    expect(s3.solutionType).toBe('inconsistent');
    expect(s3.particular).toBeNull();
    expect(s3.nullSpaceBasis).toEqual([]);
  });

  it('fourSubspaces satisfies Rank-Nullity Theorem and orthogonal complements', () => {
    const matrices: Mat[] = [
      [
        [1, 2, 0, -1],
        [2, 4, 1, 1],
        [-1, -2, 1, 4],
      ],
      [
        [1, 3],
        [2, 6],
        [-1, -3],
        [0, 0],
      ],
      matZeros(3, 4),
    ];

    for (const A of matrices) {
      const { rows: m, cols: n } = matShape(A);
      const At = matTranspose(A);
      const sub = fourSubspaces(A);

      expect(sub.colSpace.length).toBe(sub.rank);
      expect(sub.rowSpace.length).toBe(sub.rank);
      expect(sub.colSpace.length + sub.nullSpace.length).toBe(n);
      expect(sub.rowSpace.length + sub.leftNullSpace.length).toBe(m);
      expect(rank(A)).toBe(sub.rank);

      for (const ni of sub.nullSpace) {
        expectVecClose(matVecMul(A, ni), new Array(m).fill(0), 1e-9);
        for (const ri of sub.rowSpace) {
          expect(dot(ri, ni)).toBeCloseTo(0, 9);
        }
      }

      for (const li of sub.leftNullSpace) {
        expectVecClose(matVecMul(At, li), new Array(n).fill(0), 1e-9);
        for (const ci of sub.colSpace) {
          expect(dot(ci, li)).toBeCloseTo(0, 9);
        }
      }
    }
  });
});

describe('3. Gram-Schmidt & Least Squares', () => {
  it('gramSchmidtWithSteps satisfies Q^T Q = I, Q R = A, and handles dependent inputs', () => {
    const vecs: VecN[] = [
      [1, 1, 0],
      [1, 0, 1],
      [0, 1, 1],
    ];
    const gs = gramSchmidtWithSteps(vecs);
    expect(gs.orthonormal.length).toBe(3);
    expect(gs.steps.every((s) => !s.dependent)).toBe(true);

    const QtQ = matMul(matTranspose(gs.qMatrix), gs.qMatrix);
    expectMatrixClose(QtQ, matIdentity(3), 1e-9);

    const A = matTranspose(vecs);
    expectMatrixClose(matMul(gs.qMatrix, gs.rMatrix), A, 1e-9);

    const depVecs: VecN[] = [
      [1, 2, 2],
      [2, 4, 4],
      [0, 1, -1],
    ];
    const gsDep = gramSchmidtWithSteps(depVecs);
    expect(gsDep.orthonormal.length).toBe(2);
    expect(gsDep.steps[1].dependent).toBe(true);
    expect(gsDep.steps[2].dependent).toBe(false);
    expectMatrixClose(
      matMul(matTranspose(gsDep.qMatrix), gsDep.qMatrix),
      matIdentity(2),
      1e-9
    );
    expectMatrixClose(
      matMul(gsDep.qMatrix, gsDep.rMatrix),
      matTranspose(depVecs),
      1e-9
    );
  });

  it('leastSquares satisfies normal equations, minimum-norm rank-deficient fallback, and SS_tot = 0 NaN guard', () => {
    // Full column rank overdetermined line fit y = a*x + b
    const A: Mat = [
      [1, 1],
      [2, 1],
      [3, 1],
      [4, 1],
    ];
    const b = [2, 3, 5, 4];
    const ls = leastSquares(A, b);
    expect(ls.isFullColRank).toBe(true);
    const AtRes = matVecMul(matTranspose(A), ls.residual);
    expectVecClose(AtRes, [0, 0], 1e-9);
    expect(dot(ls.projection, ls.residual)).toBeCloseTo(0, 9);
    expect(ls.rSquared).toBeGreaterThan(0.5);
    expect(ls.rSquared).toBeLessThanOrEqual(1);

    // Rank-deficient minimum-norm solution
    const Adef: Mat = [
      [1, 2],
      [2, 4],
      [-1, -2],
    ];
    const bdef = [3, 6, -3];
    const lsDef = leastSquares(Adef, bdef);
    expect(lsDef.isFullColRank).toBe(false);
    expectVecClose(matVecMul(matTranspose(Adef), lsDef.residual), [0, 0], 1e-9);
    expect(lsDef.residualNorm).toBeCloseTo(0, 9);
    // Minimum norm implies xHat is orthogonal to nullspace vector [-2, 1]
    expect(dot(lsDef.xHat, [-2, 1])).toBeCloseTo(0, 9);

    // Horizontal constant-y guard (SS_tot = 0) -> no NaN
    const lsConstExact = leastSquares(A, [5, 5, 5, 5]);
    expect(Number.isNaN(lsConstExact.rSquared)).toBe(false);
    expect(lsConstExact.rSquared).toBeCloseTo(1, 9);

    // Constant y where model without intercept cannot fit perfectly (SS_tot = 0, residual > 0)
    const ANoIntercept: Mat = [[1], [2], [3]];
    const lsConstErr = leastSquares(ANoIntercept, [4, 4, 4]);
    expect(Number.isNaN(lsConstErr.rSquared)).toBe(false);
    expect(lsConstErr.rSquared).toBe(0);
  });
});

describe('4. Eigenvalues, Eigenvectors & Diagonalization', () => {
  it('eigen2x2 handles distinct real, repeated diagonalizable, defective shear, complex rotation, and near-repeated clamp', () => {
    // Distinct real
    const A: Mat = [
      [4, 1],
      [2, 3],
    ];
    const e1 = eigen2x2(A);
    expect(e1.isComplex).toBe(false);
    expect(e1.defective).toBe(false);
    expect(e1.realPairs.length).toBe(2);
    expect(e1.realPairs[0].eigenvalue).toBeCloseTo(5, 10);
    expect(e1.realPairs[1].eigenvalue).toBeCloseTo(2, 10);
    for (const { eigenvalue, eigenvector } of e1.realPairs) {
      expectVecClose(
        matVecMul(A, eigenvector),
        vecScale(eigenvector, eigenvalue),
        1e-9
      );
    }

    // Repeated diagonalizable: 2I
    const eScalar = eigen2x2([
      [2, 0],
      [0, 2],
    ]);
    expect(eScalar.isComplex).toBe(false);
    expect(eScalar.defective).toBe(false);
    expect(eScalar.realPairs.length).toBe(2);

    // Defective shear [[1, 1], [0, 1]]
    const eShear = eigen2x2([
      [1, 1],
      [0, 1],
    ]);
    expect(eShear.isComplex).toBe(false);
    expect(eShear.defective).toBe(true);
    expect(eShear.realPairs.length).toBe(1);
    expect(eShear.realPairs[0].eigenvalue).toBeCloseTo(1, 10);
    expect(Math.abs(eShear.realPairs[0].eigenvector[0])).toBeCloseTo(1, 10);
    expect(eShear.realPairs[0].eigenvector[1]).toBeCloseTo(0, 10);

    // Pure 60 deg rotation -> cos(60) +/- i sin(60)
    const phi = Math.PI / 3;
    const rot: Mat = [
      [Math.cos(phi), -Math.sin(phi)],
      [Math.sin(phi), Math.cos(phi)],
    ];
    const eRot = eigen2x2(rot);
    expect(eRot.isComplex).toBe(true);
    expect(eRot.realPairs).toEqual([]);
    expect(eRot.eigenvalues[0].re).toBeCloseTo(Math.cos(phi), 10);
    expect(eRot.eigenvalues[0].im).toBeCloseTo(Math.sin(phi), 10);
    expect(eRot.eigenvalues[1].re).toBeCloseTo(Math.cos(phi), 10);
    expect(eRot.eigenvalues[1].im).toBeCloseTo(-Math.sin(phi), 10);

    // Near-repeated discriminant within tol clamped to 0 (no spurious complex)
    const nearRep: Mat = [
      [3, 1e-12],
      [-1e-12, 3],
    ];
    const eNear = eigen2x2(nearRep);
    expect(eNear.discriminant).toBe(0);
    expect(eNear.isComplex).toBe(false);
  });

  it('eigenSymmetric & eigenSymmetric3x3 satisfy AQ = QD, Q^T Q = I, and descending order on 3x3 and 12x12', () => {
    const A3: Mat = [
      [6, -2, 1],
      [-2, 3, -1],
      [1, -1, 2],
    ];
    const res3 = eigenSymmetric3x3(A3);
    for (let i = 0; i < 2; i++) {
      expect(res3.eigenvalues[i]).toBeGreaterThanOrEqual(res3.eigenvalues[i + 1]);
    }
    expectMatrixClose(matMul(A3, res3.Q), matMul(res3.Q, res3.D), 1e-8);
    expectMatrixClose(matMul(matTranspose(res3.Q), res3.Q), matIdentity(3), 1e-8);

    expect(() =>
      eigenSymmetric3x3([
        [1, 0],
        [0, 1],
      ])
    ).toThrow();

    // 12x12 symmetric matrix
    const R12 = deterministicMatrix(12, 12, 777);
    const S12 = symmetrize(R12);
    const res12 = eigenSymmetric(S12);
    for (let i = 0; i < 11; i++) {
      expect(res12.eigenvalues[i]).toBeGreaterThanOrEqual(
        res12.eigenvalues[i + 1]
      );
    }
    expectMatrixClose(matMul(S12, res12.Q), matMul(res12.Q, res12.D), 1e-7);
    expectMatrixClose(
      matMul(matTranspose(res12.Q), res12.Q),
      matIdentity(12),
      1e-7
    );
  });

  it('verifyDiagonalization validates correct and invalid factorizations', () => {
    const A: Mat = [
      [4, 1],
      [2, 3],
    ];
    const P: Mat = [
      [1, 1],
      [1, -2],
    ];
    const D: Mat = [
      [5, 0],
      [0, 2],
    ];
    const good = verifyDiagonalization(A, P, D);
    expect(good.valid).toBe(true);
    expect(good.maxError).toBeLessThan(1e-9);

    const wrongD = verifyDiagonalization(A, P, [
      [5, 0],
      [0, 99],
    ]);
    expect(wrongD.valid).toBe(false);

    const singularP = verifyDiagonalization(
      A,
      [
        [1, 1],
        [1, 1],
      ],
      D
    );
    expect(singularP.valid).toBe(false);
    expect(singularP.maxError).toBe(Infinity);
  });
});

describe('5. Quadratic Forms, Inertia & Definiteness', () => {
  it('classifies all 5 definiteness classes, verifies inertia, minors, and symmetrization', () => {
    const pd: Mat = [
      [4, 1, 0],
      [1, 3, -1],
      [0, -1, 2],
    ];
    expect(classifyQuadraticForm(pd)).toBe('positive-definite');
    expect(inertiaIndices(pd)).toMatchObject({ positive: 3, negative: 0, zero: 0 });
    expect(leadingPrincipalMinors(pd).every((d) => d > 0)).toBe(true);

    const psd: Mat = [
      [1, 1],
      [1, 1],
    ];
    expect(classifyQuadraticForm(psd)).toBe('positive-semidefinite');
    expect(inertiaIndices(psd)).toMatchObject({ positive: 1, negative: 0, zero: 1 });

    const nd: Mat = [
      [-3, 1],
      [1, -2],
    ];
    expect(classifyQuadraticForm(nd)).toBe('negative-definite');
    expect(inertiaIndices(nd)).toMatchObject({ positive: 0, negative: 2, zero: 0 });
    const ndMinors = leadingPrincipalMinors(nd);
    expect(ndMinors[0]).toBeLessThan(0);
    expect(ndMinors[1]).toBeGreaterThan(0);

    const nsd: Mat = [
      [-2, 2],
      [2, -2],
    ];
    expect(classifyQuadraticForm(nsd)).toBe('negative-semidefinite');
    expect(inertiaIndices(nsd)).toMatchObject({ positive: 0, negative: 1, zero: 1 });

    const indef: Mat = [
      [1, 3],
      [3, 1],
    ];
    expect(classifyQuadraticForm(indef)).toBe('indefinite');
    expect(inertiaIndices(indef)).toMatchObject({ positive: 1, negative: 1, zero: 0 });

    // Asymmetric matrix symmetrization preserves x^T A x
    const asym: Mat = [
      [2, 5],
      [-1, 4],
    ];
    const symAsym = symmetrize(asym);
    expectMatrixClose(symAsym, [
      [2, 2],
      [2, 4],
    ]);
    expect(evalQuadraticForm(asym, [1.5, -2])).toBeCloseTo(
      evalQuadraticForm(symAsym, [1.5, -2]),
      12
    );
    expect(classifyQuadraticForm(asym)).toBe('positive-definite');

    // Zero matrix edge case: p=0, q=0, z=n -> 'positive-semidefinite'
    const zero3 = matZeros(3, 3);
    expect(inertiaIndices(zero3)).toMatchObject({ positive: 0, negative: 0, zero: 3 });
    expect(classifyQuadraticForm(zero3)).toBe('positive-semidefinite');
  });
});

describe('6. SVD, Low-Rank Approximation & 2D PCA', () => {
  function assertValidSvd(A: Mat, tol = 1e-6): ReturnType<typeof svd> {
    const { rows: m, cols: n } = matShape(A);
    const res = svd(A);
    expectMatrixClose(matMul(matTranspose(res.U), res.U), matIdentity(m), tol);
    expectMatrixClose(matMul(matTranspose(res.V), res.V), matIdentity(n), tol);
    const recon = matMul(matMul(res.U, res.Sigma), res.Vt);
    expectMatrixClose(recon, A, tol);
    for (let i = 0; i < res.S.length; i++) {
      expect(res.S[i]).toBeGreaterThanOrEqual(0);
      if (i + 1 < res.S.length) {
        expect(res.S[i]).toBeGreaterThanOrEqual(res.S[i + 1]);
      }
    }
    return res;
  }

  it('svd2x2 and svd hold for square, tall, wide, rank-deficient, zero, and 32x32 matrices', () => {
    const s2 = svd2x2([
      [3, 1],
      [1, 3],
    ]);
    expect(s2.S[0]).toBeCloseTo(4, 9);
    expect(s2.S[1]).toBeCloseTo(2, 9);
    expect(s2.conditionNumber).toBeCloseTo(2, 9);
    expect(() =>
      svd2x2([
        [1, 2, 3],
        [4, 5, 6],
      ])
    ).toThrow();

    // Tall 4x2
    assertValidSvd(deterministicMatrix(4, 2, 11));
    // Wide 2x4
    assertValidSvd(deterministicMatrix(2, 4, 22));
    // Rank-deficient 3x3 (rank 1)
    const rank1 = assertValidSvd([
      [1, 2, -1],
      [2, 4, -2],
      [-3, -6, 3],
    ]);
    expect(rank1.rank).toBe(1);
    expect(rank1.conditionNumber).toBe(Infinity);

    // Zero matrix 3x3 & 3x2
    const z33 = assertValidSvd(matZeros(3, 3));
    expect(z33.rank).toBe(0);
    expect(z33.conditionNumber).toBe(Infinity);
    assertValidSvd(matZeros(3, 2));

    // 32x32 dense matrix
    const A32 = deterministicMatrix(32, 32, 999);
    assertValidSvd(A32, 1e-5);
  });

  it('lowRankApprox exhibits monotone energy retention, exact rank reconstruction, and zero-matrix NaN guard', () => {
    const A: Mat = [
      [1, 2, 3, 4],
      [2, 4, 6, 8],
      [1, 0, -1, 2],
      [0, 1, 1, 0],
    ];
    const r = rank(A);
    expect(r).toBe(3);

    let prevEnergy = -1;
    let prevErr = Infinity;
    for (let k = 0; k <= r; k++) {
      const approx = lowRankApprox(A, k);
      expect(approx.energyRetained).toBeGreaterThanOrEqual(prevEnergy - 1e-12);
      expect(approx.relativeFrobError).toBeLessThanOrEqual(prevErr + 1e-12);
      prevEnergy = approx.energyRetained;
      prevErr = approx.relativeFrobError;
    }

    const full = lowRankApprox(A, r);
    expect(full.relativeFrobError).toBeLessThan(1e-7);
    expect(full.energyRetained).toBeCloseTo(1, 7);
    expectMatrixClose(full.approx, A, 1e-6);

    const zeroApprox = lowRankApprox(matZeros(4, 4), 2);
    expect(Number.isNaN(zeroApprox.relativeFrobError)).toBe(false);
    expect(Number.isNaN(zeroApprox.energyRetained)).toBe(false);
    expect(zeroApprox.relativeFrobError).toBe(0);
    expect(zeroApprox.energyRetained).toBe(1);
  });

  it('pca2D aligns with principal variance direction, maintains orthogonal components, and guards degenerate inputs', () => {
    // Cloud strongly aligned along y = x (45 deg) centered at (10, -4)
    const pts: Vec2[] = [];
    for (let i = -5; i <= 5; i++) {
      const perp = (Math.abs(i) % 2 === 0 ? 1 : -1) * 0.1;
      pts.push([10 + i - perp, -4 + i + perp]);
    }
    const expectedMean: Vec2 = [
      pts.reduce((s, p) => s + p[0], 0) / pts.length,
      pts.reduce((s, p) => s + p[1], 0) / pts.length,
    ];
    const pca = pca2D(pts);
    expectVecClose(pca.mean, expectedMean, 1e-10);
    expect(dot(pca.components[0], pca.components[1])).toBeCloseTo(0, 10);
    expect(norm(pca.components[0])).toBeCloseTo(1, 10);
    expect(norm(pca.components[1])).toBeCloseTo(1, 10);
    // PC1 should be parallel to [1/sqrt(2), 1/sqrt(2)] (up to sign)
    expect(Math.abs(pca.components[0][0])).toBeCloseTo(Math.SQRT1_2, 2);
    expect(Math.abs(pca.components[0][1])).toBeCloseTo(Math.SQRT1_2, 2);
    expect(
      pca.explainedVarianceRatio[0] + pca.explainedVarianceRatio[1]
    ).toBeCloseTo(1, 10);
    expect(pca.explainedVarianceRatio[0]).toBeGreaterThan(0.99);

    // Reconstructed 1D points lie on the principal axis passing through mean
    for (let i = 0; i < pts.length; i++) {
      const delta = vecSub(pca.reconstructed1D[i], pca.mean);
      const proj = vecScale(pca.components[0], pca.projected1D[i]);
      expectVecClose(delta, proj, 1e-10);
    }

    // Degenerate 0, 1, and identical points -> no NaN
    const emptyPca = pca2D([]);
    expect(emptyPca.eigenvalues).toEqual([0, 0]);
    expect(emptyPca.explainedVarianceRatio).toEqual([1, 0]);

    const onePca = pca2D([[3, -7]]);
    expectVecClose(onePca.mean, [3, -7], 1e-12);
    expect(onePca.eigenvalues).toEqual([0, 0]);
    expect(Number.isNaN(onePca.explainedVarianceRatio[0])).toBe(false);

    const samePca = pca2D([
      [2, 5],
      [2, 5],
      [2, 5],
    ]);
    expect(samePca.eigenvalues).toEqual([0, 0]);
    expect(samePca.explainedVarianceRatio).toEqual([1, 0]);
    expect(samePca.projected1D).toEqual([0, 0, 0]);
  });
});
