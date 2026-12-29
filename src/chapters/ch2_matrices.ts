import {
  determinant,
  inverse,
  matClone,
  matIdentity,
  matMaxAbsDiff,
  matMul,
  norm,
  rank,
  rowAdd,
  rowScale,
  rowSwap,
  rrefWithSteps,
  vecSub,
} from '../core/linalg';
import {
  asBoolean,
  asEnum,
  asFiniteNumber,
  asInt,
  asMatrix,
} from '../core/share';
import type {
  ChallengeValidation,
  ChapterInstance,
  ChapterModule,
  ChapterMountContext,
  ChapterShareState,
  Mat,
  ThemeMode,
  Vec2,
} from '../core/types';
import { Animator, easeInOutCubic, lerpMat } from '../engine/animator';
import { Canvas2DScene } from '../engine/canvas2d';
import { fmtNum, mathToHtml, matToLatex } from '../ui/katex';

type ViewMode = 'single' | 'ab-ba' | 'elementary';

interface ElemFactor {
  kind: 'swap' | 'scale' | 'eliminate';
  label: string;
  matrix: Mat;
}

interface Ch2State {
  A: Mat;
  B: Mat;
  displayA: Mat;
  displayAB: Mat;
  displayBA: Mat;
  viewMode: ViewMode;
  morphT: number;
  showOriginalGrid: boolean;
  showUnitSquare: boolean;
  elemStep: number;
  statusNote: string;
  activeChallengeId: string | null;
}

function clampVal(v: number, min = -6, max = 6): number {
  return Math.max(min, Math.min(max, Math.round(v * 20) / 20));
}

function computeElementaryDecomposition(A: Mat): {
  factors: ElemFactor[];
  rrefU: Mat;
  fullRank: boolean;
} {
  const res = rrefWithSteps(A, undefined, 1e-7);
  const factors: ElemFactor[] = [];
  for (const step of res.steps) {
    if (step.kind === 'init') continue;
    const I = matIdentity(2);
    if (step.kind === 'swap' && step.targetRow !== undefined && step.sourceRow !== undefined) {
      factors.push({
        kind: 'swap',
        label: `交换行 R₁ ↔ R₂ (反射)`,
        matrix: rowSwap(I, step.targetRow, step.sourceRow),
      });
    } else if (step.kind === 'scale' && step.targetRow !== undefined && step.factor !== undefined) {
      const invScale = Math.abs(step.factor) > 1e-9 ? 1 / step.factor : 1;
      factors.push({
        kind: 'scale',
        label: `缩放行 R${step.targetRow + 1} × ${fmtNum(invScale)}`,
        matrix: rowScale(I, step.targetRow, invScale),
      });
    } else if (
      step.kind === 'eliminate' &&
      step.targetRow !== undefined &&
      step.sourceRow !== undefined &&
      step.factor !== undefined
    ) {
      factors.push({
        kind: 'eliminate',
        label: `剪切 R${step.targetRow + 1} ← R${step.targetRow + 1} + (${fmtNum(-step.factor)})R${step.sourceRow + 1}`,
        matrix: rowAdd(I, step.targetRow, step.sourceRow, -step.factor),
      });
    }
  }
  return {
    factors,
    rrefU: res.rrefA,
    fullRank: res.rank === 2,
  };
}

function elemPartialProduct(factors: ElemFactor[], rrefU: Mat, step: number): Mat {
  // Build from right: step 0 -> rrefU (or I), step k -> E_{m-k+1} ... E_m * rrefU
  let acc = matClone(rrefU);
  const m = factors.length;
  const count = Math.max(0, Math.min(m, step));
  for (let i = 0; i < count; i++) {
    const E = factors[m - 1 - i].matrix;
    acc = matMul(E, acc);
  }
  return acc;
}

export const ch2Matrices: ChapterModule = {
  id: 'ch2',
  number: 2,
  title: '矩阵与线性变换',
  shortTitle: '变换',
  titleEn: 'Matrices & Linear Transformations',
  subtitle: '拖拽基向量观察整个网格连续形变，对照虚线原坐标系与变换后新坐标系。',
  tags: ['线性变换', 'AB≠BA', '逆矩阵', '初等矩阵'],
  intuition: {
    headline: '矩阵的两列，就是原坐标系 e₁、e₂ 变形后的新落点',
    formula: 'A = \\begin{bmatrix} | & | \\\\ T(\\mathbf{e}_1) & T(\\mathbf{e}_2) \\\\ | & | \\end{bmatrix}',
    summary: '灰色虚线是纹丝不动的原坐标系，青色网格是变换后的新世界。所有直线变换后仍保持直线且平行等距，原点固定不动。',
    keyPoints: [
      { title: '看网格就能读出矩阵', body: '第一列告诉你 (1,0) 去了哪，第二列告诉你 (0,1) 去了哪，其余所有点按相同比例跟着走。' },
      { title: 'AB ≠ BA 复合顺序很关键', body: '“先旋转再剪切”与“先剪切再旋转”通常落到完全不同的网格形态。' },
      { title: '逆矩阵 A⁻¹ = 倒放电影', body: '只要网格没被压扁 (det ≠ 0)，逆矩阵能把变形后的空间精确还原回原坐标系。' },
    ],
  },
  presets: [
    {
      id: 'rot-90',
      label: '90° 逆时针旋转',
      description: '正交旋转矩阵：e₁→(0,1), e₂→(-1,0)，保持面积与角度不变。',
    },
    {
      id: 'horiz-shear',
      label: '水平剪切',
      description: '保持 e₁=(1,0) 不动，将 e₂ 拉向 (1.5, 1)，面积保持不变。',
    },
    {
      id: 'non-commute',
      label: 'AB ≠ BA 非交换对',
      description: '对比先剪切后旋转 (AB) 与先旋转后剪切 (BA) 的显著差异。',
    },
    {
      id: 'line-proj',
      label: '直线投影退化',
      description: '奇异矩阵将整个二维平面压缩到一条直线上，无法用逆矩阵恢复。',
    },
  ],
  challenges: [
    {
      id: 'match-rot90',
      title: '匹配 90° 旋转矩阵',
      prompt: '调整矩阵 A（或拖拽 T(e₁), T(e₂)），使其成为标准 90° 逆时针旋转矩阵 [[0, -1], [1, 0]]（误差 <= 0.15）。',
      hint: '逆时针旋转 90° 时，第一列 T(e₁) 应落在 (0, 1)，第二列 T(e₂) 应落在 (-1, 0)。',
    },
    {
      id: 'build-shear',
      title: '构造剪切变换',
      prompt: '保持 T(e₁) = (1, 0) 不变，将 T(e₂) 移动至 (2, 1)（误差 <= 0.15）。',
      hint: '矩阵第一列为 [1, 0]^T，第二列为 [2, 1]^T，即 [[1, 2], [0, 1]]。',
    },
    {
      id: 'involution',
      title: '构造对合变换 (A² = I, A ≠ I)',
      prompt: '构造一个非单位矩阵 A，使得连续变换两次后回到原样，即 A² ≈ I 且 A ≠ I。',
      hint: '关于某条直线或原点的反射（例如 [[-1,0],[0,1]] 或 [[0,1],[1,0]]）满足 A² = I。',
    },
  ],

  mount(ctx: ChapterMountContext): ChapterInstance {
    let theme: ThemeMode = ctx.theme;
    const animator = new Animator();

    const state: Ch2State = {
      A: [
        [1.2, 0.6],
        [0.2, 1.1],
      ],
      B: [
        [1, 1.5],
        [0, 1],
      ],
      displayA: [
        [1.2, 0.6],
        [0.2, 1.1],
      ],
      displayAB: matIdentity(2),
      displayBA: matIdentity(2),
      viewMode: 'single',
      morphT: 1,
      showOriginalGrid: true,
      showUnitSquare: true,
      elemStep: 0,
      statusNote: '',
      activeChallengeId: null,
    };
    state.displayAB = matMul(state.A, state.B);
    state.displayBA = matMul(state.B, state.A);

    ctx.controlsHost.innerHTML = '';
    ctx.mathHost.innerHTML = '';

    const scene = new Canvas2DScene(ctx.canvasHost, {
      theme,
      scale: 64,
      onViewChange: () => renderScene(),
    });

    const modeSec = ctx.ui.createSection(ctx.controlsHost, '变换模式与显示');
    const modeSeg = ctx.ui.createSegmentedControl(modeSec, {
      label: '演示视图',
      options: [
        { value: 'single', label: '单矩阵 A' },
        { value: 'ab-ba', label: 'AB vs BA' },
        { value: 'elementary', label: '初等分解' },
      ],
      value: state.viewMode,
      onChange: (val) => {
        animator.cancel();
        state.viewMode = val as ViewMode;
        if (state.viewMode === 'elementary') {
          const decomp = computeElementaryDecomposition(state.A);
          state.elemStep = decomp.factors.length;
          state.displayA = elemPartialProduct(decomp.factors, decomp.rrefU, state.elemStep);
        } else {
          state.morphT = 1;
          morphSlider.setValue(1);
          state.displayA = matClone(state.A);
          state.displayAB = matMul(state.A, state.B);
          state.displayBA = matMul(state.B, state.A);
        }
        syncVisibility();
        renderAll();
      },
    });

    const morphSlider = ctx.ui.createSlider(modeSec, {
      label: '变形插值 t (0=原坐标系 → 1=变换后)',
      min: 0,
      max: 1,
      step: 0.02,
      value: 1,
      format: (v) => v.toFixed(2),
      onChange: (t) => {
        animator.cancel();
        state.morphT = t;
        state.displayA = lerpMat(matIdentity(2), state.A, t);
        if (state.viewMode === 'ab-ba') {
          state.displayAB = lerpMat(matIdentity(2), matMul(state.A, state.B), t);
          state.displayBA = lerpMat(matIdentity(2), matMul(state.B, state.A), t);
        }
        renderScene();
      },
    });

    const toggleOrigGrid = ctx.ui.createToggle(modeSec, {
      label: '对照原始坐标系 (I 虚线)',
      checked: state.showOriginalGrid,
      onChange: (c) => {
        state.showOriginalGrid = c;
        renderScene();
      },
    });

    const toggleUnitSquare = ctx.ui.createToggle(modeSec, {
      label: '高亮单位正方形像',
      checked: state.showUnitSquare,
      onChange: (c) => {
        state.showUnitSquare = c;
        renderScene();
      },
    });

    const matSec = ctx.ui.createSection(ctx.controlsHost, '矩阵输入 (可拖拽箭头)');
    const matAInput = ctx.ui.createMatrixInput(matSec, {
      label: '矩阵 A = [T(e₁)  T(e₂)]',
      matrix: state.A,
      min: -6,
      max: 6,
      step: 0.1,
      onChange: (M) => {
        animator.cancel();
        state.A = matClone(M);
        state.morphT = 1;
        morphSlider.setValue(1);
        state.displayA = matClone(M);
        state.displayAB = matMul(state.A, state.B);
        state.displayBA = matMul(state.B, state.A);
        state.statusNote = '';
        if (state.viewMode === 'elementary') {
          const decomp = computeElementaryDecomposition(state.A);
          state.elemStep = decomp.factors.length;
        }
        renderAll();
        emitChallengeUpdate();
      },
    });

    const matBInput = ctx.ui.createMatrixInput(matSec, {
      label: '复合矩阵 B (用于 AB vs BA)',
      matrix: state.B,
      min: -6,
      max: 6,
      step: 0.1,
      onChange: (M) => {
        animator.cancel();
        state.B = matClone(M);
        if (state.viewMode === 'ab-ba') {
          state.morphT = 1;
          morphSlider.setValue(1);
        }
        state.displayAB = matMul(state.A, state.B);
        state.displayBA = matMul(state.B, state.A);
        renderAll();
      },
    });

    const actionSec = ctx.ui.createSection(ctx.controlsHost, '动画与逆变换操作');
    ctx.ui.createButtonGroup(actionSec, [
      {
        id: 'warp-from-i',
        label: '播放 I → A 变形',
        variant: 'primary',
        onClick: () => {
          state.viewMode = 'single';
          modeSeg.setValue('single');
          syncVisibility();
          state.statusNote = '正在演示单位基 I 平滑变换为 A';
          animateMatrix(matIdentity(2), state.A, 950, () => {
            state.statusNote = '';
            renderAll();
          }, [0, 1]);
        },
      },
      {
        id: 'restore-inv',
        label: '逆变换 A⁻¹ 复原',
        variant: 'secondary',
        onClick: () => {
          state.viewMode = 'single';
          modeSeg.setValue('single');
          syncVisibility();
          const invA = inverse(state.A, 1e-6);
          if (!invA) {
            state.statusNote = 'det(A) ≈ 0：空间已降维坍缩，不存在逆矩阵 A⁻¹ 恢复原网格！';
            renderAll();
            return;
          }
          state.statusNote = '应用逆矩阵 A⁻¹：将扭曲网格还原为单位标准网格 I';
          animateMatrix(state.A, matIdentity(2), 1000, () => {
            state.statusNote = '已通过 A⁻¹ 复原至单位矩阵 I（A⁻¹A = I）';
            renderMathPanel();
          }, [1, 0]);
        },
      },
      {
        id: 'play-abba',
        label: '对比 AB vs BA',
        variant: 'secondary',
        onClick: () => playABvsBA(),
      },
      {
        id: 'reset-i',
        label: '重置为 I',
        variant: 'ghost',
        onClick: () => {
          animator.cancel();
          state.A = matIdentity(2);
          state.morphT = 1;
          morphSlider.setValue(1);
          state.displayA = matIdentity(2);
          state.statusNote = '';
          matAInput.setMatrix(state.A);
          renderAll();
          emitChallengeUpdate();
        },
      },
    ]);

    const elemSec = ctx.ui.createSection(ctx.controlsHost, '初等矩阵分解播放器 (A = E₁⋯Eₖ)');
    ctx.ui.createButtonGroup(elemSec, [
      {
        id: 'elem-reset',
        label: '起点',
        variant: 'ghost',
        onClick: () => {
          animator.cancel();
          const decomp = computeElementaryDecomposition(state.A);
          state.elemStep = 0;
          state.displayA = elemPartialProduct(decomp.factors, decomp.rrefU, 0);
          renderAll();
        },
      },
      {
        id: 'elem-prev',
        label: '上一步',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          const decomp = computeElementaryDecomposition(state.A);
          state.elemStep = Math.max(0, state.elemStep - 1);
          const target = elemPartialProduct(decomp.factors, decomp.rrefU, state.elemStep);
          animateMatrix(state.displayA, target, 450);
          renderMathPanel();
        },
      },
      {
        id: 'elem-next',
        label: '下一步',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          const decomp = computeElementaryDecomposition(state.A);
          state.elemStep = Math.min(decomp.factors.length, state.elemStep + 1);
          const target = elemPartialProduct(decomp.factors, decomp.rrefU, state.elemStep);
          animateMatrix(state.displayA, target, 450);
          renderMathPanel();
        },
      },
      {
        id: 'elem-play',
        label: '分步播放',
        variant: 'primary',
        onClick: () => playElementarySequence(),
      },
    ]);

    function animateMatrix(
      from: Mat,
      to: Mat,
      durationMs: number,
      onDone?: () => void,
      morphRange?: [number, number]
    ): void {
      const start = matClone(from);
      const end = matClone(to);
      animator.tween(
        durationMs,
        (t) => {
          const e = easeInOutCubic(t);
          state.displayA = lerpMat(start, end, e);
          if (morphRange) {
            state.morphT = morphRange[0] + (morphRange[1] - morphRange[0]) * e;
            morphSlider.setValue(state.morphT);
          }
          renderScene();
        },
        () => {
          state.displayA = matClone(end);
          if (morphRange) {
            state.morphT = morphRange[1];
            morphSlider.setValue(state.morphT);
          }
          renderAll();
          onDone?.();
        }
      );
    }

    function playABvsBA(): void {
      state.viewMode = 'ab-ba';
      modeSeg.setValue('ab-ba');
      syncVisibility();
      const I = matIdentity(2);
      const AB = matMul(state.A, state.B);
      const BA = matMul(state.B, state.A);
      state.statusNote = '第1阶段：AB 先应用 B，BA 先应用 A';
      renderMathPanel();

      animator.tween(
        1800,
        (p) => {
          state.morphT = p;
          morphSlider.setValue(p);
          if (p <= 0.5) {
            const e = easeInOutCubic(p * 2);
            state.displayAB = lerpMat(I, state.B, e);
            state.displayBA = lerpMat(I, state.A, e);
            state.statusNote = '第1阶段：AB 先应用 B，BA 先应用 A';
          } else {
            const e = easeInOutCubic((p - 0.5) * 2);
            state.displayAB = lerpMat(state.B, AB, e);
            state.displayBA = lerpMat(state.A, BA, e);
            state.statusNote = '第2阶段：AB 再应用 A，BA 再应用 B';
          }
          renderScene();
        },
        () => {
          state.morphT = 1;
          morphSlider.setValue(1);
          state.displayAB = AB;
          state.displayBA = BA;
          const diff = matMaxAbsDiff(AB, BA);
          state.statusNote =
            diff < 1e-4
              ? '当前恰好满足 AB = BA（特殊交换对）'
              : `复合顺序不同导致最终像不同：||AB - BA||_∞ = ${diff.toFixed(2)}`;
          renderAll();
        }
      );
    }

    function playElementarySequence(): void {
      state.viewMode = 'elementary';
      modeSeg.setValue('elementary');
      syncVisibility();
      const decomp = computeElementaryDecomposition(state.A);
      const total = decomp.factors.length;
      if (total === 0) {
        state.elemStep = 0;
        state.displayA = matClone(decomp.rrefU);
        renderAll();
        return;
      }

      const stepAt = (idx: number) => {
        if (idx > total) {
          renderAll();
          return;
        }
        state.elemStep = idx;
        const from = matClone(state.displayA);
        const to = elemPartialProduct(decomp.factors, decomp.rrefU, idx);
        renderMathPanel();
        animator.tween(
          650,
          (t) => {
            state.displayA = lerpMat(from, to, easeInOutCubic(t));
            renderScene();
          },
          () => {
            state.displayA = to;
            renderScene();
            if (idx < total) {
              stepAt(idx + 1);
            } else {
              renderMathPanel();
            }
          }
        );
      };

      state.elemStep = 0;
      state.displayA = elemPartialProduct(decomp.factors, decomp.rrefU, 0);
      renderScene();
      stepAt(1);
    }

    function syncVisibility(): void {
      matBInput.root.style.display = state.viewMode === 'ab-ba' ? '' : 'none';
      const elemCard = (elemSec.parentElement as HTMLElement | null) ?? elemSec;
      elemCard.style.display = state.viewMode === 'elementary' ? '' : 'none';
      elemSec.style.display = state.viewMode === 'elementary' ? '' : 'none';
    }

    function validateChallenge(challengeId: string | null): ChallengeValidation | null {
      if (!challengeId) return null;
      const A = state.A;

      if (challengeId === 'match-rot90') {
        const target: Mat = [
          [0, -1],
          [1, 0],
        ];
        const err = matMaxAbsDiff(A, target);
        const passed = err <= 0.15;
        return {
          passed,
          progress: Math.max(0, Math.min(1, 1 - err / 2)),
          feedback: passed
            ? `完美匹配 90° 逆时针旋转矩阵！（最大误差 ${err.toFixed(3)}）`
            : `当前与 [[0,-1],[1,0]] 最大元素误差为 ${err.toFixed(2)}，继续调整 T(e₁)→(0,1), T(e₂)→(-1,0)。`,
        };
      }

      if (challengeId === 'build-shear') {
        const te1: Vec2 = [A[0][0], A[1][0]];
        const te2: Vec2 = [A[0][1], A[1][1]];
        const d1 = norm(vecSub(te1, [1, 0]));
        const d2 = norm(vecSub(te2, [2, 1]));
        const maxErr = Math.max(d1, d2);
        const passed = d1 <= 0.15 && d2 <= 0.15;
        return {
          passed,
          progress: Math.max(0, Math.min(1, 1 - maxErr / 2.5)),
          feedback: passed
            ? '成功构造水平/斜向剪切矩阵！e₁ 保持不动，e₂ 映射至 (2,1)。'
            : `T(e₁) 距 (1,0) 差 ${d1.toFixed(2)}，T(e₂) 距 (2,1) 差 ${d2.toFixed(2)}。`,
        };
      }

      if (challengeId === 'involution') {
        const I = matIdentity(2);
        const A2 = matMul(A, A);
        const errSq = matMaxAbsDiff(A2, I);
        const distI = matMaxAbsDiff(A, I);
        const passed = errSq <= 0.15 && distI >= 0.35;
        return {
          passed,
          progress: distI < 0.35 ? 0.1 : Math.max(0, Math.min(1, 1 - errSq / 2)),
          feedback: passed
            ? `构造成功！A ≠ I 且 A² ≈ I（||A² - I||_∞ = ${errSq.toFixed(3)}），这是一个反射/对合变换。`
            : distI < 0.35
              ? '当前过于接近单位矩阵 I，请构造一个非平凡的反射或对合矩阵（如 [[-1,0],[0,1]]）。'
              : `当前 ||A² - I||_∞ = ${errSq.toFixed(2)}，还需继续调整使变换两次回到单位矩阵。`,
        };
      }

      return null;
    }

    function emitChallengeUpdate(): void {
      ctx.onChallengeUpdate({
        activeChallengeId: state.activeChallengeId,
        validation: validateChallenge(state.activeChallengeId),
      });
    }

    function dragCompositeAB(colIdx: 0 | 1, p: Vec2): void {
      animator.cancel();
      const targetAB = matMul(state.A, state.B);
      const clampedX = clampVal(p[0], -5, 5);
      const clampedY = clampVal(p[1], -5, 5);
      targetAB[0][colIdx] = clampedX;
      targetAB[1][colIdx] = clampedY;
      const detB = determinant(state.B);
      const invB = Math.abs(detB) > 0.05 ? inverse(state.B, 1e-4) : null;
      if (invB) {
        const solvedA = matMul(targetAB, invB);
        state.A = [
          [clampVal(solvedA[0][0]), clampVal(solvedA[0][1])],
          [clampVal(solvedA[1][0]), clampVal(solvedA[1][1])],
        ];
        state.statusNote = '拖拽 (AB) 基向量：已反解更新矩阵 A，同步对比 BA 变化';
      } else {
        state.A[0][colIdx] = clampedX;
        state.A[1][colIdx] = clampedY;
        state.statusNote = '矩阵 B 接近奇异，改为直接更新矩阵 A 对应列';
      }
      state.morphT = 1;
      morphSlider.setValue(1);
      state.displayA = matClone(state.A);
      state.displayAB = matMul(state.A, state.B);
      state.displayBA = matMul(state.B, state.A);
      matAInput.setMatrix(state.A);
      renderAll();
      emitChallengeUpdate();
    }

    function dragCompositeBA(colIdx: 0 | 1, p: Vec2): void {
      animator.cancel();
      const targetBA = matMul(state.B, state.A);
      const clampedX = clampVal(p[0], -5, 5);
      const clampedY = clampVal(p[1], -5, 5);
      targetBA[0][colIdx] = clampedX;
      targetBA[1][colIdx] = clampedY;
      const detA = determinant(state.A);
      const invA = Math.abs(detA) > 0.05 ? inverse(state.A, 1e-4) : null;
      if (invA) {
        const solvedB = matMul(targetBA, invA);
        state.B = [
          [clampVal(solvedB[0][0]), clampVal(solvedB[0][1])],
          [clampVal(solvedB[1][0]), clampVal(solvedB[1][1])],
        ];
        state.statusNote = '拖拽 (BA) 基向量：已反解更新矩阵 B，同步对比 AB 变化';
      } else {
        state.B[0][colIdx] = clampedX;
        state.B[1][colIdx] = clampedY;
        state.statusNote = '矩阵 A 接近奇异，改为直接更新矩阵 B 对应列';
      }
      state.morphT = 1;
      morphSlider.setValue(1);
      state.displayAB = matMul(state.A, state.B);
      state.displayBA = matMul(state.B, state.A);
      matBInput.setMatrix(state.B);
      renderAll();
      emitChallengeUpdate();
    }

    function renderScene(): void {
      const pal = scene.getPalette();
      scene.clear();

      if (state.showOriginalGrid) {
        scene.drawOriginalReferenceOverlay({
          showUnitSquare: state.showUnitSquare,
          showBasis: true,
          showNumbers: true,
          alpha: 0.9,
        });
      }

      if (state.viewMode === 'ab-ba') {
        const M1 = state.displayAB;
        const M2 = state.displayBA;

        scene.drawTransformedCoordinateSystem(M1, {
          step: 1,
          color: pal.primary,
          axisXColor: pal.axis,
          axisYColor: pal.axis,
          alpha: 0.44,
          showMinor: false,
          showAxes: true,
          showNumbers: true,
        });
        scene.drawTransformedCoordinateSystem(M2, {
          step: 1,
          color: pal.secondary,
          axisXColor: pal.secondary,
          axisYColor: pal.secondary,
          alpha: 0.34,
          showMinor: false,
          showAxes: true,
          showNumbers: false,
          dashed: true,
        });

        if (state.showUnitSquare) {
          const sqAB: Vec2[] = [
            [0, 0],
            [M1[0][0], M1[1][0]],
            [M1[0][0] + M1[0][1], M1[1][0] + M1[1][1]],
            [M1[0][1], M1[1][1]],
          ];
          const sqBA: Vec2[] = [
            [0, 0],
            [M2[0][0], M2[1][0]],
            [M2[0][0] + M2[0][1], M2[1][0] + M2[1][1]],
            [M2[0][1], M2[1][1]],
          ];
          scene.drawPolygon(sqAB, { fill: pal.surfacePos, stroke: pal.primary, width: 2.2, alpha: 0.65 });
          scene.drawPolygon(sqBA, { fill: pal.surfaceNeg, stroke: pal.secondary, width: 2.2, dashed: true, alpha: 0.55 });
        }

        const abE1: Vec2 = [M1[0][0], M1[1][0]];
        const abE2: Vec2 = [M1[0][1], M1[1][1]];
        const baE1: Vec2 = [M2[0][0], M2[1][0]];
        const baE2: Vec2 = [M2[0][1], M2[1][1]];

        scene.setHandles([
          {
            id: 'ba-e1',
            pos: baE1,
            color: pal.secondary,
            label: '(BA)e₁',
            onDrag: (p) => dragCompositeBA(0, p),
          },
          {
            id: 'ba-e2',
            pos: baE2,
            color: pal.accent,
            label: '(BA)e₂',
            onDrag: (p) => dragCompositeBA(1, p),
          },
          {
            id: 'ab-e1',
            pos: abE1,
            color: pal.primary,
            label: '(AB)e₁',
            onDrag: (p) => dragCompositeAB(0, p),
          },
          {
            id: 'ab-e2',
            pos: abE2,
            color: pal.positive,
            label: '(AB)e₂',
            onDrag: (p) => dragCompositeAB(1, p),
          },
        ]);

        scene.drawVector([0, 0], abE1, { color: pal.primary, width: 2.8, label: '(AB)e₁' });
        scene.drawVector([0, 0], abE2, { color: pal.positive, width: 2.8, label: '(AB)e₂' });
        scene.drawVector([0, 0], baE1, { color: pal.secondary, width: 2.6, dashed: true, label: '(BA)e₁' });
        scene.drawVector([0, 0], baE2, { color: pal.accent, width: 2.6, dashed: true, label: '(BA)e₂' });
        scene.drawHandles();

        scene.drawLegend([
          { label: 'AB (先B后A · 可拖拽)', color: pal.primary },
          { label: 'BA (先A后B · 可拖拽)', color: pal.secondary },
        ]);
        return;
      }

      const M = state.displayA;
      const te1: Vec2 = [M[0][0], M[1][0]];
      const te2: Vec2 = [M[0][1], M[1][1]];
      const detM = determinant(M);

      scene.setHandles([
        {
          id: 'te1',
          pos: te1,
          color: pal.accent,
          label: 'T(e₁)',
          onDrag: (p) => {
            animator.cancel();
            state.A[0][0] = clampVal(p[0], -4, 4);
            state.A[1][0] = clampVal(p[1], -4, 4);
            state.morphT = 1;
            morphSlider.setValue(1);
            state.displayA = matClone(state.A);
            state.displayAB = matMul(state.A, state.B);
            state.displayBA = matMul(state.B, state.A);
            state.statusNote = '';
            if (state.viewMode === 'elementary') {
              const decomp = computeElementaryDecomposition(state.A);
              state.elemStep = decomp.factors.length;
            }
            matAInput.setMatrix(state.A);
            renderAll();
            emitChallengeUpdate();
          },
        },
        {
          id: 'te2',
          pos: te2,
          color: pal.positive,
          label: 'T(e₂)',
          onDrag: (p) => {
            animator.cancel();
            state.A[0][1] = clampVal(p[0], -4, 4);
            state.A[1][1] = clampVal(p[1], -4, 4);
            state.morphT = 1;
            morphSlider.setValue(1);
            state.displayA = matClone(state.A);
            state.displayAB = matMul(state.A, state.B);
            state.displayBA = matMul(state.B, state.A);
            state.statusNote = '';
            if (state.viewMode === 'elementary') {
              const decomp = computeElementaryDecomposition(state.A);
              state.elemStep = decomp.factors.length;
            }
            matAInput.setMatrix(state.A);
            renderAll();
            emitChallengeUpdate();
          },
        },
      ]);

      scene.drawTransformedCoordinateSystem(M, {
        step: 1,
        color: detM < -1e-4 ? pal.accent : pal.primary,
        axisXColor: pal.axis,
        axisYColor: pal.axis,
        alpha: 0.48,
        showMinor: true,
        showAxes: true,
        showNumbers: true,
      });

      if (state.showUnitSquare) {
        scene.drawPolygon([[0, 0], te1, [te1[0] + te2[0], te1[1] + te2[1]], te2], {
          fill: detM >= 0 ? pal.surfacePos : pal.surfaceNeg,
          stroke: detM >= 0 ? pal.primary : pal.accent,
          width: 2.2,
          alpha: 0.72,
        });
      }

      scene.drawVector([0, 0], te1, { color: pal.accent, width: 3.2, label: 'T(e₁)' });
      scene.drawVector([0, 0], te2, { color: pal.positive, width: 3.2, label: 'T(e₂)' });
      scene.drawHandles();

      scene.drawLegend([
        { label: '原坐标系 I (虚线 e₁, e₂)', color: pal.textMuted },
        { label: 'T(e₁) = A[:,1]', color: pal.accent },
        { label: 'T(e₂) = A[:,2]', color: pal.positive },
        { label: detM >= 0 ? `定向保持 (det=${fmtNum(detM)})` : `定向翻转 (det=${fmtNum(detM)})`, color: detM >= 0 ? pal.primary : pal.accent },
      ]);
    }

    function renderMathPanel(): void {
      const detA = determinant(state.A);
      const rk = rank(state.A, 1e-6);
      const invA = inverse(state.A, 1e-6);

      let extraHtml = '';
      if (state.viewMode === 'ab-ba') {
        const AB = matMul(state.A, state.B);
        const BA = matMul(state.B, state.A);
        const eq = matMaxAbsDiff(AB, BA) < 1e-4;
        extraHtml = `
          <div class="la-badge ${eq ? 'la-badge-ok' : 'la-badge-warn'}">${eq ? 'AB = BA (可交换)' : 'AB ≠ BA (矩阵乘法一般不可交换)'}</div>
          <div class="la-math-block">${mathToHtml(`AB = ${matToLatex(state.A)}${matToLatex(state.B)} = ${matToLatex(AB)}`, true)}</div>
          <div class="la-math-block">${mathToHtml(`BA = ${matToLatex(state.B)}${matToLatex(state.A)} = ${matToLatex(BA)}`, true)}</div>
        `;
      } else if (state.viewMode === 'elementary') {
        const decomp = computeElementaryDecomposition(state.A);
        const m = decomp.factors.length;
        const factorList =
          m > 0
            ? decomp.factors.map((f) => matToLatex(f.matrix)).join(' ')
            : matToLatex(matIdentity(2));
        const suffix = decomp.fullRank ? '' : `\\,${matToLatex(decomp.rrefU)}`;
        const activeFactor =
          state.elemStep > 0 && state.elemStep <= m
            ? decomp.factors[m - state.elemStep]
            : null;
        extraHtml = `
          <div class="la-badge ${decomp.fullRank ? 'la-badge-ok' : 'la-badge-warn'}">
            初等分解步骤 ${state.elemStep} / ${m}${activeFactor ? `：${activeFactor.label}` : ''}
          </div>
          <div class="la-math-block">${mathToHtml(`A = ${factorList}${suffix}`, true)}</div>
        `;
      } else {
        const invLatex = invA
          ? `A^{-1} = ${matToLatex(invA)}`
          : `\\text{det}(A) = 0 \\implies A \\text{ 不可逆 (Rank}=${rk}\\text{)}`;
        extraHtml = `
          <div class="la-math-block">${mathToHtml(invLatex, true)}</div>
        `;
      }

      const noteHtml = state.statusNote
        ? `<div class="la-status-note">${state.statusNote}</div>`
        : '';

      ctx.mathHost.innerHTML = `
        <div class="la-math-section">
          <h4>矩阵变换与代数性质</h4>
          <div class="la-math-block">${mathToHtml(`A = ${matToLatex(state.A)},\\quad \\det(A) = ${fmtNum(detA)},\\quad \\operatorname{rank}(A) = ${rk}`, true)}</div>
          ${noteHtml}
          ${extraHtml}
        </div>
      `;
    }

    function renderAll(): void {
      renderScene();
      renderMathPanel();
    }

    syncVisibility();
    renderAll();

    return {
      applyPreset(presetId: string) {
        animator.cancel();
        state.statusNote = '';
        if (presetId === 'rot-90') {
          state.viewMode = 'single';
          state.A = [
            [0, -1],
            [1, 0],
          ];
        } else if (presetId === 'horiz-shear') {
          state.viewMode = 'single';
          state.A = [
            [1, 1.5],
            [0, 1],
          ];
        } else if (presetId === 'non-commute') {
          state.A = [
            [0, -1],
            [1, 0],
          ];
          state.B = [
            [1, 1.5],
            [0, 1],
          ];
          matAInput.setMatrix(state.A);
          matBInput.setMatrix(state.B);
          modeSeg.setValue('ab-ba');
          playABvsBA();
          emitChallengeUpdate();
          return;
        } else if (presetId === 'line-proj') {
          state.viewMode = 'single';
          state.A = [
            [0.8, 0.4],
            [0.4, 0.2],
          ];
        }
        modeSeg.setValue(state.viewMode);
        syncVisibility();
        matAInput.setMatrix(state.A);
        matBInput.setMatrix(state.B);
        state.displayAB = matMul(state.A, state.B);
        state.displayBA = matMul(state.B, state.A);
        state.morphT = 1;
        morphSlider.setValue(1);
        renderAll();
        animateMatrix(matIdentity(2), state.A, 700, undefined, [0, 1]);
        emitChallengeUpdate();
      },

      startChallenge(challengeId: string | null) {
        animator.cancel();
        state.activeChallengeId = challengeId;
        state.viewMode = 'single';
        modeSeg.setValue('single');
        syncVisibility();
        state.statusNote = '';
        if (challengeId === 'match-rot90') {
          state.A = matIdentity(2);
        } else if (challengeId === 'build-shear') {
          state.A = matIdentity(2);
        } else if (challengeId === 'involution') {
          state.A = [
            [1.5, 0],
            [0, 1],
          ];
        }
        state.morphT = 1;
        morphSlider.setValue(1);
        state.displayA = matClone(state.A);
        matAInput.setMatrix(state.A);
        renderAll();
        emitChallengeUpdate();
      },

      getChallengeValidation() {
        return validateChallenge(state.activeChallengeId);
      },

      getShareState(): ChapterShareState {
        return {
          viewMode: state.viewMode,
          A: matClone(state.A),
          B: matClone(state.B),
          morphT: state.morphT,
          showOriginalGrid: state.showOriginalGrid,
          showUnitSquare: state.showUnitSquare,
          elemStep: state.elemStep,
        };
      },

      applyShareState(raw: ChapterShareState): void {
        if (!raw || typeof raw !== 'object') return;
        animator.cancel();
        state.viewMode = asEnum(
          raw.viewMode,
          ['single', 'ab-ba', 'elementary'] as const,
          state.viewMode
        );
        state.A = asMatrix(raw.A, 2, 2, state.A, -6, 6);
        state.B = asMatrix(raw.B, 2, 2, state.B, -6, 6);
        state.morphT = asFiniteNumber(raw.morphT, state.morphT, 0, 1);
        state.showOriginalGrid = asBoolean(raw.showOriginalGrid, state.showOriginalGrid);
        state.showUnitSquare = asBoolean(raw.showUnitSquare, state.showUnitSquare);
        state.statusNote = '';

        const decomp = computeElementaryDecomposition(state.A);
        const clampedFallbackStep = Math.max(0, Math.min(decomp.factors.length, state.elemStep));
        state.elemStep = asInt(raw.elemStep, clampedFallbackStep, 0, decomp.factors.length);

        const I = matIdentity(2);
        const AB = matMul(state.A, state.B);
        const BA = matMul(state.B, state.A);
        if (state.viewMode === 'elementary') {
          state.displayA = elemPartialProduct(decomp.factors, decomp.rrefU, state.elemStep);
          state.displayAB = AB;
          state.displayBA = BA;
        } else if (state.viewMode === 'ab-ba') {
          state.displayA = lerpMat(I, state.A, state.morphT);
          state.displayAB = lerpMat(I, AB, state.morphT);
          state.displayBA = lerpMat(I, BA, state.morphT);
        } else {
          state.displayA = lerpMat(I, state.A, state.morphT);
          state.displayAB = AB;
          state.displayBA = BA;
        }

        modeSeg.setValue(state.viewMode);
        morphSlider.setValue(state.morphT);
        toggleOrigGrid.setChecked(state.showOriginalGrid);
        toggleUnitSquare.setChecked(state.showUnitSquare);
        matAInput.setMatrix(state.A);
        matBInput.setMatrix(state.B);
        syncVisibility();
        renderAll();
        emitChallengeUpdate();
      },

      setTheme(nextTheme: ThemeMode) {
        theme = nextTheme;
        scene.setTheme(nextTheme);
        renderScene();
      },

      exportPNG(filename = 'ch2-matrices.png') {
        scene.exportPNG(filename);
      },

      resize() {
        scene.resize();
        renderScene();
      },

      playDemo() {
        if (state.viewMode === 'ab-ba') {
          playABvsBA();
        } else if (state.viewMode === 'elementary') {
          playElementarySequence();
        } else {
          state.morphT = 1;
          morphSlider.setValue(1);
          animateMatrix(matIdentity(2), state.A, 1100, undefined, [0, 1]);
        }
      },

      destroy() {
        animator.destroy();
        scene.destroy();
        ctx.controlsHost.innerHTML = '';
        ctx.mathHost.innerHTML = '';
        ctx.canvasHost.innerHTML = '';
      },
    };
  },
};
