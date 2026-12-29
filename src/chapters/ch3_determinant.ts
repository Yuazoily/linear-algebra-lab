import {
  determinant,
  matClone,
  maximalIndependentSubset,
  norm,
  rank,
  vecScale,
} from '../core/linalg';
import {
  asBoolean,
  asEnum,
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
  Vec3,
} from '../core/types';
import { Animator } from '../engine/animator';
import { Camera3DScene } from '../engine/camera3d';
import { Canvas2DScene } from '../engine/canvas2d';
import { fmtNum, mathToHtml, matToLatex } from '../ui/katex';

type Mode = '2d' | '3d';

interface Ch3State {
  mode: Mode;
  mat3: Mat;
  showOrientationArc: boolean;
  activeChallengeId: string | null;
}

function clampCoord(v: number, min = -4.5, max = 4.5): number {
  return Math.max(min, Math.min(max, Math.round(v * 20) / 20));
}

export const ch3Determinant: ChapterModule = {
  id: 'ch3',
  number: 3,
  title: '行列式与秩',
  shortTitle: '行列式',
  titleEn: 'Determinants & Rank',
  subtitle: '实时拖拽列向量改变平行四边形有向面积与平行六面体有向体积，洞察定向翻转与奇异坍缩。',
  tags: ['行列式', '有向面积/体积', '定向翻转', '矩阵秩'],
  intuition: {
    headline: '行列式 = 单位面积（或体积）被变换放大了多少倍',
    formula: '\\det(A) = \\text{定向符号} \\times \\frac{\\text{变换后体积}}{\\text{原单位体积}}',
    summary: '虚线框是原来的 1×1 单位正方形（或 1×1×1 立方体）。变大则 |det| > 1，翻面变红则 det < 0，彻底压扁成线或面则 det = 0。',
    keyPoints: [
      { title: 'det(AB) = det(A)·det(B)', body: '先放大 2 倍再放大 3 倍，总面积自然放大 6 倍。' },
      { title: '负行列式 = 空间翻面', body: '2D 中从右手系翻成左手系（像把纸翻到背面）；3D 中如同照镜子。' },
      { title: 'det = 0 ⇔ 降维不可逆', body: '列向量线性相关，面积/体积被压扁为 0，信息丢失无法倒放。' },
    ],
  },
  presets: [
    {
      id: 'unit-shear',
      label: '等积剪切 (det=1)',
      description: '[[1, 1.5], [0, 1]]：底边与高均未改变，面积严格保持为 1。',
    },
    {
      id: 'area-scale',
      label: '面积缩放 (det=3)',
      description: '[[2, 0.5], [0, 1.5]]：平面面积被均匀放大为原来的 3 倍。',
    },
    {
      id: 'orient-flip',
      label: '定向翻转 (det=-2)',
      description: '[[1, 2], [1.5, 1]]：det < 0，右手系被翻转为左手系（珊瑚红警示）。',
    },
    {
      id: 'singular-collapse',
      label: '奇异坍缩 (det=0, rank=1)',
      description: '[[2, 1], [1, 0.5]]：面积被压扁为零，平行四边形退化为共线线段。',
    },
  ],
  challenges: [
    {
      id: 'target-det-4',
      title: '精确缩放面积至 4.0',
      prompt: '在 2D 模式下拖拽列向量或修改矩阵，使 det(A) = 4.0 ± 0.15。',
      hint: '最简方式是将对角线调成 2 和 2，或将第一列拉长至 (2, 0)、第二列拉至 (0, 2)。',
    },
    {
      id: 'flip-orientation',
      title: '翻转空间定向 (det < -1.5)',
      prompt: '拖拽向量或调整矩阵元素，使行列式 det(A) < -1.5，触发空间定向翻转。',
      hint: '交换两列的相对顺序，使 c₂ 位于 c₁ 的顺时针方向（例如第一列 (1,1)，第二列 (2,0)）。',
    },
    {
      id: 'rank1-collapse',
      title: '秩-1 奇异坍缩',
      prompt: '保持第一列非零 (||c₁|| >= 0.4)，拖拽第二列使平行四边形坍缩为秩 1（|det(A)| <= 0.12）。',
      hint: '将第二列 c₂ 拖至与第一列 c₁ 共线的任意位置（包括原点附近或 c₁ 的倍数）。',
    },
  ],

  mount(ctx: ChapterMountContext): ChapterInstance {
    let theme: ThemeMode = ctx.theme;
    const animator = new Animator();

    const state: Ch3State = {
      mode: '2d',
      mat3: [
        [2, 0.5, 0],
        [0, 1.5, 0],
        [0, 0, 1.2],
      ],
      showOrientationArc: true,
      activeChallengeId: null,
    };

    let scene2d: Canvas2DScene | null = null;
    let scene3d: Camera3DScene | null = null;

    ctx.controlsHost.innerHTML = '';
    ctx.mathHost.innerHTML = '';

    const modeSec = ctx.ui.createSection(ctx.controlsHost, '维度与几何标注');
    const modeSeg = ctx.ui.createSegmentedControl(modeSec, {
      label: '几何维度',
      options: [
        { value: '2d', label: '2D 面积' },
        { value: '3d', label: '3D 体积' },
      ],
      value: state.mode,
      onChange: (val) => {
        const nextMode = val === '3d' ? '3d' : '2d';
        if (nextMode !== state.mode) {
          state.mode = nextMode;
          rebuildScene();
          syncMatrixInput();
          renderAll();
          emitChallengeUpdate();
        }
      },
    });

    const toggleOrient = ctx.ui.createToggle(modeSec, {
      label: '显示定向环/参考网格',
      checked: state.showOrientationArc,
      onChange: (c) => {
        state.showOrientationArc = c;
        renderScene();
      },
    });

    const matSec = ctx.ui.createSection(ctx.controlsHost, '矩阵元素 (列向量可拖拽)');
    const matInput = ctx.ui.createMatrixInput(matSec, {
      label: '矩阵 A',
      matrix: getActiveMatrix(),
      min: -4.5,
      max: 4.5,
      step: 0.1,
      onChange: (M) => {
        setActiveMatrix(M);
        renderAll();
        emitChallengeUpdate();
      },
    });

    function getActiveMatrix(): Mat {
      if (state.mode === '2d') {
        return [
          [state.mat3[0][0], state.mat3[0][1]],
          [state.mat3[1][0], state.mat3[1][1]],
        ];
      }
      return matClone(state.mat3);
    }

    function setActiveMatrix(M: Mat): void {
      if (M.length === 2) {
        state.mat3[0][0] = M[0][0];
        state.mat3[0][1] = M[0][1];
        state.mat3[1][0] = M[1][0];
        state.mat3[1][1] = M[1][1];
      } else if (M.length === 3) {
        state.mat3 = matClone(M);
      }
    }

    function syncMatrixInput(): void {
      modeSeg.setValue(state.mode);
      toggleOrient.setChecked(state.showOrientationArc);
      matInput.setMatrix(getActiveMatrix());
    }

    function validateChallenge(challengeId: string | null): ChallengeValidation | null {
      if (!challengeId) return null;
      const A2: Mat = [
        [state.mat3[0][0], state.mat3[0][1]],
        [state.mat3[1][0], state.mat3[1][1]],
      ];
      const det2 = determinant(A2);
      const c1: Vec2 = [A2[0][0], A2[1][0]];

      if (challengeId === 'target-det-4') {
        const A = getActiveMatrix();
        const d = determinant(A);
        const err = Math.abs(d - 4);
        const passed = err <= 0.15;
        return {
          passed,
          progress: Math.max(0, Math.min(1, 1 - err / 4)),
          feedback: passed
            ? `达成目标！det(A) = ${d.toFixed(2)}（位于 4.0 ± 0.15 区间）。`
            : `当前 det(A) = ${d.toFixed(2)}，距离 4.0 还差 ${err.toFixed(2)}。`,
        };
      }

      if (challengeId === 'flip-orientation') {
        const A = getActiveMatrix();
        const d = determinant(A);
        const passed = d < -1.5;
        const progress = d >= 0 ? 0 : Math.min(1, Math.abs(d) / 1.5);
        return {
          passed,
          progress,
          feedback: passed
            ? `空间定向已成功翻转！det(A) = ${d.toFixed(2)} < -1.5。`
            : `当前 det(A) = ${d.toFixed(2)}，需调整至严格小于 -1.5。`,
        };
      }

      if (challengeId === 'rank1-collapse') {
        const c1Norm = norm(c1);
        const absDet = Math.abs(det2);
        const rk = rank(A2, 0.08);
        const passed = state.mode === '2d' && c1Norm >= 0.4 && absDet <= 0.12 && rk <= 1;
        return {
          passed,
          progress: c1Norm < 0.4 ? 0.1 : Math.max(0, Math.min(1, 1 - absDet / 2)),
          feedback: passed
            ? `坍缩成功！||c₁||=${c1Norm.toFixed(2)} 且 det(A)=${det2.toFixed(3)}，Rank = 1。`
            : state.mode !== '2d'
              ? '请切回 2D 模式完成平行四边形坍缩挑战。'
              : c1Norm < 0.4
                ? '请保持第一列非零（||c₁|| >= 0.4）。'
                : `当前 |det(A)| = ${absDet.toFixed(2)}，继续拖拽第二列使其与第一列共线。`,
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
      if (state.mode === '2d') {
        scene2d = new Canvas2DScene(ctx.canvasHost, {
          theme,
          scale: 60,
          onViewChange: () => renderScene(),
        });
      } else {
        scene3d = new Camera3DScene(ctx.canvasHost, {
          theme,
          distance: 9.5,
          onViewChange: () => renderScene(),
        });
      }
    }

    function renderScene(): void {
      if (state.mode === '2d' && scene2d) {
        const pal = scene2d.getPalette();
        const A = getActiveMatrix();
        const c1: Vec2 = [A[0][0], A[1][0]];
        const c2: Vec2 = [A[0][1], A[1][1]];
        const det = determinant(A);
        const rk = rank(A, 0.06);
        const isSingular = Math.abs(det) < 0.06;
        const isNeg = det < -0.06;

        scene2d.setHandles([
          {
            id: 'c1',
            pos: c1,
            color: pal.accent,
            label: 'c₁',
            onDrag: (p) => {
              state.mat3[0][0] = clampCoord(p[0]);
              state.mat3[1][0] = clampCoord(p[1]);
              matInput.setMatrix(getActiveMatrix());
              renderAll();
              emitChallengeUpdate();
            },
          },
          {
            id: 'c2',
            pos: c2,
            color: pal.positive,
            label: 'c₂',
            onDrag: (p) => {
              state.mat3[0][1] = clampCoord(p[0]);
              state.mat3[1][1] = clampCoord(p[1]);
              matInput.setMatrix(getActiveMatrix());
              renderAll();
              emitChallengeUpdate();
            },
          },
        ]);

        scene2d.clear();
        scene2d.drawOriginalReferenceOverlay({
          showUnitSquare: true,
          showBasis: true,
          showNumbers: true,
          alpha: 0.9,
        });

        if (state.showOrientationArc) {
          scene2d.drawTransformedGrid(A, {
            range: 5,
            color: isNeg ? pal.accent : pal.primary,
            alpha: 0.3,
          });
        }

        const sumVec: Vec2 = [c1[0] + c2[0], c1[1] + c2[1]];
        if (isSingular) {
          const dir = norm(c1) >= norm(c2) ? c1 : c2;
          if (norm(dir) > 0.05) {
            scene2d.drawInfiniteLine([0, 0], dir, {
              color: pal.secondary,
              width: 3,
              dashed: true,
              alpha: 0.85,
            });
          }
          scene2d.drawPolygon([[0, 0], c1, sumVec, c2], {
            fill: pal.surfaceNeg,
            stroke: pal.secondary,
            width: 2.4,
            alpha: 0.85,
          });
        } else {
          scene2d.drawPolygon([[0, 0], c1, sumVec, c2], {
            fill: isNeg ? pal.surfaceNeg : pal.surfacePos,
            stroke: isNeg ? pal.accent : pal.primary,
            width: 2.4,
            alpha: 0.8,
          });
        }

        // Draw orientation arc from c1 to c2
        if (state.showOrientationArc && norm(c1) > 0.3 && norm(c2) > 0.3 && !isSingular) {
          const a1 = Math.atan2(c1[1], c1[0]);
          const a2 = Math.atan2(c2[1], c2[0]);
          let delta = a2 - a1;
          while (delta > Math.PI) delta -= Math.PI * 2;
          while (delta < -Math.PI) delta += Math.PI * 2;
          const r = 0.65;
          const segs = 18;
          for (let i = 0; i < segs; i++) {
            const t0 = a1 + (delta * i) / segs;
            const t1 = a1 + (delta * (i + 1)) / segs;
            scene2d.drawLine(
              [Math.cos(t0) * r, Math.sin(t0) * r],
              [Math.cos(t1) * r, Math.sin(t1) * r],
              { color: isNeg ? pal.accent : pal.secondary, width: 2.2 }
            );
          }
        }

        scene2d.drawVector([0, 0], c1, { color: pal.accent, width: 3.2, label: 'c₁' });
        scene2d.drawVector([0, 0], c2, { color: pal.positive, width: 3.2, label: 'c₂' });
        scene2d.drawHandles();

        const statusLabel = isSingular
          ? `面积坍缩 (det=0, rank=${rk})`
          : isNeg
            ? `定向翻转 (det=${fmtNum(det)})`
            : `正定向面积 (det=${fmtNum(det)})`;
        scene2d.drawLegend([
          { label: '第一列 c₁ (可拖拽)', color: pal.accent },
          { label: '第二列 c₂ (可拖拽)', color: pal.positive },
          { label: statusLabel, color: isSingular ? pal.secondary : isNeg ? pal.accent : pal.primary },
        ]);
      } else if (state.mode === '3d' && scene3d) {
        const pal = scene3d.getPalette();
        const A = getActiveMatrix();
        const c1: Vec3 = [A[0][0], A[1][0], A[2][0]];
        const c2: Vec3 = [A[0][1], A[1][1], A[2][1]];
        const c3: Vec3 = [A[0][2], A[1][2], A[2][2]];
        const det = determinant(A);
        const isSingular = Math.abs(det) < 0.06;
        const isNeg = det < -0.06;

        scene3d.setHandles([
          {
            id: 'c1',
            pos: c1,
            color: pal.accent,
            label: 'c₁',
            onDrag: (p) => {
              state.mat3[0][0] = clampCoord(p[0]);
              state.mat3[1][0] = clampCoord(p[1]);
              state.mat3[2][0] = clampCoord(p[2]);
              matInput.setMatrix(getActiveMatrix());
              renderAll();
              emitChallengeUpdate();
            },
          },
          {
            id: 'c2',
            pos: c2,
            color: pal.positive,
            label: 'c₂',
            onDrag: (p) => {
              state.mat3[0][1] = clampCoord(p[0]);
              state.mat3[1][1] = clampCoord(p[1]);
              state.mat3[2][1] = clampCoord(p[2]);
              matInput.setMatrix(getActiveMatrix());
              renderAll();
              emitChallengeUpdate();
            },
          },
          {
            id: 'c3',
            pos: c3,
            color: pal.purple,
            label: 'c₃',
            onDrag: (p) => {
              state.mat3[0][2] = clampCoord(p[0]);
              state.mat3[1][2] = clampCoord(p[1]);
              state.mat3[2][2] = clampCoord(p[2]);
              matInput.setMatrix(getActiveMatrix());
              renderAll();
              emitChallengeUpdate();
            },
          },
        ]);

        scene3d.clear();
        if (state.showOrientationArc) {
          scene3d.drawGridPlane3D(4, 0);
        }
        scene3d.drawAxes3D(4);
        scene3d.drawUnitCubeGhost3D();

        const fill = isNeg ? pal.surfaceNeg : pal.surfacePos;
        const stroke = isSingular ? pal.secondary : isNeg ? pal.accent : pal.primary;

        if (isSingular) {
          const { basis } = maximalIndependentSubset([c1, c2, c3], 0.06);
          if (basis.length >= 2) {
            scene3d.drawPlaneSpan3D(basis[0] as Vec3, basis[1] as Vec3, {
              scale: 2.8,
              fill: pal.surfaceNeg,
              stroke: pal.secondary,
              alpha: 0.45,
            });
          } else if (basis.length === 1) {
            const main = basis[0] as Vec3;
            const d = norm(main) > 1e-6 ? (vecScale(main, 3.5 / norm(main)) as Vec3) : ([3, 0, 0] as Vec3);
            scene3d.drawLine3D(vecScale(d, -1) as Vec3, d, {
              color: pal.secondary,
              width: 3,
            });
          }
        }

        scene3d.drawParallelepiped3D(c1, c2, c3, {
          fill,
          stroke,
          alpha: isSingular ? 0.2 : 0.36,
        });

        scene3d.drawVector3D([0, 0, 0], c1, { color: pal.accent, width: 3 });
        scene3d.drawVector3D([0, 0, 0], c2, { color: pal.positive, width: 3 });
        scene3d.drawVector3D([0, 0, 0], c3, { color: pal.purple, width: 3 });
        scene3d.drawHandles();
        scene3d.render();
      }
    }

    function renderMathPanel(): void {
      const A = getActiveMatrix();
      const det = determinant(A);
      const rk = rank(A, 0.06);
      const isSingular = Math.abs(det) < 0.06;
      const isNeg = det < -0.06;

      let badgeHtml = '';
      if (isSingular) {
        badgeHtml = `<div class="la-badge la-badge-warn">奇异矩阵：体积/面积坍缩为 0，rank(A) = ${rk} &lt; ${A.length}</div>`;
      } else if (isNeg) {
        badgeHtml = `<div class="la-badge la-badge-danger">定向翻转：det(A) &lt; 0，坐标系手性反转，rank(A) = ${rk}</div>`;
      } else {
        badgeHtml = `<div class="la-badge la-badge-ok">保持正定向：det(A) &gt; 0，满秩 rank(A) = ${rk}</div>`;
      }

      let formulaTex = '';
      if (state.mode === '2d') {
        const a = A[0][0], b = A[0][1], c = A[1][0], d = A[1][1];
        formulaTex = `\\det(A) = (${fmtNum(a)})(${fmtNum(d)}) - (${fmtNum(b)})(${fmtNum(c)}) = ${fmtNum(det)}`;
      } else {
        const m00 = A[1][1] * A[2][2] - A[1][2] * A[2][1];
        const m01 = A[1][0] * A[2][2] - A[1][2] * A[2][0];
        const m02 = A[1][0] * A[2][1] - A[1][1] * A[2][0];
        formulaTex = `\\det(A) = ${fmtNum(A[0][0])}(${fmtNum(m00)}) - ${fmtNum(A[0][1])}(${fmtNum(m01)}) + ${fmtNum(A[0][2])}(${fmtNum(m02)}) = ${fmtNum(det)}`;
      }

      ctx.mathHost.innerHTML = `
        <div class="la-math-section">
          <h4>行列式、有向${state.mode === '2d' ? '面积' : '体积'}与秩</h4>
          <div class="la-math-block">${mathToHtml(`A = ${matToLatex(A)}`, true)}</div>
          ${badgeHtml}
          <div class="la-math-block">${mathToHtml(formulaTex, true)}</div>
          <div class="la-math-block">${mathToHtml(`|\\det(A)| = ${fmtNum(Math.abs(det))}, \\quad \\operatorname{rank}(A) = ${rk}`, true)}</div>
        </div>
      `;
    }

    function renderAll(): void {
      renderScene();
      renderMathPanel();
    }

    rebuildScene();
    syncMatrixInput();
    renderAll();

    return {
      applyPreset(presetId: string) {
        animator.cancel();
        if (presetId === 'unit-shear') {
          state.mode = '2d';
          setActiveMatrix([
            [1, 1.5],
            [0, 1],
          ]);
        } else if (presetId === 'area-scale') {
          state.mode = '2d';
          setActiveMatrix([
            [2, 0.5],
            [0, 1.5],
          ]);
        } else if (presetId === 'orient-flip') {
          state.mode = '2d';
          setActiveMatrix([
            [1, 2],
            [1.5, 1],
          ]);
        } else if (presetId === 'singular-collapse') {
          state.mode = '2d';
          setActiveMatrix([
            [2, 1],
            [1, 0.5],
          ]);
        }
        rebuildScene();
        syncMatrixInput();
        renderAll();
        emitChallengeUpdate();
      },

      startChallenge(challengeId: string | null) {
        animator.cancel();
        state.activeChallengeId = challengeId;
        if (challengeId === 'target-det-4') {
          state.mode = '2d';
          setActiveMatrix([
            [1, 0],
            [0, 1],
          ]);
        } else if (challengeId === 'flip-orientation') {
          state.mode = '2d';
          setActiveMatrix([
            [1.5, 0.5],
            [0, 1.5],
          ]);
        } else if (challengeId === 'rank1-collapse') {
          state.mode = '2d';
          setActiveMatrix([
            [2, 0],
            [0, 1.5],
          ]);
        }
        rebuildScene();
        syncMatrixInput();
        renderAll();
        emitChallengeUpdate();
      },

      getChallengeValidation() {
        return validateChallenge(state.activeChallengeId);
      },

      getShareState(): ChapterShareState {
        return {
          mode: state.mode,
          mat3: matClone(state.mat3),
          showOrientationArc: state.showOrientationArc,
        };
      },

      applyShareState(raw: ChapterShareState): void {
        if (!raw || typeof raw !== 'object') return;
        animator.cancel();
        const prevMode = state.mode;
        state.mode = asEnum(raw.mode, ['2d', '3d'] as const, state.mode);
        state.mat3 = asMatrix(raw.mat3, 3, 3, state.mat3, -4.5, 4.5);
        state.showOrientationArc = asBoolean(raw.showOrientationArc, state.showOrientationArc);
        if (state.mode !== prevMode) {
          rebuildScene();
        }
        syncMatrixInput();
        renderAll();
        emitChallengeUpdate();
      },

      setTheme(nextTheme: ThemeMode) {
        theme = nextTheme;
        scene2d?.setTheme(nextTheme);
        scene3d?.setTheme(nextTheme);
        renderScene();
      },

      exportPNG(filename = 'ch3-determinant.png') {
        if (state.mode === '2d') {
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
        animator.cancel();
        const target = state.mat3.map((r) => [...r]);
        const start = [
          [1, 0, 0],
          [0, 1, 0],
          [0, 0, 1],
        ];
        animator.tween(1000, (t) => {
          const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          state.mat3 = start.map((row, r) =>
            row.map((val, c) => val + (target[r][c] - val) * eased)
          );
          renderAll();
        }, () => {
          state.mat3 = target;
          matInput.setMatrix(getActiveMatrix());
          renderAll();
        });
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
