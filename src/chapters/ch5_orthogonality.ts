import {
  dot,
  gramSchmidtWithSteps,
  leastSquares,
  matMul,
  matTranspose,
  norm,
  project,
} from '../core/linalg';
import {
  asBoolean,
  asEnum,
  asInt,
  asNumberVector,
  asPointList2D,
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
  VecN,
} from '../core/types';
import { Animator, clamp, easeInOutCubic, lerpVec } from '../engine/animator';
import { Camera3DScene, type DragHandle3D } from '../engine/camera3d';
import { Canvas2DScene, type DragHandle2D } from '../engine/canvas2d';
import { fmtNum, matToLatex, mathToHtml, vecToLatex } from '../ui/katex';

type SubMode = 'ls' | 'gs';
type FitModel = 'linear' | 'quadratic';

const DEFAULT_LS_POINTS: Vec2[] = [
  [-2.5, -1.2],
  [-1.2, -0.3],
  [0.0, 0.7],
  [1.3, 1.4],
  [2.5, 2.7],
];

const PERFECT_LS_POINTS: Vec2[] = [
  [-2.4, -1.2],
  [-1.2, -0.3],
  [0.0, 0.6],
  [1.2, 1.5],
  [2.4, 2.4],
];

const DEFAULT_GS_2D: [Vec2, Vec2] = [
  [2.4, 0.8],
  [1.4, 2.2],
];

const DEFAULT_GS_3D: [Vec3, Vec3, Vec3] = [
  [2.2, 0.6, 0.4],
  [1.2, 2.0, 0.7],
  [0.5, 1.1, 2.1],
];

function clonePoints2D(pts: Vec2[]): Vec2[] {
  return pts.map((p) => [p[0], p[1]]);
}

export const ch5Orthogonality: ChapterModule = {
  id: 'ch5',
  number: 5,
  title: '内积、正交与最小二乘',
  shortTitle: '正交',
  titleEn: 'Inner Product, Orthogonality & Least Squares',
  subtitle: '从正交投影与超定方程最小二乘解到 Gram-Schmidt 正交化与 QR 分解',
  tags: ['最小二乘', '正交投影', 'Gram-Schmidt', 'QR 分解'],
  intuition: {
    headline: '找不到精确解时，就把目标向量正交投影到列空间',
    formula: 'A^T A \\hat{x} = A^T b \\quad (\\text{残差 } e \\perp C(A))',
    summary: '最短距离永远沿着垂线！最小二乘就是在所有拟合线中找误差平方和最小的投影点；Gram-Schmidt 则是逐个减去投影，把歪斜基底掰成标准正交基。',
    keyPoints: [
      { title: '内积 = 投影长度 × 模长', body: 'u·v = 0 说明两向量垂直正交，彼此没有任何分量重叠。' },
      { title: '正交矩阵 Q 保持长度和夹角', body: '满足 QᵀQ = I，即 Q⁻¹ = Qᵀ，几何上是纯旋转或镜像。' },
      { title: 'QR 分解', body: 'Gram-Schmidt 的矩阵形式：A = QR，把复杂矩阵拆成“正交旋转 Q + 上三角 R”。' },
    ],
  },
  presets: [
    {
      id: 'noisy-linear',
      label: '线性散点回归',
      description: '带有观测噪声的二维散点云，观察正交残差垂线与正规方程解',
    },
    {
      id: 'perfect-fit',
      label: '完美共线拟合',
      description: '所有数据点严格共线，残差为零且 R² = 1',
    },
    {
      id: 'gs-2d',
      label: '斜交 2D 基正交化',
      description: '将倾斜的二维基底逐步投影并拉直为标准正交基 Q',
    },
    {
      id: 'gs-3d',
      label: '斜交 3D 基正交化',
      description: '在三维空间中观察向量向子空间平面做正交投影与归一化',
    },
  ],
  challenges: [
    {
      id: 'ch5-r2',
      title: '微挑战 1：高拟合度回归',
      prompt: '在最小二乘模式下拖动散点，使决定系数 R² ≥ 0.95。',
      hint: '把偏离主趋势的散点拉回到同一条直线附近，减小垂直残差。',
    },
    {
      id: 'ch5-flat',
      title: '微挑战 2：零斜率平衡',
      prompt: '调整散点分布，使线性回归直线的斜率接近水平（|m| ≤ 0.05）。',
      hint: '让左侧与右侧散点的平均高度大致持平即可消除斜率。',
    },
    {
      id: 'ch5-ortho',
      title: '微挑战 3：天然正交基',
      prompt: '在 2D Gram-Schmidt 模式下调整 v₁, v₂，使它们初始即正交（|cos θ| < 0.05）。',
      hint: '令点积 v₁·v₂ ≈ 0（例如 v₁ = (2, 0), v₂ = (0, 2) 或旋转至垂直）。',
    },
  ],

  mount(ctx: ChapterMountContext): ChapterInstance {
    let destroyed = false;
    let theme: ThemeMode = ctx.theme;

    let mode: SubMode = 'ls';
    let fitModel: FitModel = 'linear';
    let showResiduals = true;
    let points: Vec2[] = clonePoints2D(DEFAULT_LS_POINTS);

    let gsDim: 2 | 3 = 2;
    let gsVecs2D: [Vec2, Vec2] = [
      [...DEFAULT_GS_2D[0]],
      [...DEFAULT_GS_2D[1]],
    ];
    let gsVecs3D: [Vec3, Vec3, Vec3] = [
      [...DEFAULT_GS_3D[0]],
      [...DEFAULT_GS_3D[1]],
      [...DEFAULT_GS_3D[2]],
    ];
    let gsStep = 2;
    let gsAnimProgress = 1;
    let gsShowOrthonormal = true;

    let activeChallengeId: string | null = null;
    const animator = new Animator();

    let scene2d: Canvas2DScene | null = null;
    let scene3d: Camera3DScene | null = null;

    // UI refs
    let modeSeg: { setValue(v: string): void } | null = null;
    let lsContainer: HTMLElement | null = null;
    let gsContainer: HTMLElement | null = null;
    let modelSeg: { setValue(v: string): void } | null = null;
    let residualsToggle: { setChecked(c: boolean): void } | null = null;
    let gsDimSeg: { setValue(v: string): void } | null = null;
    let gsStepSlider: { setValue(v: number): void } | null = null;
    let gsOrthonormalToggle: { setChecked(c: boolean): void } | null = null;
    let gsVecInputsWrap: HTMLElement | null = null;
    let gsVecInputs: Array<{ setVector(v: VecN): void }> = [];

    function buildDesignMatrix(pts: Vec2[], model: FitModel): { A: Mat; b: VecN } {
      const A: Mat = pts.map(([x]) =>
        model === 'quadratic' ? [1, x, x * x] : [1, x]
      );
      const b: VecN = pts.map(([, y]) => y);
      return { A, b };
    }

    function getActiveGsVectors(): VecN[] {
      return gsDim === 2
        ? gsVecs2D.map((v) => [...v])
        : gsVecs3D.map((v) => [...v]);
    }

    function ensureScene(): void {
      if (destroyed) return;
      const want3D = mode === 'gs' && gsDim === 3;
      if (want3D) {
        if (scene2d) {
          scene2d.destroy();
          scene2d = null;
        }
        if (!scene3d) {
          scene3d = new Camera3DScene(ctx.canvasHost, {
            theme,
            distance: 9.2,
            onViewChange: () => renderScene(),
          });
        }
      } else {
        if (scene3d) {
          scene3d.destroy();
          scene3d = null;
        }
        if (!scene2d) {
          scene2d = new Canvas2DScene(ctx.canvasHost, {
            theme,
            scale: 58,
            onViewChange: () => renderScene(),
          });
        }
      }
    }

    function validateChallenge(): ChallengeValidation | null {
      if (!activeChallengeId) return null;

      if (activeChallengeId === 'ch5-r2') {
        if (mode !== 'ls') {
          return {
            passed: false,
            progress: 0,
            feedback: '请切换回「最小二乘拟合」模式并拖动散点。',
          };
        }
        const { A, b } = buildDesignMatrix(points, fitModel);
        const res = leastSquares(A, b);
        const passed = res.rSquared >= 0.95;
        const progress = clamp(res.rSquared / 0.95, 0, 1);
        return {
          passed,
          progress,
          feedback: passed
            ? `成功！当前 R² = ${res.rSquared.toFixed(3)} ≥ 0.95，散点已高度贴合模型。`
            : `当前 R² = ${res.rSquared.toFixed(3)}（目标 ≥ 0.95），请继续拉近偏离点。`,
        };
      }

      if (activeChallengeId === 'ch5-flat') {
        if (mode !== 'ls' || fitModel !== 'linear') {
          return {
            passed: false,
            progress: 0,
            feedback: '请在「最小二乘 · 一次线性」模式下完成挑战。',
          };
        }
        const { A, b } = buildDesignMatrix(points, 'linear');
        const res = leastSquares(A, b);
        const slope = res.xHat[1] ?? 0;
        const absSlope = Math.abs(slope);
        const passed = absSlope <= 0.05;
        const progress = clamp(1 - (absSlope - 0.05) / 1.0, 0, 1);
        return {
          passed,
          progress: passed ? 1 : progress,
          feedback: passed
            ? `成功！当前回归斜率 m = ${slope.toFixed(3)}，已几乎完全水平。`
            : `当前斜率 m = ${slope.toFixed(3)}（要求 |m| ≤ 0.05），请平衡左右两侧高度。`,
        };
      }

      if (activeChallengeId === 'ch5-ortho') {
        if (mode !== 'gs' || gsDim !== 2) {
          return {
            passed: false,
            progress: 0,
            feedback: '请切换到「Gram-Schmidt · 2D」模式并调整 v₁, v₂。',
          };
        }
        const [v1, v2] = gsVecs2D;
        const n1 = norm(v1);
        const n2 = norm(v2);
        if (n1 < 0.25 || n2 < 0.25) {
          return {
            passed: false,
            progress: 0,
            feedback: '请保持两个向量均非零（长度 ≥ 0.25）。',
          };
        }
        const cosVal = Math.abs(dot(v1, v2) / (n1 * n2));
        const projVec = project(v2, v1);
        const projLen = norm(projVec);
        const passed = cosVal < 0.05;
        const progress = clamp(1 - (cosVal - 0.05) / 0.85, 0, 1);
        return {
          passed,
          progress: passed ? 1 : progress,
          feedback: passed
            ? `成功！|cos θ| = ${cosVal.toFixed(3)}，投影长度仅 ${projLen.toFixed(3)}，基底已正交！`
            : `当前 |cos θ| = ${cosVal.toFixed(3)}，投影长度 ${projLen.toFixed(2)}（需 |cos θ| < 0.05）。`,
        };
      }

      return null;
    }

    function notifyChallenge(): void {
      ctx.onChallengeUpdate({
        activeChallengeId,
        validation: validateChallenge(),
      });
    }

    function renderLeastSquares2D(scene: Canvas2DScene): void {
      const pal = scene.getPalette();
      scene.clear();
      scene.drawGrid({ step: 1 });

      const handles: DragHandle2D[] = points.map((pt, idx) => ({
        id: `pt-${idx}`,
        pos: pt,
        radius: 13,
        color: pal.secondary,
        onDrag: (newPos) => {
          points[idx] = [
            clamp(Number(newPos[0].toFixed(2)), -6, 6),
            clamp(Number(newPos[1].toFixed(2)), -4.5, 4.5),
          ];
          renderAll();
          notifyChallenge();
        },
      }));
      scene.setHandles(handles);

      const { A, b } = buildDesignMatrix(points, fitModel);
      const res = leastSquares(A, b);
      const c0 = res.xHat[0] ?? 0;
      const c1 = res.xHat[1] ?? 0;
      const c2 = res.xHat[2] ?? 0;

      const evalHat = (x: number): number =>
        fitModel === 'quadratic' ? c0 + c1 * x + c2 * x * x : c0 + c1 * x;

      // Draw fitted curve / line
      if (fitModel === 'linear') {
        scene.drawInfiniteLine([0, c0], [1, c1], {
          color: pal.primary,
          width: 2.6,
        });
      } else {
        const samples = 96;
        const xMin = -6.5;
        const xMax = 6.5;
        for (let i = 0; i < samples; i++) {
          const xa = xMin + ((xMax - xMin) * i) / samples;
          const xb = xMin + ((xMax - xMin) * (i + 1)) / samples;
          scene.drawLine([xa, evalHat(xa)], [xb, evalHat(xb)], {
            color: pal.primary,
            width: 2.6,
          });
        }
      }

      // Residual drop-lines and data points
      points.forEach(([x, y], idx) => {
        const yHat = evalHat(x);
        if (showResiduals) {
          scene.drawLine([x, y], [x, yHat], {
            color: pal.accent,
            width: 1.8,
            dashed: true,
          });
          scene.drawPoint([x, yHat], {
            radius: 3.5,
            color: pal.primary,
          });
        }
        scene.drawPoint([x, y], {
          radius: 5.5,
          color: pal.secondary,
          stroke: pal.bg,
          label: `P${idx + 1}`,
        });
      });

      scene.drawHandles();
      scene.drawLegend([
        { label: '可拖动散点 (xᵢ, yᵢ)', color: pal.secondary },
        {
          label: fitModel === 'linear' ? '最小二乘直线 ŷ = c₀ + c₁x' : '二次多项式拟合 ŷ',
          color: pal.primary,
        },
        { label: `残差 ||e||₂ = ${res.residualNorm.toFixed(2)}`, color: pal.accent },
      ]);
    }

    function renderGramSchmidt2D(scene: Canvas2DScene): void {
      const pal = scene.getPalette();
      scene.clear();
      scene.drawGrid({ step: 1 });

      const handles: DragHandle2D[] = gsVecs2D.map((vec, idx) => ({
        id: `gs2-${idx}`,
        pos: vec,
        radius: 14,
        color: idx === 0 ? pal.primary : pal.secondary,
        onDrag: (newPos) => {
          gsVecs2D[idx] = [
            clamp(Number(newPos[0].toFixed(2)), -5, 5),
            clamp(Number(newPos[1].toFixed(2)), -4.5, 4.5),
          ];
          gsVecInputs[idx]?.setVector([...gsVecs2D[idx]]);
          renderAll();
          notifyChallenge();
        },
      }));
      scene.setHandles(handles);

      const gs = gramSchmidtWithSteps(gsVecs2D);
      const t = easeInOutCubic(gsAnimProgress);

      // Draw original vectors faded
      gsVecs2D.forEach((v, i) => {
        scene.drawVector([0, 0], v, {
          color: i === 0 ? pal.primary : pal.secondary,
          width: 2,
          dashed: true,
          alpha: 0.45,
          label: `v${i + 1}`,
        });
      });

      // Step 1: q1 / u1
      const s0 = gs.steps[0];
      if (gsStep >= 1 && s0 && !s0.dependent) {
        const target0 = gsShowOrthonormal ? s0.orthonormal : s0.orthogonal;
        const cur0 =
          gsStep === 1
            ? (lerpVec(s0.inputVector, target0, t) as Vec2)
            : (target0 as Vec2);
        scene.drawVector([0, 0], cur0, {
          color: pal.positive,
          width: 2.8,
          label: gsShowOrthonormal ? 'q₁' : 'u₁',
        });
      }

      // Step 2: projection of v2 onto q1 and u2 / q2
      const s1 = gs.steps[1];
      if (gsStep >= 2 && s1) {
        const proj = (s1.projections[0] ?? [0, 0]) as Vec2;
        if (norm(proj) > 1e-4) {
          scene.drawVector([0, 0], proj, {
            color: pal.purple,
            width: 2.2,
            label: 'proj',
          });
          scene.drawLine(gsVecs2D[1], proj, {
            color: pal.textMuted,
            width: 1.5,
            dashed: true,
          });
        }

        if (!s1.dependent) {
          const target1 = gsShowOrthonormal ? s1.orthonormal : s1.orthogonal;
          const start1 = s1.inputVector;
          const cur1 =
            gsStep === 2
              ? (lerpVec(start1, target1, t) as Vec2)
              : (target1 as Vec2);
          scene.drawVector([0, 0], cur1, {
            color: pal.accent,
            width: 2.8,
            label: gsShowOrthonormal ? 'q₂' : 'u₂',
          });

          // Draw right angle marker between q1 and u2
          const q1 = gs.orthonormal[0] as Vec2 | undefined;
          const q2 = gs.orthonormal[1] as Vec2 | undefined;
          if (q1 && q2 && t > 0.75) {
            const sz = 0.25;
            const pA: Vec2 = [q1[0] * sz, q1[1] * sz];
            const pB: Vec2 = [(q1[0] + q2[0]) * sz, (q1[1] + q2[1]) * sz];
            const pC: Vec2 = [q2[0] * sz, q2[1] * sz];
            scene.drawLine(pA, pB, { color: pal.positive, width: 1.4 });
            scene.drawLine(pB, pC, { color: pal.positive, width: 1.4 });
          }
        }
      }

      scene.drawHandles();
      scene.drawLegend([
        { label: '原始斜交向量 v₁, v₂ (可拖动)', color: pal.secondary },
        { label: '投影分量 proj', color: pal.purple },
        { label: gsShowOrthonormal ? '标准正交基 q₁, q₂' : '正交向量 u₁, u₂', color: pal.positive },
      ]);
    }

    function renderGramSchmidt3D(scene: Camera3DScene): void {
      const pal = scene.getPalette();
      scene.clear();
      scene.drawGridPlane3D(3, 0);
      scene.drawAxes3D(3.2);

      const handles: DragHandle3D[] = gsVecs3D.map((v, idx) => ({
        id: `gs3-${idx}`,
        pos: v,
        color: idx === 0 ? pal.primary : idx === 1 ? pal.secondary : pal.purple,
        label: `v${idx + 1}`,
        onDrag: (newPos) => {
          gsVecs3D[idx] = [
            clamp(Number(newPos[0].toFixed(2)), -3.5, 3.5),
            clamp(Number(newPos[1].toFixed(2)), -3.5, 3.5),
            clamp(Number(newPos[2].toFixed(2)), -3.5, 3.5),
          ];
          gsVecInputs[idx]?.setVector([...gsVecs3D[idx]]);
          renderAll();
          notifyChallenge();
        },
      }));
      scene.setHandles(handles);

      const gs = gramSchmidtWithSteps(gsVecs3D);
      const t = easeInOutCubic(gsAnimProgress);

      // Original vectors
      gsVecs3D.forEach((v, i) => {
        scene.drawVector3D([0, 0, 0], v, {
          color: i === 0 ? pal.primary : i === 1 ? pal.secondary : pal.purple,
          width: 1.8,
          alpha: 0.45,
        });
      });

      // Span plane of q1, q2 if available
      if (gsStep >= 2 && gs.orthonormal.length >= 2) {
        scene.drawPlaneSpan3D(
          gs.orthonormal[0] as Vec3,
          gs.orthonormal[1] as Vec3,
          {
            scale: 2.0,
            fill: pal.surfacePos,
            stroke: pal.primary,
            alpha: 0.35,
          }
        );
      }

      const stepColors = [pal.positive, pal.accent, pal.secondary];
      for (let i = 0; i < Math.min(gsStep, gs.steps.length); i++) {
        const st = gs.steps[i];
        // Show projection shadow for active step
        if (i === gsStep - 1 && st.projections.length > 0) {
          let sumProj: Vec3 = [0, 0, 0];
          for (const p of st.projections) {
            sumProj = [sumProj[0] + p[0], sumProj[1] + p[1], sumProj[2] + p[2]];
          }
          scene.drawVector3D([0, 0, 0], sumProj, {
            color: pal.purple,
            width: 2,
            alpha: 0.9,
            label: 'proj',
          });
          scene.drawLine3D(st.inputVector as Vec3, sumProj, {
            color: pal.textMuted,
            width: 1.5,
            dashed: true,
          });
        }

        if (!st.dependent) {
          const target = gsShowOrthonormal ? st.orthonormal : st.orthogonal;
          const cur =
            i === gsStep - 1
              ? (lerpVec(st.inputVector, target, t) as Vec3)
              : (target as Vec3);
          scene.drawVector3D([0, 0, 0], cur, {
            color: stepColors[i],
            width: 2.8,
            label: `${gsShowOrthonormal ? 'q' : 'u'}${i + 1}`,
          });
        }
      }

      scene.drawHandles();
      scene.render();
    }

    function renderScene(): void {
      if (destroyed) return;
      ensureScene();
      if (mode === 'ls' && scene2d) {
        renderLeastSquares2D(scene2d);
      } else if (mode === 'gs' && gsDim === 2 && scene2d) {
        renderGramSchmidt2D(scene2d);
      } else if (mode === 'gs' && gsDim === 3 && scene3d) {
        renderGramSchmidt3D(scene3d);
      }
    }

    function renderMathPanel(): void {
      if (destroyed) return;
      if (mode === 'ls') {
        const { A, b } = buildDesignMatrix(points, fitModel);
        const res = leastSquares(A, b);
        const Atb = matMul(matTranspose(A), b.map((v) => [v])).map((r) => r[0]);
        const c0 = res.xHat[0] ?? 0;
        const c1 = res.xHat[1] ?? 0;
        const c2 = res.xHat[2] ?? 0;
        const eqLatex =
          fitModel === 'linear'
            ? `\\hat{y} = ${fmtNum(c0)} ${c1 >= 0 ? '+' : '-'} ${fmtNum(Math.abs(c1))}x`
            : `\\hat{y} = ${fmtNum(c0)} ${c1 >= 0 ? '+' : '-'} ${fmtNum(Math.abs(c1))}x ${c2 >= 0 ? '+' : '-'} ${fmtNum(Math.abs(c2))}x^2`;

        ctx.mathHost.innerHTML = `
          <div class="math-block">
            <div class="math-label">正规方程 (Normal Equations)</div>
            ${mathToHtml(`(A^T A)\\hat{x} = A^T b`, true)}
            ${mathToHtml(`${matToLatex(res.normalMatrix)} \\hat{x} = ${vecToLatex(Atb)} \\implies \\hat{x} = ${vecToLatex(res.xHat)}`, true)}
          </div>
          <div class="math-block">
            <div class="math-label">拟合结果与正交残差</div>
            ${mathToHtml(eqLatex, true)}
            ${mathToHtml(`\\|e\\|_2 = \\|b - A\\hat{x}\\|_2 = ${fmtNum(res.residualNorm, 3)}, \\quad R^2 = ${fmtNum(res.rSquared, 4)}`, true)}
            ${mathToHtml(`A^T e = ${vecToLatex(matMul(matTranspose(A), res.residual.map((v) => [v])).map((r) => r[0]))} \\approx 0`, true)}
          </div>
        `;
      } else {
        const vecs = getActiveGsVectors();
        const gs = gramSchmidtWithSteps(vecs);
        const stepIdx = clamp(gsStep - 1, 0, Math.max(0, gs.steps.length - 1));
        const activeStep = gs.steps[stepIdx];
        const qtq =
          gs.orthonormal.length > 0
            ? matMul(matTranspose(gs.qMatrix), gs.qMatrix)
            : [];

        ctx.mathHost.innerHTML = `
          <div class="math-block">
            <div class="math-label">当前正交化步骤 (第 ${stepIdx + 1} / ${gs.steps.length} 步)</div>
            ${activeStep ? mathToHtml(activeStep.latex, true) : ''}
          </div>
          <div class="math-block">
            <div class="math-label">QR 分解与正交性验证</div>
            ${gs.orthonormal.length > 0 ? mathToHtml(`Q = ${matToLatex(gs.qMatrix)}, \\quad R = ${matToLatex(gs.rMatrix)}`, true) : mathToHtml('\\text{向量全部线性相关}', true)}
            ${qtq.length > 0 ? mathToHtml(`Q^T Q = ${matToLatex(qtq)}`, true) : ''}
          </div>
        `;
      }
    }

    function renderAll(): void {
      renderScene();
      renderMathPanel();
    }

    function rebuildGsVecInputs(): void {
      if (!gsVecInputsWrap) return;
      gsVecInputsWrap.innerHTML = '';
      gsVecInputs = [];
      const vecs = getActiveGsVectors();
      vecs.forEach((v, idx) => {
        const ctrl = ctx.ui.createVectorInput(gsVecInputsWrap!, {
          label: `输入向量 v${idx + 1}`,
          vector: v,
          min: -5,
          max: 5,
          step: 0.1,
          onChange: (nv) => {
            if (gsDim === 2) {
              gsVecs2D[idx] = [nv[0] ?? 0, nv[1] ?? 0];
            } else {
              gsVecs3D[idx] = [nv[0] ?? 0, nv[1] ?? 0, nv[2] ?? 0];
            }
            renderAll();
            notifyChallenge();
          },
        });
        gsVecInputs.push(ctrl);
      });
    }

    function syncControlVisibility(): void {
      if (lsContainer) {
        const card = (lsContainer.parentElement as HTMLElement | null) ?? lsContainer;
        card.style.display = mode === 'ls' ? '' : 'none';
        lsContainer.style.display = mode === 'ls' ? '' : 'none';
      }
      if (gsContainer) {
        const card = (gsContainer.parentElement as HTMLElement | null) ?? gsContainer;
        card.style.display = mode === 'gs' ? '' : 'none';
        gsContainer.style.display = mode === 'gs' ? '' : 'none';
      }
    }

    function playGsAnimation(): void {
      const total = gsDim === 2 ? 2 : 3;
      if (gsStep === 0) gsStep = 1;
      gsStepSlider?.setValue(gsStep);
      gsAnimProgress = 0;
      animator.tween(
        650,
        (p) => {
          gsAnimProgress = p;
          renderScene();
        },
        () => {
          gsAnimProgress = 1;
          if (gsStep < total) {
            gsStep++;
            gsStepSlider?.setValue(gsStep);
            renderMathPanel();
            playGsAnimation();
          } else {
            renderAll();
          }
        }
      );
    }

    // Build controls UI
    const secMode = ctx.ui.createSection(ctx.controlsHost, '实验子模式');
    modeSeg = ctx.ui.createSegmentedControl(secMode, {
      options: [
        { value: 'ls', label: '最小二乘拟合' },
        { value: 'gs', label: 'Gram-Schmidt 正交化' },
      ],
      value: mode,
      onChange: (val) => {
        animator.cancel();
        mode = val as SubMode;
        syncControlVisibility();
        renderAll();
        notifyChallenge();
      },
    });

    // LS Controls
    lsContainer = ctx.ui.createSection(ctx.controlsHost, '最小二乘参数与散点');
    modelSeg = ctx.ui.createSegmentedControl(lsContainer, {
      label: '回归模型',
      options: [
        { value: 'linear', label: '一次线性' },
        { value: 'quadratic', label: '二次抛物线' },
      ],
      value: fitModel,
      onChange: (val) => {
        fitModel = val as FitModel;
        renderAll();
        notifyChallenge();
      },
    });
    residualsToggle = ctx.ui.createToggle(lsContainer, {
      label: '显示正交残差垂线',
      checked: showResiduals,
      onChange: (checked) => {
        showResiduals = checked;
        renderScene();
      },
    });
    ctx.ui.createButtonGroup(lsContainer, [
      {
        id: 'add-pt',
        label: '+ 添加散点',
        variant: 'secondary',
        onClick: () => {
          if (points.length >= 10) return;
          const x = Number(((points.length % 5) - 2 + 0.3 * points.length).toFixed(2));
          const y = Number((0.6 * x + (points.length % 2 === 0 ? 0.8 : -0.6)).toFixed(2));
          points.push([clamp(x, -4, 4), clamp(y, -3.5, 3.5)]);
          renderAll();
          notifyChallenge();
        },
      },
      {
        id: 'del-pt',
        label: '- 删除末点',
        variant: 'ghost',
        onClick: () => {
          if (points.length <= 3) return;
          points.pop();
          renderAll();
          notifyChallenge();
        },
      },
      {
        id: 'reset-pt',
        label: '重置散点',
        variant: 'ghost',
        onClick: () => {
          points = clonePoints2D(DEFAULT_LS_POINTS);
          renderAll();
          notifyChallenge();
        },
      },
    ]);

    // GS Controls
    gsContainer = ctx.ui.createSection(ctx.controlsHost, 'Gram-Schmidt 正交化控制');
    gsDimSeg = ctx.ui.createSegmentedControl(gsContainer, {
      label: '空间维度',
      options: [
        { value: '2', label: '2D 平面' },
        { value: '3', label: '3D 空间' },
      ],
      value: String(gsDim),
      onChange: (val) => {
        animator.cancel();
        gsDim = val === '3' ? 3 : 2;
        gsStep = gsDim;
        gsAnimProgress = 1;
        gsStepSlider?.setValue(gsStep);
        rebuildGsVecInputs();
        renderAll();
        notifyChallenge();
      },
    });
    gsStepSlider = ctx.ui.createSlider(gsContainer, {
      label: '正交化进度步数',
      min: 1,
      max: 3,
      step: 1,
      value: gsStep,
      onChange: (v) => {
        animator.cancel();
        gsStep = clamp(Math.round(v), 1, gsDim);
        gsAnimProgress = 1;
        renderAll();
      },
    });
    gsOrthonormalToggle = ctx.ui.createToggle(gsContainer, {
      label: '归一化为单位正交基 qₖ',
      checked: gsShowOrthonormal,
      onChange: (checked) => {
        gsShowOrthonormal = checked;
        renderAll();
      },
    });
    ctx.ui.createButtonGroup(gsContainer, [
      {
        id: 'gs-play',
        label: '播放正交化动画',
        variant: 'primary',
        onClick: () => {
          gsStep = 1;
          playGsAnimation();
        },
      },
      {
        id: 'gs-next',
        label: '下一步',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          gsStep = clamp(gsStep + 1, 1, gsDim);
          gsStepSlider?.setValue(gsStep);
          gsAnimProgress = 0;
          animator.tween(450, (p) => {
            gsAnimProgress = p;
            renderScene();
          });
          renderMathPanel();
        },
      },
    ]);
    gsVecInputsWrap = document.createElement('div');
    gsContainer.appendChild(gsVecInputsWrap);
    rebuildGsVecInputs();

    syncControlVisibility();
    renderAll();

    return {
      applyPreset(presetId: string): void {
        animator.cancel();
        activeChallengeId = null;
        ctx.onChallengeUpdate({ activeChallengeId: null, validation: null });

        if (presetId === 'noisy-linear') {
          mode = 'ls';
          fitModel = 'linear';
          points = clonePoints2D(DEFAULT_LS_POINTS);
        } else if (presetId === 'perfect-fit') {
          mode = 'ls';
          fitModel = 'linear';
          points = clonePoints2D(PERFECT_LS_POINTS);
        } else if (presetId === 'gs-2d') {
          mode = 'gs';
          gsDim = 2;
          gsVecs2D = [
            [...DEFAULT_GS_2D[0]],
            [...DEFAULT_GS_2D[1]],
          ];
          gsStep = 2;
          gsAnimProgress = 1;
        } else if (presetId === 'gs-3d') {
          mode = 'gs';
          gsDim = 3;
          gsVecs3D = [
            [...DEFAULT_GS_3D[0]],
            [...DEFAULT_GS_3D[1]],
            [...DEFAULT_GS_3D[2]],
          ];
          gsStep = 3;
          gsAnimProgress = 1;
        }

        modeSeg?.setValue(mode);
        modelSeg?.setValue(fitModel);
        gsDimSeg?.setValue(String(gsDim));
        gsStepSlider?.setValue(gsStep);
        rebuildGsVecInputs();
        syncControlVisibility();
        renderAll();
      },

      startChallenge(challengeId: string | null): void {
        animator.cancel();
        activeChallengeId = challengeId;

        if (challengeId === 'ch5-r2') {
          // Deterministic non-passing initial state (low R^2)
          mode = 'ls';
          fitModel = 'linear';
          points = [
            [-2.5, 2.0],
            [-1.2, -1.8],
            [0.0, 2.2],
            [1.3, -1.9],
            [2.5, 1.5],
          ];
        } else if (challengeId === 'ch5-flat') {
          // Deterministic non-passing initial state (steep slope ~ 1.0)
          mode = 'ls';
          fitModel = 'linear';
          points = [
            [-2.5, -2.2],
            [-1.0, -1.0],
            [0.0, 0.2],
            [1.2, 1.1],
            [2.5, 2.4],
          ];
        } else if (challengeId === 'ch5-ortho') {
          // Deterministic non-passing initial state (skewed basis)
          mode = 'gs';
          gsDim = 2;
          gsVecs2D = [
            [2.2, 0.0],
            [1.8, 1.4],
          ];
          gsStep = 2;
          gsAnimProgress = 1;
        }

        modeSeg?.setValue(mode);
        modelSeg?.setValue(fitModel);
        gsDimSeg?.setValue(String(gsDim));
        gsStepSlider?.setValue(gsStep);
        rebuildGsVecInputs();
        syncControlVisibility();
        renderAll();
        notifyChallenge();
      },

      getChallengeValidation(): ChallengeValidation | null {
        return validateChallenge();
      },

      getShareState(): ChapterShareState {
        return {
          mode,
          fitModel,
          showResiduals,
          points: clonePoints2D(points),
          gsDim,
          gsVecs2D: gsVecs2D.map((v) => [v[0], v[1]]),
          gsVecs3D: gsVecs3D.map((v) => [v[0], v[1], v[2]]),
          gsStep,
          gsShowOrthonormal,
        };
      },

      applyShareState(raw: ChapterShareState): void {
        animator.cancel();
        if (!raw || typeof raw !== 'object') return;

        mode = asEnum(raw.mode, ['ls', 'gs'] as const, mode);
        fitModel = asEnum(raw.fitModel, ['linear', 'quadratic'] as const, fitModel);
        showResiduals = asBoolean(raw.showResiduals, showResiduals);
        points = asPointList2D(raw.points, 3, 10, points, -6, 6, -4.5, 4.5);

        if (raw.gsDim === 2 || raw.gsDim === 3) {
          gsDim = raw.gsDim;
        }
        if (Array.isArray(raw.gsVecs2D) && raw.gsVecs2D.length === 2) {
          const v0 = asNumberVector(raw.gsVecs2D[0], 2, gsVecs2D[0], -5, 5);
          const v1 = asNumberVector(raw.gsVecs2D[1], 2, gsVecs2D[1], -5, 5);
          gsVecs2D = [
            [v0[0], v0[1]],
            [v1[0], v1[1]],
          ];
        }
        if (Array.isArray(raw.gsVecs3D) && raw.gsVecs3D.length === 3) {
          const v0 = asNumberVector(raw.gsVecs3D[0], 3, gsVecs3D[0], -5, 5);
          const v1 = asNumberVector(raw.gsVecs3D[1], 3, gsVecs3D[1], -5, 5);
          const v2 = asNumberVector(raw.gsVecs3D[2], 3, gsVecs3D[2], -5, 5);
          gsVecs3D = [
            [v0[0], v0[1], v0[2]],
            [v1[0], v1[1], v1[2]],
            [v2[0], v2[1], v2[2]],
          ];
        }
        gsStep = asInt(raw.gsStep, clamp(gsStep, 1, gsDim), 1, gsDim);
        gsAnimProgress = 1;
        gsShowOrthonormal = asBoolean(raw.gsShowOrthonormal, gsShowOrthonormal);

        modeSeg?.setValue(mode);
        modelSeg?.setValue(fitModel);
        residualsToggle?.setChecked(showResiduals);
        gsDimSeg?.setValue(String(gsDim));
        gsStepSlider?.setValue(gsStep);
        gsOrthonormalToggle?.setChecked(gsShowOrthonormal);
        rebuildGsVecInputs();
        syncControlVisibility();
        renderAll();
        notifyChallenge();
      },

      setTheme(nextTheme: ThemeMode): void {
        theme = nextTheme;
        scene2d?.setTheme(nextTheme);
        scene3d?.setTheme(nextTheme);
        renderScene();
      },

      exportPNG(filename = 'ch5-orthogonality.png'): void {
        if (scene3d) {
          scene3d.exportPNG(filename);
        } else {
          scene2d?.exportPNG(filename);
        }
      },

      resize(): void {
        scene2d?.resize();
        scene3d?.resize();
        renderScene();
      },

      playDemo(): void {
        animator.cancel();
        if (mode !== 'gs') {
          mode = 'gs';
          gsDim = 2;
          modeSeg?.setValue('gs');
          gsDimSeg?.setValue('2');
          syncControlVisibility();
        }
        gsStep = gsDim;
        gsStepSlider?.setValue(gsStep);
        gsAnimProgress = 0;
        renderAll();
        animator.tween(1600, (t) => {
          gsAnimProgress = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          renderScene();
        }, () => {
          gsAnimProgress = 1;
          renderAll();
        });
      },

      destroy(): void {
        destroyed = true;
        animator.destroy();
        scene2d?.destroy();
        scene2d = null;
        scene3d?.destroy();
        scene3d = null;
        ctx.controlsHost.innerHTML = '';
        ctx.mathHost.innerHTML = '';
        ctx.canvasHost.innerHTML = '';
      },
    };
  },
};
