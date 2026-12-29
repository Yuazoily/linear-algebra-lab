import {
  cross3,
  fourSubspaces,
  matClone,
  norm,
  normalize,
  rrefWithSteps,
  solveLinearSystem,
  vecScale,
  vecSub,
} from '../core/linalg';
import {
  asBoolean,
  asInt,
  asMatrix,
  asNumberVector,
} from '../core/share';
import type {
  ChallengeValidation,
  ChapterInstance,
  ChapterModule,
  ChapterMountContext,
  ChapterShareState,
  Mat,
  RrefResult,
  ThemeMode,
  Vec2,
  Vec3,
  VecN,
} from '../core/types';
import { Animator } from '../engine/animator';
import { Camera3DScene, type DragHandle3D } from '../engine/camera3d';
import { Canvas2DScene, type DragHandle2D } from '../engine/canvas2d';
import { augMatToLatex, mathToHtml, matToLatex, vecToLatex } from '../ui/katex';

interface Ch4State {
  dim: 2 | 3;
  A: Mat;
  b: VecN;
  stepIndex: number;
  showSubspaces: boolean;
  showPlanesOrLines: boolean;
  activeChallengeId: string | null;
}

function clampCoord(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(v * 20) / 20));
}

function planeBasisFromNormal(n: Vec3): { u: Vec3; v: Vec3 } | null {
  const len = norm(n);
  if (len < 1e-7) return null;
  const nHat = vecScale(n, 1 / len) as Vec3;
  const helper: Vec3 = Math.abs(nHat[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0];
  const u = normalize(cross3(nHat, helper)) as Vec3;
  const v = normalize(cross3(nHat, u)) as Vec3;
  return { u, v };
}

function basisListToLatex(vecs: VecN[]): string {
  if (vecs.length === 0) return '\\{\\mathbf{0}\\}';
  return `\\operatorname{Span}\\left\\{ ${vecs.map((v) => vecToLatex(v)).join(',\\; ')} \\right\\}`;
}

export const ch4Systems: ChapterModule = {
  id: 'ch4',
  number: 4,
  title: '线性方程组与四基本子空间',
  shortTitle: '方程组',
  titleEn: 'Linear Systems & Four Fundamental Subspaces',
  subtitle: '分步播放高斯-约旦消元 (RREF)，联动 2D/3D 解集几何形态、秩-零度定理与四基本子空间。',
  tags: ['RREF 消元', '解空间', '列空间/零空间', '秩-零度定理'],
  intuition: {
    headline: '解 Ax = b，就是在列空间里找“拼出 b 的配方 x”',
    formula: '\\operatorname{rank}(A) + \\operatorname{nullity}(A) = n',
    summary: '行视角是找直线/平面的交点；列视角是用矩阵各列线性组合凑出目标向量 b。消元不改变解集，只是把方程整理到一眼能读答案。',
    keyPoints: [
      { title: '有解的充要条件', body: 'b 必须落在列空间 C(A) 内，等价于 rank(A) = rank([A|b])。' },
      { title: '通解 = 特解 + 零空间', body: '齐次方程 Ax = 0 的所有解构成零空间 N(A)，决定解集是一点、一条线还是一个面。' },
      { title: '四基本子空间正交关系', body: '行空间 ⊥ 零空间（在 Rⁿ 中），列空间 ⊥ 左零空间（在 Rᵐ 中）。' },
    ],
  },
  presets: [
    {
      id: 'unique-3d',
      label: '3×3 唯一交点',
      description: '三个线性无关的平面在三维空间中交于唯一一点 (1, 2, -1)。',
    },
    {
      id: 'infinite-line-3d',
      label: '3×3 无穷解直线',
      description: 'Rank = 2 的相容方程组，解集是一条穿过特解、沿着零空间方向的直线。',
    },
    {
      id: 'inconsistent-parallel',
      label: '无解平行系统',
      description: 'b 不在列空间 C(A) 中，消元出现 0 = c ≠ 0 的矛盾行，平面无公共交点。',
    },
    {
      id: 'rank1-nullplane',
      label: '秩-1 平面零空间',
      description: 'Rank = 1 时零空间 N(A) 扩展为二维平面，Rank + Nullity = 3。',
    },
  ],
  challenges: [
    {
      id: 'make-consistent',
      title: '把右侧向量 b 拉回列空间',
      prompt: '当前方程组 Ax = b 无解。请修改向量 b，使其落入列空间 C(A) 从而让方程组有解。',
      hint: 'A 的两列均与 [1, 2]^T 共线，因此 b₂ 必须等于 2·b₁（例如 b = [2, 4]）。',
    },
    {
      id: 'nullspace-dim-1',
      title: '构造 1 维零空间 (Nullity = 1)',
      prompt: '修改矩阵 A，使零空间维数 dim N(A) = 1（即产生 1 个自由变量，无穷多解方向）。',
      hint: '在 2×2 中让第二行成为第一行的倍数（例如 [[1, -2], [2, -4]]），Rank 降为 1 即可。',
    },
    {
      id: 'unique-2-1',
      title: '锁定唯一解 x* = (2, 1)',
      prompt: '在 2D 模式下调整 A 与 b，使方程组 Ax = b 的唯一解精确落在 (2, 1)（误差 <= 0.12）。',
      hint: '若保持 A = I，只需令 b = [2, 1]；也可以构造任意可逆 A 并令 b = A·[2, 1]^T。',
    },
  ],

  mount(ctx: ChapterMountContext): ChapterInstance {
    let theme: ThemeMode = ctx.theme;
    const animator = new Animator();

    const state: Ch4State = {
      dim: 3,
      A: [
        [1, 1, 1],
        [2, -1, 1],
        [1, 2, -1],
      ],
      b: [2, -1, 6],
      stepIndex: 0,
      showSubspaces: true,
      showPlanesOrLines: true,
      activeChallengeId: null,
    };

    let rrefRes: RrefResult = rrefWithSteps(state.A, state.b, 1e-6);
    let scene2d: Canvas2DScene | null = null;
    let scene3d: Camera3DScene | null = null;

    ctx.controlsHost.innerHTML = '';
    ctx.mathHost.innerHTML = '';

    const dimSec = ctx.ui.createSection(ctx.controlsHost, '系统规模与图层');
    const dimSeg = ctx.ui.createSegmentedControl(dimSec, {
      label: '方程组维度',
      options: [
        { value: '2', label: '2×2 (2D)' },
        { value: '3', label: '3×3 (3D)' },
      ],
      value: String(state.dim),
      onChange: (val) => {
        const nextDim = val === '2' ? 2 : 3;
        if (nextDim !== state.dim) {
          animator.cancel();
          state.dim = nextDim;
          if (nextDim === 2) {
            state.A = [
              [2, 1],
              [1, -1],
            ];
            state.b = [4, 1];
          } else {
            state.A = [
              [1, 1, 1],
              [2, -1, 1],
              [1, 2, -1],
            ];
            state.b = [2, -1, 6];
          }
          recomputeRref(true);
          rebuildScene();
          syncInputs();
          renderAll();
          emitChallengeUpdate();
        }
      },
    });

    const toggleEquations = ctx.ui.createToggle(dimSec, {
      label: '显示方程直线/平面与解集',
      checked: state.showPlanesOrLines,
      onChange: (c) => {
        state.showPlanesOrLines = c;
        renderScene();
      },
    });

    const toggleSubspaces = ctx.ui.createToggle(dimSec, {
      label: '叠加列空间 C(A) 与零空间 N(A)',
      checked: state.showSubspaces,
      onChange: (c) => {
        state.showSubspaces = c;
        renderScene();
      },
    });

    const resetCamBtnGroup = ctx.ui.createButtonGroup(dimSec, [
      {
        id: 'reset-cam-ch4',
        label: '重置 3D 视角',
        variant: 'ghost',
        onClick: () => {
          scene3d?.resetView();
          renderScene();
        },
      },
    ]);

    const sysSec = ctx.ui.createSection(ctx.controlsHost, '系数矩阵 A 与右端项 b');
    const matAInput = ctx.ui.createMatrixInput(sysSec, {
      label: '矩阵 A',
      matrix: state.A,
      min: -6,
      max: 6,
      step: 0.5,
      onChange: (M) => {
        animator.cancel();
        state.A = matClone(M);
        recomputeRref(true);
        renderAll();
        emitChallengeUpdate();
      },
    });

    const vecBInput = ctx.ui.createVectorInput(sysSec, {
      label: '向量 b',
      vector: state.b,
      min: -8,
      max: 8,
      step: 0.5,
      onChange: (v) => {
        animator.cancel();
        state.b = [...v];
        recomputeRref(true);
        renderAll();
        emitChallengeUpdate();
      },
    });

    const rrefSec = ctx.ui.createSection(ctx.controlsHost, '高斯-约旦消元播放器 (RREF)');
    ctx.ui.createButtonGroup(rrefSec, [
      {
        id: 'rref-reset',
        label: '重置',
        variant: 'ghost',
        onClick: () => {
          animator.cancel();
          state.stepIndex = 0;
          renderAll();
        },
      },
      {
        id: 'rref-prev',
        label: '上一步',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          state.stepIndex = Math.max(0, state.stepIndex - 1);
          renderAll();
        },
      },
      {
        id: 'rref-next',
        label: '下一步',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          state.stepIndex = Math.min(rrefRes.steps.length - 1, state.stepIndex + 1);
          renderAll();
        },
      },
      {
        id: 'rref-play',
        label: '播放消元',
        variant: 'primary',
        onClick: () => playRrefSteps(),
      },
    ]);

    function recomputeRref(jumpToFinal = false): void {
      rrefRes = rrefWithSteps(state.A, state.b, 1e-6);
      state.stepIndex = jumpToFinal
        ? Math.max(0, rrefRes.steps.length - 1)
        : Math.min(state.stepIndex, Math.max(0, rrefRes.steps.length - 1));
    }

    function playRrefSteps(): void {
      animator.cancel();
      const total = rrefRes.steps.length;
      if (total <= 1) {
        state.stepIndex = 0;
        renderAll();
        return;
      }

      const advance = (idx: number) => {
        state.stepIndex = idx;
        renderAll();
        if (idx >= total - 1) return;
        animator.tween(
          750,
          () => {},
          () => advance(idx + 1)
        );
      };

      advance(0);
    }

    function syncInputs(): void {
      dimSeg.setValue(String(state.dim));
      toggleEquations.setChecked(state.showPlanesOrLines);
      toggleSubspaces.setChecked(state.showSubspaces);
      resetCamBtnGroup.root.style.display = state.dim === 3 ? '' : 'none';
      matAInput.setMatrix(state.A);
      vecBInput.setVector(state.b);
    }

    function validateChallenge(challengeId: string | null): ChallengeValidation | null {
      if (!challengeId) return null;
      const sol = solveLinearSystem(state.A, state.b, 1e-2);
      const sub = fourSubspaces(state.A, 1e-2);

      if (challengeId === 'make-consistent') {
        const passed = sol.consistent;
        return {
          passed,
          progress: passed ? 1 : 0.2,
          feedback: passed
            ? '方程组已相容！b 成功落入列空间 C(A) 中，消元不再出现矛盾行。'
            : '当前仍为无解系统（b ∉ C(A)），请调整向量 b 使增广列不再产生 0 = 非零行。',
        };
      }

      if (challengeId === 'nullspace-dim-1') {
        const nullity = sub.nullSpace.length;
        const passed = nullity === 1;
        return {
          passed,
          progress: passed ? 1 : nullity === 0 ? 0.25 : 0.5,
          feedback: passed
            ? `达成目标！Rank(A) = ${sub.rank}，dim N(A) = 1（恰好 1 个自由变量）。`
            : `当前 dim N(A) = ${nullity}（Rank = ${sub.rank}），请调整 A 使零空间维数为 1。`,
        };
      }

      if (challengeId === 'unique-2-1') {
        if (state.dim !== 2) {
          return {
            passed: false,
            progress: 0,
            feedback: '请切换至 2×2 (2D) 模式，使唯一解落在 (2, 1)。',
          };
        }
        if (sol.solutionType !== 'unique' || !sol.particular) {
          return {
            passed: false,
            progress: 0.2,
            feedback: `当前系统${sol.consistent ? '有无穷多解' : '无解'}，请先使 A 可逆（Rank = 2）。`,
          };
        }
        const p2: Vec2 = [sol.particular[0], sol.particular[1]];
        const dist = norm(vecSub(p2, [2, 1]));
        const passed = dist <= 0.12;
        return {
          passed,
          progress: Math.max(0, Math.min(1, 1 - dist / 4)),
          feedback: passed
            ? `精准锁定！唯一解 x* = (${p2[0].toFixed(2)}, ${p2[1].toFixed(2)}) ≈ (2, 1)。`
            : `当前唯一解为 (${p2[0].toFixed(2)}, ${p2[1].toFixed(2)})，距 (2, 1) 还差 ${dist.toFixed(2)}。`,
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

    function rebuildScene(): void {
      if (scene2d) {
        scene2d.destroy();
        scene2d = null;
      }
      if (scene3d) {
        scene3d.destroy();
        scene3d = null;
      }
      if (state.dim === 2) {
        scene2d = new Canvas2DScene(ctx.canvasHost, {
          theme,
          scale: 52,
          onViewChange: () => renderScene(),
        });
      } else {
        scene3d = new Camera3DScene(ctx.canvasHost, {
          theme,
          yaw: Math.PI * 0.16,
          pitch: 0.38,
          distance: 15.5,
          target: [0, 0, 1.2],
          onViewChange: () => renderScene(),
        });
      }
    }

    function renderScene(): void {
      const sol = solveLinearSystem(state.A, state.b, 1e-4);
      const sub = fourSubspaces(state.A, 1e-4);

      if (state.dim === 2 && scene2d) {
        const pal = scene2d.getPalette();
        const handles2d: DragHandle2D[] = [];
        scene2d.clear();
        scene2d.drawGrid();

        const eqColors = [pal.primary, pal.positive];
        if (state.showPlanesOrLines) {
          for (let i = 0; i < 2; i++) {
            const a0 = state.A[i][0];
            const a1 = state.A[i][1];
            const bi = state.b[i];
            const denom = a0 * a0 + a1 * a1;
            if (denom > 1e-8) {
              const pt: Vec2 = [(a0 * bi) / denom, (a1 * bi) / denom];
              const dir: Vec2 = [-a1, a0];
              scene2d.drawInfiniteLine(pt, dir, {
                color: eqColors[i],
                width: 2.4,
                alpha: 0.9,
              });
            }
          }

          if (sol.solutionType === 'unique' && sol.particular) {
            const xStar: Vec2 = [sol.particular[0], sol.particular[1]];
            scene2d.drawPoint(xStar, {
              radius: 7,
              color: pal.secondary,
              stroke: pal.text,
              label: `x* (${xStar[0].toFixed(2)}, ${xStar[1].toFixed(2)})`,
            });
            handles2d.push({
              id: 'xstar',
              pos: xStar,
              radius: 16,
              color: pal.secondary,
              label: `x* (${xStar[0].toFixed(2)}, ${xStar[1].toFixed(2)})`,
              onDrag: (p) => {
                animator.cancel();
                const px = clampCoord(p[0], -6, 6);
                const py = clampCoord(p[1], -6, 6);
                state.b[0] = clampCoord(state.A[0][0] * px + state.A[0][1] * py, -8, 8);
                state.b[1] = clampCoord(state.A[1][0] * px + state.A[1][1] * py, -8, 8);
                recomputeRref(true);
                vecBInput.setVector(state.b);
                renderAll();
                emitChallengeUpdate();
              },
            });
          } else if (sol.solutionType === 'infinite' && sol.particular) {
            const xp: Vec2 = [sol.particular[0], sol.particular[1]];
            if (sol.nullSpaceBasis.length === 1) {
              const d: Vec2 = [sol.nullSpaceBasis[0][0], sol.nullSpaceBasis[0][1]];
              scene2d.drawInfiniteLine(xp, d, {
                color: pal.secondary,
                width: 4,
                dashed: true,
                alpha: 0.95,
              });
            }
            scene2d.drawPoint(xp, {
              radius: 6,
              color: pal.secondary,
              label: '特解 xₚ',
            });
            handles2d.push({
              id: 'xp',
              pos: xp,
              radius: 16,
              color: pal.secondary,
              label: '特解 xₚ',
              onDrag: (p) => {
                animator.cancel();
                const px = clampCoord(p[0], -6, 6);
                const py = clampCoord(p[1], -6, 6);
                state.b[0] = clampCoord(state.A[0][0] * px + state.A[0][1] * py, -8, 8);
                state.b[1] = clampCoord(state.A[1][0] * px + state.A[1][1] * py, -8, 8);
                recomputeRref(true);
                vecBInput.setVector(state.b);
                renderAll();
                emitChallengeUpdate();
              },
            });
          }
        }

        if (state.showSubspaces) {
          const col1: Vec2 = [state.A[0][0], state.A[1][0]];
          const col2: Vec2 = [state.A[0][1], state.A[1][1]];
          const b2: Vec2 = [state.b[0], state.b[1]];
          handles2d.push(
            {
              id: 'a1',
              pos: col1,
              color: pal.accent,
              label: 'a₁',
              onDrag: (p) => {
                animator.cancel();
                state.A[0][0] = clampCoord(p[0], -6, 6);
                state.A[1][0] = clampCoord(p[1], -6, 6);
                recomputeRref(true);
                matAInput.setMatrix(state.A);
                renderAll();
                emitChallengeUpdate();
              },
            },
            {
              id: 'a2',
              pos: col2,
              color: pal.positive,
              label: 'a₂',
              onDrag: (p) => {
                animator.cancel();
                state.A[0][1] = clampCoord(p[0], -6, 6);
                state.A[1][1] = clampCoord(p[1], -6, 6);
                recomputeRref(true);
                matAInput.setMatrix(state.A);
                renderAll();
                emitChallengeUpdate();
              },
            },
            {
              id: 'b',
              pos: b2,
              color: sol.consistent ? pal.primary : pal.accent,
              label: 'b',
              onDrag: (p) => {
                animator.cancel();
                state.b[0] = clampCoord(p[0], -8, 8);
                state.b[1] = clampCoord(p[1], -8, 8);
                recomputeRref(true);
                vecBInput.setVector(state.b);
                renderAll();
                emitChallengeUpdate();
              },
            }
          );
          scene2d.drawVector([0, 0], col1, { color: pal.accent, width: 2.2, dashed: true, label: 'a₁', alpha: 0.85 });
          scene2d.drawVector([0, 0], col2, { color: pal.positive, width: 2.2, dashed: true, label: 'a₂', alpha: 0.85 });
          scene2d.drawVector([0, 0], b2, {
            color: sol.consistent ? pal.primary : pal.accent,
            width: 2.6,
            label: 'b',
          });

          if (sub.nullSpace.length === 1) {
            const nDir: Vec2 = [sub.nullSpace[0][0], sub.nullSpace[0][1]];
            scene2d.drawInfiniteLine([0, 0], nDir, {
              color: pal.accent,
              width: 2,
              dashed: true,
              alpha: 0.7,
            });
          }
        }

        scene2d.setHandles(handles2d);
        if (handles2d.length > 0) {
          scene2d.drawHandles();
        }

        scene2d.drawLegend([
          { label: '方程1 / 方程2 直线', color: pal.primary },
          {
            label:
              sol.solutionType === 'unique'
                ? '唯一交点 x* (可拖拽)'
                : sol.solutionType === 'infinite'
                  ? '无穷多解集 xₚ (可拖拽)'
                  : '无解 (平行/矛盾)',
            color: sol.consistent ? pal.secondary : pal.accent,
          },
          { label: '列向量 a₁, a₂ & 向量 b (可拖拽)', color: pal.purple },
        ]);
      } else if (state.dim === 3 && scene3d) {
        const pal = scene3d.getPalette();
        const handles3d: DragHandle3D[] = [];
        scene3d.clear();
        scene3d.drawGridPlane3D(4, 0);
        scene3d.drawAxes3D(4);

        const planeFills = [
          'rgba(56, 189, 248, 0.24)',
          'rgba(52, 211, 153, 0.24)',
          'rgba(251, 191, 36, 0.22)',
        ];
        const planeStrokes = [pal.primary, pal.positive, pal.secondary];
        const anchorPt: Vec3 | null =
          sol.particular && sol.particular.length >= 3
            ? [
                clampCoord(sol.particular[0], -2.5, 2.5),
                clampCoord(sol.particular[1], -2.5, 2.5),
                clampCoord(sol.particular[2], -2.5, 2.5),
              ]
            : null;

        if (state.showPlanesOrLines) {
          for (let i = 0; i < 3; i++) {
            const nVec: Vec3 = [state.A[i][0], state.A[i][1], state.A[i][2]];
            const basis = planeBasisFromNormal(nVec);
            if (basis) {
              const nSq = nVec[0] * nVec[0] + nVec[1] * nVec[1] + nVec[2] * nVec[2];
              let origin = vecScale(nVec, state.b[i] / nSq) as Vec3;
              if (anchorPt && Math.abs(nVec[0] * anchorPt[0] + nVec[1] * anchorPt[1] + nVec[2] * anchorPt[2] - state.b[i]) < 0.05) {
                origin = anchorPt;
              } else if (anchorPt) {
                const dist = (nVec[0] * anchorPt[0] + nVec[1] * anchorPt[1] + nVec[2] * anchorPt[2] - state.b[i]) / nSq;
                origin = [
                  anchorPt[0] - nVec[0] * dist,
                  anchorPt[1] - nVec[1] * dist,
                  anchorPt[2] - nVec[2] * dist,
                ];
              }
              scene3d.drawPlaneSpan3D(basis.u, basis.v, {
                origin,
                scale: 2.2,
                fill: planeFills[i],
                stroke: planeStrokes[i],
                alpha: 0.42,
                showGrid: true,
              });
            }
          }

          if (sol.solutionType === 'unique' && sol.particular) {
            const p3: Vec3 = [sol.particular[0], sol.particular[1], sol.particular[2]];
            scene3d.drawPoint3D(p3, {
              radius: 13,
              color: 'rgba(247, 183, 49, 0.28)',
            });
            handles3d.push({
              id: 'xstar',
              pos: p3,
              radiusPx: 22,
              color: pal.secondary,
              label: `x* (${p3[0].toFixed(2)}, ${p3[1].toFixed(2)}, ${p3[2].toFixed(2)})`,
              onDrag: (p) => {
                animator.cancel();
                const tx = clampCoord(p[0], -3.5, 3.5);
                const ty = clampCoord(p[1], -3.5, 3.5);
                const tz = clampCoord(p[2], -3.5, 3.5);
                for (let r = 0; r < 3; r++) {
                  state.b[r] = clampCoord(
                    state.A[r][0] * tx + state.A[r][1] * ty + state.A[r][2] * tz,
                    -8,
                    8
                  );
                }
                recomputeRref(true);
                vecBInput.setVector(state.b);
                renderAll();
                emitChallengeUpdate();
              },
            });
          } else if (sol.solutionType === 'infinite' && sol.particular) {
            const xp: Vec3 = [sol.particular[0], sol.particular[1], sol.particular[2]];
            if (sol.nullSpaceBasis.length === 1) {
              const d = normalize(sol.nullSpaceBasis[0]) as Vec3;
              scene3d.drawLine3D(
                [xp[0] - d[0] * 3.5, xp[1] - d[1] * 3.5, xp[2] - d[2] * 3.5],
                [xp[0] + d[0] * 3.5, xp[1] + d[1] * 3.5, xp[2] + d[2] * 3.5],
                { color: pal.secondary, width: 3.4 }
              );
            } else if (sol.nullSpaceBasis.length === 2) {
              scene3d.drawPlaneSpan3D(
                sol.nullSpaceBasis[0] as Vec3,
                sol.nullSpaceBasis[1] as Vec3,
                {
                  origin: xp,
                  scale: 2.6,
                  fill: pal.surfacePos,
                  stroke: pal.secondary,
                  alpha: 0.55,
                }
              );
            }
            scene3d.drawPoint3D(xp, {
              radius: 13,
              color: 'rgba(247, 183, 49, 0.25)',
            });
            handles3d.push({
              id: 'xp',
              pos: xp,
              radiusPx: 22,
              color: pal.secondary,
              label: '特解 xₚ',
              onDrag: (p) => {
                animator.cancel();
                const tx = clampCoord(p[0], -3.5, 3.5);
                const ty = clampCoord(p[1], -3.5, 3.5);
                const tz = clampCoord(p[2], -3.5, 3.5);
                for (let r = 0; r < 3; r++) {
                  state.b[r] = clampCoord(
                    state.A[r][0] * tx + state.A[r][1] * ty + state.A[r][2] * tz,
                    -8,
                    8
                  );
                }
                recomputeRref(true);
                vecBInput.setVector(state.b);
                renderAll();
                emitChallengeUpdate();
              },
            });
          }
        }

        if (state.showSubspaces) {
          const c0: Vec3 = [state.A[0][0], state.A[1][0], state.A[2][0]];
          const c1: Vec3 = [state.A[0][1], state.A[1][1], state.A[2][1]];
          const c2: Vec3 = [state.A[0][2], state.A[1][2], state.A[2][2]];
          const b3: Vec3 = [state.b[0], state.b[1], state.b[2]];

          handles3d.push(
            {
              id: 'a1',
              pos: c0,
              color: pal.accent,
              label: 'a₁',
              onDrag: (p) => {
                animator.cancel();
                state.A[0][0] = clampCoord(p[0], -6, 6);
                state.A[1][0] = clampCoord(p[1], -6, 6);
                state.A[2][0] = clampCoord(p[2], -6, 6);
                recomputeRref(true);
                matAInput.setMatrix(state.A);
                renderAll();
                emitChallengeUpdate();
              },
            },
            {
              id: 'a2',
              pos: c1,
              color: pal.positive,
              label: 'a₂',
              onDrag: (p) => {
                animator.cancel();
                state.A[0][1] = clampCoord(p[0], -6, 6);
                state.A[1][1] = clampCoord(p[1], -6, 6);
                state.A[2][1] = clampCoord(p[2], -6, 6);
                recomputeRref(true);
                matAInput.setMatrix(state.A);
                renderAll();
                emitChallengeUpdate();
              },
            },
            {
              id: 'a3',
              pos: c2,
              color: pal.purple,
              label: 'a₃',
              onDrag: (p) => {
                animator.cancel();
                state.A[0][2] = clampCoord(p[0], -6, 6);
                state.A[1][2] = clampCoord(p[1], -6, 6);
                state.A[2][2] = clampCoord(p[2], -6, 6);
                recomputeRref(true);
                matAInput.setMatrix(state.A);
                renderAll();
                emitChallengeUpdate();
              },
            },
            {
              id: 'b',
              pos: b3,
              color: sol.consistent ? pal.primary : pal.accent,
              label: 'b',
              onDrag: (p) => {
                animator.cancel();
                state.b[0] = clampCoord(p[0], -8, 8);
                state.b[1] = clampCoord(p[1], -8, 8);
                state.b[2] = clampCoord(p[2], -8, 8);
                recomputeRref(true);
                vecBInput.setVector(state.b);
                renderAll();
                emitChallengeUpdate();
              },
            }
          );

          if (sub.colSpace.length === 2) {
            scene3d.drawPlaneSpan3D(sub.colSpace[0] as Vec3, sub.colSpace[1] as Vec3, {
              scale: 2.4,
              fill: pal.surfacePos,
              stroke: pal.primary,
              alpha: 0.25,
            });
          } else if (sub.colSpace.length === 1) {
            const d = normalize(sub.colSpace[0]) as Vec3;
            scene3d.drawLine3D(vecScale(d, -3.5) as Vec3, vecScale(d, 3.5) as Vec3, {
              color: pal.primary,
              width: 2.4,
              dashed: true,
            });
          }

          if (sub.nullSpace.length === 1) {
            const d = normalize(sub.nullSpace[0]) as Vec3;
            scene3d.drawLine3D(vecScale(d, -3.5) as Vec3, vecScale(d, 3.5) as Vec3, {
              color: pal.accent,
              width: 2.6,
              dashed: true,
            });
          } else if (sub.nullSpace.length === 2) {
            scene3d.drawPlaneSpan3D(sub.nullSpace[0] as Vec3, sub.nullSpace[1] as Vec3, {
              scale: 2.4,
              fill: pal.surfaceNeg,
              stroke: pal.accent,
              alpha: 0.28,
            });
          }

          scene3d.drawVector3D([0, 0, 0], c0, { color: pal.accent, width: 2.2, alpha: 0.85 });
          scene3d.drawVector3D([0, 0, 0], c1, { color: pal.positive, width: 2.2, alpha: 0.85 });
          scene3d.drawVector3D([0, 0, 0], c2, { color: pal.purple, width: 2.2, alpha: 0.85 });
          scene3d.drawVector3D([0, 0, 0], b3, {
            color: sol.consistent ? pal.primary : pal.accent,
            width: 2.8,
          });
        }

        scene3d.setHandles(handles3d);
        if (handles3d.length > 0) {
          scene3d.drawHandles();
        }

        scene3d.render();
      }
    }

    function renderMathPanel(): void {
      const sol = solveLinearSystem(state.A, state.b, 1e-4);
      const sub = fourSubspaces(state.A, 1e-4);
      const n = state.dim;
      const nullity = sub.nullSpace.length;

      const clampedStep = Math.max(0, Math.min(rrefRes.steps.length - 1, state.stepIndex));
      const step = rrefRes.steps[clampedStep];
      const stepA = step.matrix.map((r) => r.slice(0, n));
      const stepB = step.matrix.map((r) => r[n] ?? 0);
      const stepAugTex = augMatToLatex(stepA, stepB);

      const pivotInfo =
        step.pivotRow !== undefined && step.pivotCol !== undefined
          ? `主元位置：第 ${step.pivotRow + 1} 行第 ${step.pivotCol + 1} 列`
          : '初始增广矩阵';

      let solBadge = '';
      let solTex = '';
      if (sol.solutionType === 'unique' && sol.particular) {
        solBadge = '<div class="la-badge la-badge-ok">唯一解 (Rank = n，零空间仅含零向量)</div>';
        solTex = `x^* = ${vecToLatex(sol.particular)}`;
      } else if (sol.solutionType === 'infinite' && sol.particular) {
        solBadge = `<div class="la-badge la-badge-warn">无穷多解 (自由变量数 = ${nullity}，x = x_p + x_n)</div>`;
        const nsTerms = sol.nullSpaceBasis
          .map((v, idx) => `t_{${idx + 1}} ${vecToLatex(v)}`)
          .join(' + ');
        solTex = `x = ${vecToLatex(sol.particular)} + ${nsTerms}`;
      } else {
        solBadge = '<div class="la-badge la-badge-danger">无解 (b ∉ C(A)，RREF 出现 0 = 非零矛盾行)</div>';
        solTex = 'b \\notin C(A) \\implies \\text{解集 } \\varnothing';
      }

      const rankNullityTex = `\\operatorname{rank}(A) + \\operatorname{nullity}(A) = ${sub.rank} + ${nullity} = ${n}`;

      ctx.mathHost.innerHTML = `
        <div class="la-math-section">
          <h4>RREF 消元步骤 (${clampedStep + 1} / ${rrefRes.steps.length})</h4>
          <div class="la-status-note">${step.description}（${pivotInfo}）</div>
          <div class="la-math-block">${mathToHtml(step.latex || stepAugTex, true)}</div>
          ${solBadge}
          <div class="la-math-block">${mathToHtml(solTex, true)}</div>
          <h4>秩-零度定理与四基本子空间</h4>
          <div class="la-math-block">${mathToHtml(rankNullityTex, true)}</div>
          <div class="la-math-block">${mathToHtml(`C(A) = ${basisListToLatex(sub.colSpace)}`, true)}</div>
          <div class="la-math-block">${mathToHtml(`N(A) = ${basisListToLatex(sub.nullSpace)}`, true)}</div>
          <div class="la-math-block">${mathToHtml(`C(A^T) = ${basisListToLatex(sub.rowSpace)}`, true)}</div>
          <div class="la-math-block">${mathToHtml(`N(A^T) = ${basisListToLatex(sub.leftNullSpace)}`, true)}</div>
          <div class="la-math-block">${mathToHtml(`\\operatorname{rref}(A) = ${matToLatex(rrefRes.rrefA)}`, true)}</div>
        </div>
      `;
    }

    function renderAll(): void {
      renderScene();
      renderMathPanel();
    }

    rebuildScene();
    syncInputs();
    renderAll();

    return {
      applyPreset(presetId: string) {
        animator.cancel();
        state.dim = 3;
        if (presetId === 'unique-3d') {
          state.A = [
            [1, 1, 1],
            [2, -1, 1],
            [1, 2, -1],
          ];
          state.b = [2, -1, 6];
        } else if (presetId === 'infinite-line-3d') {
          state.A = [
            [1, 1, 2],
            [2, 1, 3],
            [3, 2, 5],
          ];
          state.b = [3, 4, 7];
        } else if (presetId === 'inconsistent-parallel') {
          state.A = [
            [1, 1, 1],
            [1, 1, 1],
            [1, 1, 1],
          ];
          state.b = [1, 2, -1];
        } else if (presetId === 'rank1-nullplane') {
          state.A = [
            [1, 2, -1],
            [2, 4, -2],
            [-1, -2, 1],
          ];
          state.b = [0, 0, 0];
        }
        recomputeRref(true);
        rebuildScene();
        syncInputs();
        renderAll();
        emitChallengeUpdate();
      },

      startChallenge(challengeId: string | null) {
        animator.cancel();
        state.activeChallengeId = challengeId;
        if (challengeId === 'make-consistent') {
          state.dim = 2;
          state.A = [
            [1, 2],
            [2, 4],
          ];
          state.b = [2, 1];
        } else if (challengeId === 'nullspace-dim-1') {
          state.dim = 2;
          state.A = [
            [1, 0],
            [0, 1],
          ];
          state.b = [1, 1];
        } else if (challengeId === 'unique-2-1') {
          state.dim = 2;
          state.A = [
            [1, 0],
            [0, 1],
          ];
          state.b = [0, 0];
        }
        recomputeRref(true);
        rebuildScene();
        syncInputs();
        renderAll();
        emitChallengeUpdate();
      },

      getChallengeValidation() {
        return validateChallenge(state.activeChallengeId);
      },

      getShareState(): ChapterShareState {
        return {
          dim: state.dim,
          A: matClone(state.A),
          b: [...state.b],
          stepIndex: state.stepIndex,
          showSubspaces: state.showSubspaces,
          showPlanesOrLines: state.showPlanesOrLines,
        };
      },

      applyShareState(raw: ChapterShareState): void {
        if (!raw || typeof raw !== 'object') return;
        animator.cancel();
        const prevDim = state.dim;
        const nextDim: 2 | 3 = raw.dim === 2 || raw.dim === 3 ? raw.dim : state.dim;
        state.dim = nextDim;
        const fallbackA: Mat =
          state.A.length === nextDim && state.A[0]?.length === nextDim
            ? state.A
            : nextDim === 2
              ? [
                  [2, 1],
                  [1, -1],
                ]
              : [
                  [1, 1, 1],
                  [2, -1, 1],
                  [1, 2, -1],
                ];
        const fallbackB: VecN =
          state.b.length === nextDim
            ? state.b
            : nextDim === 2
              ? [4, 1]
              : [2, -1, 6];
        state.A = asMatrix(raw.A, nextDim, nextDim, fallbackA, -6, 6);
        state.b = asNumberVector(raw.b, nextDim, fallbackB, -8, 8);
        state.showSubspaces = asBoolean(raw.showSubspaces, state.showSubspaces);
        state.showPlanesOrLines = asBoolean(raw.showPlanesOrLines, state.showPlanesOrLines);
        recomputeRref(false);
        const maxStep = Math.max(0, rrefRes.steps.length - 1);
        state.stepIndex = asInt(raw.stepIndex, state.stepIndex, 0, maxStep);
        if (state.dim !== prevDim) {
          rebuildScene();
        }
        syncInputs();
        renderAll();
        emitChallengeUpdate();
      },

      setTheme(nextTheme: ThemeMode) {
        theme = nextTheme;
        scene2d?.setTheme(nextTheme);
        scene3d?.setTheme(nextTheme);
        renderScene();
      },

      exportPNG(filename = 'ch4-systems.png') {
        if (state.dim === 2) {
          scene2d?.exportPNG(filename);
        } else {
          scene3d?.exportPNG(filename);
        }
      },

      resize() {
        scene2d?.resize();
        scene3d?.resize();
        renderScene();
      },

      playDemo() {
        playRrefSteps();
      },

      destroy() {
        animator.destroy();
        scene2d?.destroy();
        scene3d?.destroy();
        scene2d = null;
        scene3d = null;
        ctx.controlsHost.innerHTML = '';
        ctx.mathHost.innerHTML = '';
        ctx.canvasHost.innerHTML = '';
      },
    };
  },
};
