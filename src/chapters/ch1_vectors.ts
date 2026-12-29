import {
  angleBetween,
  dot,
  linearDependence,
  norm,
  vecAdd,
  vecScale,
  vecSub,
} from '../core/linalg';
import {
  asBoolean,
  asEnum,
  asFiniteNumber,
  asNumberVector,
} from '../core/share';
import type {
  ChallengeValidation,
  ChapterInstance,
  ChapterModule,
  ChapterMountContext,
  ChapterShareState,
  ThemeMode,
  Vec2,
  Vec3,
  VecN,
} from '../core/types';
import { Animator } from '../engine/animator';
import { Camera3DScene } from '../engine/camera3d';
import { Canvas2DScene } from '../engine/canvas2d';
import { fmtNum, mathToHtml, vecToLatex } from '../ui/katex';

type Mode = '2d' | '3d';

interface Ch1State {
  mode: Mode;
  v1: Vec3;
  v2: Vec3;
  v3: Vec3;
  c1: number;
  c2: number;
  c3: number;
  showSpan: boolean;
  showComponents: boolean;
  targetB: Vec2 | null;
  activeChallengeId: string | null;
}

function clampCoord(v: number, min = -5, max = 5): number {
  return Math.max(min, Math.min(max, Math.round(v * 20) / 20));
}

function makeInitialState(): Ch1State {
  return {
    mode: '2d',
    v1: [2, 1, 0],
    v2: [-1, 1.5, 0],
    v3: [0.5, 0.5, 2],
    c1: 1,
    c2: 1,
    c3: 0.5,
    showSpan: true,
    showComponents: true,
    targetB: null,
    activeChallengeId: null,
  };
}

export const ch1Vectors: ChapterModule = {
  id: 'ch1',
  number: 1,
  title: '向量与线性组合',
  shortTitle: '向量',
  titleEn: 'Vectors & Linear Combinations',
  subtitle: '拖拽基向量与标量系数，实时观察 Span 张成空间与线性相关导致的维度坍缩。',
  tags: ['Span', '线性组合', '线性相关', '2D / 3D'],
  intuition: {
    headline: '所有向量组合能走到的地方，就是张成空间 Span',
    formula: '\\mathbf{w} = c_1 \\mathbf{v}_1 + c_2 \\mathbf{v}_2',
    summary: '把向量看成“可伸缩的箭头”。只要两支箭头不共线，自由缩放相加就能踏遍整个二维平面；一旦共线，整个世界立刻塌成一条线。',
    keyPoints: [
      { title: '线性无关 = 没有多余箭头', body: '每一支新向量都能开辟一个全新的维度；二维最多 2 个无关向量，三维最多 3 个。' },
      { title: '线性相关 = 维度坍缩', body: '某向量可被其他向量线性表出（如 v₂ = k·v₁），Span 维度下降，对应矩阵不可逆。' },
      { title: '极大无关组', body: '张成同一 Span 所需的最少向量个数，就是向量组的秩。' },
    ],
  },
  presets: [
    {
      id: 'standard-basis',
      label: '标准基',
      description: '标准正交基 e1=(1,0), e2=(0,1)，张成整个二维平面 R^2。',
    },
    {
      id: 'orthogonal-pair',
      label: '正交对',
      description: '夹角 90° 的正交向量对 v1=(2,1), v2=(-1,2)。',
    },
    {
      id: 'collinear-collapse',
      label: '共线坍缩',
      description: 'v2 = 2v1 导致线性相关，张成空间坍缩为一维直线。',
    },
    {
      id: 'coplanar-3d',
      label: '3D 共面陷阱',
      description: '三维中三个非零向量共面 (v3 = v1 + v2)，无法张成 R^3。',
    },
  ],
  challenges: [
    {
      id: 'target-combo',
      title: '击中目标向量',
      prompt: '在 2D 模式下调整系数 c1, c2（或拖拽向量），使线性组合 w = c1 v1 + c2 v2 到达目标 b = (3, 2)（误差 <= 0.2）。',
      hint: '观察蓝色箭头 w 与金色虚线目标环 b = (3, 2) 的距离，调整 c1=3, c2=2 即可精确命中。',
    },
    {
      id: 'rank1-collapse',
      title: '触发维度坍缩',
      prompt: '拖拽向量 v2 使非零向量 v1 与 v2 共线，将张成空间维度降至 1（Rank = 1）。',
      hint: '让 v2 与 v1 方向相同或相反（例如 v2 = k·v1），注意观察面板中的共线警告。',
    },
    {
      id: 'orthogonal-pair',
      title: '构造正交向量对',
      prompt: '调整两个非零 2D 向量 v1 与 v2 的方向，使它们的夹角接近 90°（误差 <= 3°）。',
      hint: '正交意味着内积 v1·v2 = 0，例如将 v2 摆放到 (-y1, x1) 附近。',
    },
  ],

  mount(ctx: ChapterMountContext): ChapterInstance {
    let state = makeInitialState();
    let theme: ThemeMode = ctx.theme;
    const animator = new Animator();

    let scene2d: Canvas2DScene | null = null;
    let scene3d: Camera3DScene | null = null;

    // UI references
    ctx.controlsHost.innerHTML = '';
    ctx.mathHost.innerHTML = '';

    const modeSec = ctx.ui.createSection(ctx.controlsHost, '空间维度与显示');
    const modeSeg = ctx.ui.createSegmentedControl(modeSec, {
      label: '维度模式',
      options: [
        { value: '2d', label: '2D 平面' },
        { value: '3d', label: '3D 空间' },
      ],
      value: state.mode,
      onChange: (val) => {
        const nextMode = val === '3d' ? '3d' : '2d';
        if (nextMode !== state.mode) {
          state.mode = nextMode;
          rebuildScene();
          syncControlsFromState();
          renderAll();
          emitChallengeUpdate();
        }
      },
    });

    const toggleSpan = ctx.ui.createToggle(modeSec, {
      label: '显示张成空间 Span',
      checked: state.showSpan,
      onChange: (checked) => {
        state.showSpan = checked;
        renderScene();
      },
    });

    const toggleComp = ctx.ui.createToggle(modeSec, {
      label: '显示平行四边形/分量投影',
      checked: state.showComponents,
      onChange: (checked) => {
        state.showComponents = checked;
        renderScene();
      },
    });

    const scalarSec = ctx.ui.createSection(ctx.controlsHost, '线性组合系数');
    const sliderC1 = ctx.ui.createSlider(scalarSec, {
      label: '系数 c₁',
      min: -3,
      max: 3,
      step: 0.1,
      value: state.c1,
      format: (v) => v.toFixed(1),
      onChange: (v) => {
        state.c1 = v;
        renderAll();
        emitChallengeUpdate();
      },
    });
    const sliderC2 = ctx.ui.createSlider(scalarSec, {
      label: '系数 c₂',
      min: -3,
      max: 3,
      step: 0.1,
      value: state.c2,
      format: (v) => v.toFixed(1),
      onChange: (v) => {
        state.c2 = v;
        renderAll();
        emitChallengeUpdate();
      },
    });
    const sliderC3 = ctx.ui.createSlider(scalarSec, {
      label: '系数 c₃ (3D)',
      min: -3,
      max: 3,
      step: 0.1,
      value: state.c3,
      format: (v) => v.toFixed(1),
      onChange: (v) => {
        state.c3 = v;
        renderAll();
        emitChallengeUpdate();
      },
    });

    const vecSec = ctx.ui.createSection(ctx.controlsHost, '基向量数值');
    const inputV1 = ctx.ui.createVectorInput(vecSec, {
      label: 'v₁',
      vector: [state.v1[0], state.v1[1]],
      min: -5,
      max: 5,
      step: 0.25,
      onChange: (v) => {
        state.v1 = [v[0] ?? 0, v[1] ?? 0, v[2] ?? state.v1[2]];
        renderAll();
        emitChallengeUpdate();
      },
    });
    const inputV2 = ctx.ui.createVectorInput(vecSec, {
      label: 'v₂',
      vector: [state.v2[0], state.v2[1]],
      min: -5,
      max: 5,
      step: 0.25,
      onChange: (v) => {
        state.v2 = [v[0] ?? 0, v[1] ?? 0, v[2] ?? state.v2[2]];
        renderAll();
        emitChallengeUpdate();
      },
    });
    const inputV3 = ctx.ui.createVectorInput(vecSec, {
      label: 'v₃ (3D)',
      vector: [...state.v3],
      min: -5,
      max: 5,
      step: 0.25,
      onChange: (v) => {
        state.v3 = [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0];
        renderAll();
        emitChallengeUpdate();
      },
    });

    function getActiveVectors(): VecN[] {
      if (state.mode === '2d') {
        return [
          [state.v1[0], state.v1[1]],
          [state.v2[0], state.v2[1]],
        ];
      }
      return [[...state.v1], [...state.v2], [...state.v3]];
    }

    function getCombination(): VecN {
      if (state.mode === '2d') {
        return vecAdd(
          vecScale([state.v1[0], state.v1[1]], state.c1),
          vecScale([state.v2[0], state.v2[1]], state.c2)
        );
      }
      return vecAdd(
        vecAdd(vecScale(state.v1, state.c1), vecScale(state.v2, state.c2)),
        vecScale(state.v3, state.c3)
      );
    }

    function validateChallenge(challengeId: string | null): ChallengeValidation | null {
      if (!challengeId) return null;
      const v1_2d: Vec2 = [state.v1[0], state.v1[1]];
      const v2_2d: Vec2 = [state.v2[0], state.v2[1]];

      if (challengeId === 'target-combo') {
        const target: Vec2 = state.targetB ?? [3, 2];
        const w = getCombination();
        const w2: Vec2 = [w[0] ?? 0, w[1] ?? 0];
        const dist = norm(vecSub(w2, target));
        const passed = state.mode === '2d' && dist <= 0.2;
        const progress = Math.max(0, Math.min(1, 1 - dist / 4));
        return {
          passed,
          progress,
          feedback: passed
            ? `精准命中目标 b=(3,2)，误差仅 ${dist.toFixed(3)}！`
            : state.mode !== '2d'
              ? '请切换回 2D 模式完成目标匹配。'
              : `当前组合 w=(${w2[0].toFixed(2)}, ${w2[1].toFixed(2)})，距目标 b=(3,2) 还差 ${dist.toFixed(2)}。`,
        };
      }

      if (challengeId === 'rank1-collapse') {
        const vecs = getActiveVectors();
        const dep = linearDependence(vecs, 0.08);
        const n1 = norm(vecs[0]);
        const n2 = norm(vecs[1]);
        const nonZero = n1 >= 0.3 && n2 >= 0.3;
        const passed = state.mode === '2d' && nonZero && dep.rank === 1;
        const ang = angleBetween(v1_2d, v2_2d);
        const sinAng = Math.abs(Math.sin(ang));
        const progress = nonZero ? Math.max(0, Math.min(1, 1 - sinAng)) : 0;
        return {
          passed,
          progress,
          feedback: passed
            ? '已触发共线坍缩！v1 与 v2 线性相关，Span 退化为 1 维直线。'
            : !nonZero
              ? '请保持 v1 和 v2 均非零（长度 >= 0.3）。'
              : `当前张成维数为 ${dep.rank}（夹角 ${(ang * 180 / Math.PI).toFixed(1)}°），继续将 v2 拖向与 v1 共线。`,
        };
      }

      if (challengeId === 'orthogonal-pair') {
        const n1 = norm(v1_2d);
        const n2 = norm(v2_2d);
        const nonZero = n1 >= 0.3 && n2 >= 0.3;
        const angDeg = (angleBetween(v1_2d, v2_2d) * 180) / Math.PI;
        const err = Math.abs(angDeg - 90);
        const passed = state.mode === '2d' && nonZero && err <= 3;
        const progress = nonZero ? Math.max(0, Math.min(1, 1 - err / 90)) : 0;
        return {
          passed,
          progress,
          feedback: passed
            ? `完美正交！当前夹角 ${angDeg.toFixed(1)}°，v1·v2 ≈ 0。`
            : !nonZero
              ? '请保持 v1 和 v2 长度至少为 0.3。'
              : `当前夹角为 ${angDeg.toFixed(1)}°（距 90° 差 ${err.toFixed(1)}°）。`,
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

    function syncControlsFromState(): void {
      modeSeg.setValue(state.mode);
      toggleSpan.setChecked(state.showSpan);
      toggleComp.setChecked(state.showComponents);
      sliderC1.setValue(state.c1);
      sliderC2.setValue(state.c2);
      sliderC3.setValue(state.c3);
      if (state.mode === '2d') {
        inputV1.setVector([state.v1[0], state.v1[1]]);
        inputV2.setVector([state.v2[0], state.v2[1]]);
        sliderC3.root.style.display = 'none';
        inputV3.root.style.display = 'none';
      } else {
        inputV1.setVector([...state.v1]);
        inputV2.setVector([...state.v2]);
        inputV3.setVector([...state.v3]);
        sliderC3.root.style.display = '';
        inputV3.root.style.display = '';
      }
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
          scale: 54,
          onViewChange: () => renderScene(),
        });
      } else {
        scene3d = new Camera3DScene(ctx.canvasHost, {
          theme,
          distance: 9.2,
          onViewChange: () => renderScene(),
        });
      }
    }

    function renderScene(): void {
      if (state.mode === '2d' && scene2d) {
        const pal = scene2d.getPalette();
        const v1: Vec2 = [state.v1[0], state.v1[1]];
        const v2: Vec2 = [state.v2[0], state.v2[1]];
        const s1: Vec2 = [v1[0] * state.c1, v1[1] * state.c1];
        const s2: Vec2 = [v2[0] * state.c2, v2[1] * state.c2];
        const w: Vec2 = [s1[0] + s2[0], s1[1] + s2[1]];
        const dep = linearDependence([v1, v2], 0.08);

        scene2d.setHandles([
          {
            id: 'v1',
            pos: v1,
            color: pal.accent,
            label: 'v1',
            onDrag: (p) => {
              state.v1 = [clampCoord(p[0]), clampCoord(p[1]), state.v1[2]];
              inputV1.setVector([state.v1[0], state.v1[1]]);
              renderAll();
              emitChallengeUpdate();
            },
          },
          {
            id: 'v2',
            pos: v2,
            color: pal.positive,
            label: 'v2',
            onDrag: (p) => {
              state.v2 = [clampCoord(p[0]), clampCoord(p[1]), state.v2[2]];
              inputV2.setVector([state.v2[0], state.v2[1]]);
              renderAll();
              emitChallengeUpdate();
            },
          },
        ]);

        scene2d.clear();
        scene2d.drawGrid();

        if (state.showSpan) {
          if (dep.rank === 2) {
            scene2d.drawPolygon(
              [
                [-20, -20],
                [20, -20],
                [20, 20],
                [-20, 20],
              ],
              { fill: pal.surfacePos, alpha: 0.35 }
            );
            // Draw generated basis grid lightly
            scene2d.drawTransformedGrid(
              [
                [v1[0], v2[0]],
                [v1[1], v2[1]],
              ],
              { range: 4, color: pal.primary, alpha: 0.18 }
            );
          } else if (dep.rank === 1) {
            const dir = norm(v1) >= norm(v2) ? v1 : v2;
            scene2d.drawInfiniteLine([0, 0], dir, {
              color: pal.secondary,
              width: 3,
              alpha: 0.75,
            });
          } else {
            scene2d.drawPoint([0, 0], { radius: 8, color: pal.secondary });
          }
        }

        if (state.showComponents) {
          scene2d.drawPolygon([[0, 0], s1, w, s2], {
            fill: dep.dependent ? pal.surfaceNeg : pal.surfacePos,
            stroke: pal.textMuted,
            width: 1,
            dashed: true,
            alpha: 0.35,
          });
          scene2d.drawLine(s1, w, {
            color: pal.positive,
            width: 1.6,
            dashed: true,
            alpha: 0.75,
          });
          scene2d.drawLine(s2, w, {
            color: pal.accent,
            width: 1.6,
            dashed: true,
            alpha: 0.75,
          });
          scene2d.drawVector([0, 0], s1, {
            color: pal.accent,
            width: 1.8,
            dashed: true,
            alpha: 0.75,
          });
          scene2d.drawVector([0, 0], s2, {
            color: pal.positive,
            width: 1.8,
            dashed: true,
            alpha: 0.75,
          });
        }

        // Target vector in challenge 1
        if (state.activeChallengeId === 'target-combo' && state.targetB) {
          scene2d.drawVector([0, 0], state.targetB, {
            color: pal.secondary,
            width: 2.2,
            dashed: true,
            label: 'b',
            alpha: 0.9,
          });
          scene2d.drawCircle(state.targetB, 0.2, {
            stroke: pal.secondary,
            width: 2,
            dashed: true,
          });
        }

        scene2d.drawVector([0, 0], v1, { color: pal.accent, width: 3, label: 'v₁' });
        scene2d.drawVector([0, 0], v2, { color: pal.positive, width: 3, label: 'v₂' });
        scene2d.drawVector([0, 0], w, { color: pal.primary, width: 3.4, label: 'w' });
        scene2d.drawHandles();
        scene2d.drawLegend([
          { label: 'v₁ (可拖拽)', color: pal.accent },
          { label: 'v₂ (可拖拽)', color: pal.positive },
          { label: 'w = c₁v₁ + c₂v₂', color: pal.primary },
          {
            label: dep.rank === 2 ? 'Span = ℝ² (2D)' : dep.rank === 1 ? 'Span = 直线 (1D 坍缩)' : 'Span = {0}',
            color: dep.dependent ? pal.secondary : pal.primary,
          },
        ]);
      } else if (state.mode === '3d' && scene3d) {
        const pal = scene3d.getPalette();
        const s1 = vecScale(state.v1, state.c1) as Vec3;
        const s2 = vecScale(state.v2, state.c2) as Vec3;
        const s3 = vecScale(state.v3, state.c3) as Vec3;
        const s12 = vecAdd(s1, s2) as Vec3;
        const w = vecAdd(s12, s3) as Vec3;
        const dep = linearDependence([state.v1, state.v2, state.v3], 0.08);

        scene3d.setHandles([
          {
            id: 'v1',
            pos: state.v1,
            color: pal.accent,
            label: 'v₁',
            onDrag: (p) => {
              state.v1 = [clampCoord(p[0]), clampCoord(p[1]), clampCoord(p[2])];
              inputV1.setVector([...state.v1]);
              renderAll();
              emitChallengeUpdate();
            },
          },
          {
            id: 'v2',
            pos: state.v2,
            color: pal.positive,
            label: 'v₂',
            onDrag: (p) => {
              state.v2 = [clampCoord(p[0]), clampCoord(p[1]), clampCoord(p[2])];
              inputV2.setVector([...state.v2]);
              renderAll();
              emitChallengeUpdate();
            },
          },
          {
            id: 'v3',
            pos: state.v3,
            color: pal.purple,
            label: 'v₃',
            onDrag: (p) => {
              state.v3 = [clampCoord(p[0]), clampCoord(p[1]), clampCoord(p[2])];
              inputV3.setVector([...state.v3]);
              renderAll();
              emitChallengeUpdate();
            },
          },
        ]);

        scene3d.clear();
        scene3d.drawGridPlane3D(4, 0);
        scene3d.drawAxes3D(4);

        if (state.showSpan) {
          if (dep.rank === 2) {
            const p0 = [state.v1, state.v2, state.v3][dep.pivotIndices[0]] ?? state.v1;
            const p1 = [state.v1, state.v2, state.v3][dep.pivotIndices[1]] ?? state.v2;
            scene3d.drawPlaneSpan3D(p0, p1, {
              scale: 3.2,
              fill: pal.surfaceNeg,
              stroke: pal.secondary,
              alpha: 0.5,
            });
          } else if (dep.rank === 1) {
            const p0 = [state.v1, state.v2, state.v3][dep.pivotIndices[0]] ?? state.v1;
            const d = norm(p0) > 1e-6 ? (vecScale(p0, 4 / norm(p0)) as Vec3) : ([4, 0, 0] as Vec3);
            scene3d.drawLine3D(vecScale(d, -1) as Vec3, d, {
              color: pal.secondary,
              width: 3,
            });
          } else if (dep.rank === 3) {
            scene3d.drawParallelepiped3D(state.v1, state.v2, state.v3, {
              fill: pal.surfacePos,
              stroke: pal.primary,
              alpha: 0.18,
            });
          }
        }

        if (state.showComponents) {
          scene3d.drawLine3D(s1, s12, { color: pal.positive, width: 1.5, dashed: true, alpha: 0.75 });
          scene3d.drawLine3D(s12, w, { color: pal.purple, width: 1.5, dashed: true, alpha: 0.75 });
        }

        scene3d.drawVector3D([0, 0, 0], state.v1, { color: pal.accent, width: 3 });
        scene3d.drawVector3D([0, 0, 0], state.v2, { color: pal.positive, width: 3 });
        scene3d.drawVector3D([0, 0, 0], state.v3, { color: pal.purple, width: 3 });
        scene3d.drawVector3D([0, 0, 0], w, { color: pal.primary, width: 3.5, label: 'w' });
        scene3d.drawHandles();
        scene3d.render();
      }
    }

    function renderMathPanel(): void {
      const vecs = getActiveVectors();
      const dep = linearDependence(vecs, 0.08);
      const w = getCombination();
      const v1 = vecs[0];
      const v2 = vecs[1];

      const comboTex =
        state.mode === '2d'
          ? `w = ${fmtNum(state.c1)} ${vecToLatex(v1)} + ${fmtNum(state.c2)} ${vecToLatex(v2)} = ${vecToLatex(w)}`
          : `w = ${fmtNum(state.c1)} ${vecToLatex(v1)} + ${fmtNum(state.c2)} ${vecToLatex(v2)} + ${fmtNum(state.c3)} ${vecToLatex(vecs[2])} = ${vecToLatex(w)}`;

      let depBlock = '';
      if (dep.dependent && dep.coefficients) {
        const terms = dep.coefficients
          .map((coef, i) => `${fmtNum(coef)} v_{${i + 1}}`)
          .join(' + ')
          .replace(/\+ -/g, '- ');
        depBlock = `
          <div class="la-badge la-badge-warn">维度坍缩警告：向量组线性相关（Span 维数 = ${dep.rank}）</div>
          <div class="la-math-block">${mathToHtml(`${terms} = 0`, true)}</div>
        `;
      } else {
        depBlock = `
          <div class="la-badge la-badge-ok">线性无关：张成维数 dim(Span) = ${dep.rank}（满维 ${state.mode === '2d' ? 'ℝ²' : 'ℝ³'}）</div>
        `;
      }

      const angDeg = (angleBetween(v1, v2) * 180) / Math.PI;
      const metricsTex = `v_1 \\cdot v_2 = ${fmtNum(dot(v1, v2))}, \\quad \\angle(v_1, v_2) = ${fmtNum(angDeg, 1)}^\\circ, \\quad \\|w\\| = ${fmtNum(norm(w))}`;

      ctx.mathHost.innerHTML = `
        <div class="la-math-section">
          <h4>线性组合与张成空间</h4>
          <div class="la-math-block">${mathToHtml(comboTex, true)}</div>
          ${depBlock}
          <div class="la-math-block">${mathToHtml(metricsTex, true)}</div>
        </div>
      `;
    }

    function renderAll(): void {
      renderScene();
      renderMathPanel();
    }

    rebuildScene();
    syncControlsFromState();
    renderAll();

    return {
      applyPreset(presetId: string) {
        animator.cancel();
        if (presetId === 'standard-basis') {
          state.mode = '2d';
          state.v1 = [1, 0, 0];
          state.v2 = [0, 1, 0];
          state.c1 = 2;
          state.c2 = 1.5;
        } else if (presetId === 'orthogonal-pair') {
          state.mode = '2d';
          state.v1 = [2, 1, 0];
          state.v2 = [-1, 2, 0];
          state.c1 = 1;
          state.c2 = 1;
        } else if (presetId === 'collinear-collapse') {
          state.mode = '2d';
          state.v1 = [1.5, 1, 0];
          state.v2 = [3, 2, 0];
          state.c1 = 1;
          state.c2 = -0.5;
        } else if (presetId === 'coplanar-3d') {
          state.mode = '3d';
          state.v1 = [2, 0, 1];
          state.v2 = [0, 2, 1];
          state.v3 = [2, 2, 2];
          state.c1 = 1;
          state.c2 = 1;
          state.c3 = -0.5;
        }
        rebuildScene();
        syncControlsFromState();
        renderAll();
        emitChallengeUpdate();
      },

      startChallenge(challengeId: string | null) {
        animator.cancel();
        state.activeChallengeId = challengeId;
        state.targetB = null;
        if (challengeId === 'target-combo') {
          state.mode = '2d';
          state.v1 = [1, 0, 0];
          state.v2 = [0, 1, 0];
          state.c1 = 1;
          state.c2 = 0;
          state.targetB = [3, 2];
        } else if (challengeId === 'rank1-collapse') {
          state.mode = '2d';
          state.v1 = [2, 0.5, 0];
          state.v2 = [0.5, 2, 0];
          state.c1 = 1;
          state.c2 = 1;
        } else if (challengeId === 'orthogonal-pair') {
          state.mode = '2d';
          state.v1 = [2, 0, 0];
          state.v2 = [1.5, 1.5, 0];
          state.c1 = 1;
          state.c2 = 1;
        }
        rebuildScene();
        syncControlsFromState();
        renderAll();
        emitChallengeUpdate();
      },

      getChallengeValidation() {
        return validateChallenge(state.activeChallengeId);
      },

      getShareState(): ChapterShareState {
        return {
          mode: state.mode,
          v1: [...state.v1],
          v2: [...state.v2],
          v3: [...state.v3],
          c1: state.c1,
          c2: state.c2,
          c3: state.c3,
          showSpan: state.showSpan,
          showComponents: state.showComponents,
        };
      },

      applyShareState(raw: ChapterShareState): void {
        if (!raw || typeof raw !== 'object') return;
        animator.cancel();
        const prevMode = state.mode;
        state.mode = asEnum(raw.mode, ['2d', '3d'] as const, state.mode);
        state.v1 = asNumberVector(raw.v1, 3, state.v1, -5, 5) as Vec3;
        state.v2 = asNumberVector(raw.v2, 3, state.v2, -5, 5) as Vec3;
        state.v3 = asNumberVector(raw.v3, 3, state.v3, -5, 5) as Vec3;
        state.c1 = asFiniteNumber(raw.c1, state.c1, -3, 3);
        state.c2 = asFiniteNumber(raw.c2, state.c2, -3, 3);
        state.c3 = asFiniteNumber(raw.c3, state.c3, -3, 3);
        state.showSpan = asBoolean(raw.showSpan, state.showSpan);
        state.showComponents = asBoolean(raw.showComponents, state.showComponents);
        if (state.mode !== prevMode) {
          rebuildScene();
        }
        syncControlsFromState();
        renderAll();
        emitChallengeUpdate();
      },

      setTheme(nextTheme: ThemeMode) {
        theme = nextTheme;
        scene2d?.setTheme(nextTheme);
        scene3d?.setTheme(nextTheme);
        renderScene();
      },

      exportPNG(filename = 'ch1-vectors.png') {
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
        const startC1 = state.c1;
        const startC2 = state.c2;
        animator.tween(1800, (t) => {
          const angle = t * Math.PI * 2;
          state.c1 = Math.round((Math.cos(angle) * 1.8) * 10) / 10;
          state.c2 = Math.round((Math.sin(angle) * 1.8) * 10) / 10;
          sliderC1.setValue(state.c1);
          sliderC2.setValue(state.c2);
          renderAll();
          emitChallengeUpdate();
        }, () => {
          state.c1 = startC1;
          state.c2 = startC2;
          sliderC1.setValue(state.c1);
          sliderC2.setValue(state.c2);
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
