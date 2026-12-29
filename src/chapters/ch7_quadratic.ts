import {
  classifyQuadraticForm,
  eigenSymmetric,
  evalQuadraticForm,
  inertiaIndices,
  leadingPrincipalMinors,
} from '../core/linalg';
import { asBoolean, asEnum, asFiniteNumber } from '../core/share';
import type {
  ChallengeValidation,
  ChapterInstance,
  ChapterModule,
  ChapterMountContext,
  ChapterShareState,
  Mat,
  QuadraticDefiniteness,
  ThemeMode,
  Vec2,
} from '../core/types';
import { Animator, clamp } from '../engine/animator';
import { Camera3DScene } from '../engine/camera3d';
import { fmtNum, matToLatex, mathToHtml } from '../ui/katex';

type EditMode = 'entries' | 'spectral';

const DEFINITENESS_LABELS: Record<
  QuadraticDefiniteness,
  { zh: string; en: string; colorKey: 'positive' | 'primary' | 'accent' | 'purple' | 'secondary' }
> = {
  'positive-definite': { zh: '正定 (Positive Definite)', en: 'PD', colorKey: 'positive' },
  'positive-semidefinite': { zh: '半正定 (Positive Semidefinite)', en: 'PSD', colorKey: 'primary' },
  'negative-definite': { zh: '负定 (Negative Definite)', en: 'ND', colorKey: 'accent' },
  'negative-semidefinite': { zh: '半负定 (Negative Semidefinite)', en: 'NSD', colorKey: 'purple' },
  indefinite: { zh: '不定 (Indefinite)', en: 'Indef', colorKey: 'secondary' },
};

function extractContourSegments(
  fn: (x: number, y: number) => number,
  level: number,
  range: number,
  steps: number
): Array<[Vec2, Vec2]> {
  const segs: Array<[Vec2, Vec2]> = [];
  const h = (2 * range) / steps;
  const vals: number[][] = [];
  for (let i = 0; i <= steps; i++) {
    const row: number[] = [];
    const x = -range + i * h;
    for (let j = 0; j <= steps; j++) {
      const y = -range + j * h;
      row.push(fn(x, y) - level);
    }
    vals.push(row);
  }

  const interp = (
    p1: Vec2,
    p2: Vec2,
    v1: number,
    v2: number
  ): Vec2 => {
    const denom = v2 - v1;
    if (Math.abs(denom) < 1e-10) return [(p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5];
    const t = clamp(-v1 / denom, 0, 1);
    return [p1[0] + t * (p2[0] - p1[0]), p1[1] + t * (p2[1] - p1[1])];
  };

  for (let i = 0; i < steps; i++) {
    const x0 = -range + i * h;
    const x1 = x0 + h;
    for (let j = 0; j < steps; j++) {
      const y0 = -range + j * h;
      const y1 = y0 + h;
      const v00 = vals[i][j];
      const v10 = vals[i + 1][j];
      const v11 = vals[i + 1][j + 1];
      const v01 = vals[i][j + 1];

      const crossings: Vec2[] = [];
      if ((v00 >= 0) !== (v10 >= 0)) crossings.push(interp([x0, y0], [x1, y0], v00, v10));
      if ((v10 >= 0) !== (v11 >= 0)) crossings.push(interp([x1, y0], [x1, y1], v10, v11));
      if ((v11 >= 0) !== (v01 >= 0)) crossings.push(interp([x1, y1], [x0, y1], v11, v01));
      if ((v01 >= 0) !== (v00 >= 0)) crossings.push(interp([x0, y1], [x0, y0], v01, v00));

      if (crossings.length >= 2) {
        segs.push([crossings[0], crossings[1]]);
        if (crossings.length === 4) {
          segs.push([crossings[2], crossings[3]]);
        }
      }
    }
  }
  return segs;
}

export const ch7Quadratic: ChapterModule = {
  id: 'ch7',
  number: 7,
  title: '二次型、惯性定理与正定性',
  shortTitle: '二次型',
  titleEn: 'Quadratic Forms, Inertia & Definiteness',
  subtitle: '三维二次曲面 z = xᵀAx、z = 0 等高线投影与主轴对角化形态演变',
  tags: ['二次型', '正定性', '惯性指数', '主轴定理'],
  intuition: {
    headline: '特征值的正负号，直接决定曲面是碗、马鞍还是倒扣穹顶',
    formula: 'f(\\mathbf{x}) = \\mathbf{x}^T A \\mathbf{x} = \\lambda_1 y_1^2 + \\lambda_2 y_2^2',
    summary: '经过正交旋转消去交叉项 x₁x₂ 后，二次型就变成了两个互相垂直方向上的抛物线叠加——全正成碗（正定），一正一负成马鞍（不定）。',
    keyPoints: [
      { title: '正定判别（Sylvester 准则）', body: '各阶顺序主子式全 > 0 ⇔ 所有特征值 > 0 ⇔ 唯一全局最小值在原点。' },
      { title: '惯性定理', body: '不论怎么可逆配方法化标准形，正项个数 p、负项个数 q 和零项个数 z 永不改变。' },
      { title: '交叉项 a₁₂ 的几何意义', body: '交叉项不改变形状类型，只负责把主轴方向旋转倾斜。' },
    ],
  },
  presets: [
    {
      id: 'pos-def',
      label: '正定椭圆抛物面',
      description: 'λ₁, λ₂ > 0，顺序主子式 Δ₁ > 0, Δ₂ > 0，曲面呈向上开口的椭圆碗',
    },
    {
      id: 'indef-saddle',
      label: '不定双曲马鞍面',
      description: 'λ₁ > 0, λ₂ < 0，Δ₂ < 0，一个主轴向上弯曲、另一个向下弯曲',
    },
    {
      id: 'pos-semidef',
      label: '半正定退化柱面',
      description: 'λ₁ > 0, λ₂ = 0，存在零特征方向，沿该方向曲面高度恒为零',
    },
    {
      id: 'neg-def',
      label: '负定倒扣穹顶',
      description: 'λ₁, λ₂ < 0，Δ₁ < 0, Δ₂ > 0，曲面在原点取得严格极大值',
    },
  ],
  challenges: [
    {
      id: 'ch7-saddle',
      title: '微挑战 1：将碗面掰弯为马鞍面',
      prompt: '增大交叉项 |a₁₂|（或调节矩阵元素），使正定碗面翻转为不定马鞍面（Δ₂ < -0.1）。',
      hint: '因为 Δ₂ = a₁₁a₂₂ - a₁₂²，只要让 |a₁₂| > √(a₁₁a₂₂)（例如 a₁₂ ≥ 1.1），就会产生负特征值！',
    },
    {
      id: 'ch7-psd',
      title: '微挑战 2：构造半正定退化柱面',
      prompt: '构造正惯性指数 p = 1、零惯性指数 z = 1 的半正定抛物柱面。',
      hint: '可以在「矩阵元素」模式令 a₁₁a₂₂ = a₁₂²（如 a₁₁=1, a₁₂=1, a₂₂=1），或切到「特征值+旋转」模式令 λ₁ > 0.2, λ₂ = 0。',
    },
    {
      id: 'ch7-nd',
      title: '微挑战 3：翻转穹顶为负定',
      prompt: '构造一个负定二次型（惯性指数 p = 0, q = 2）。',
      hint: '使两个特征值均严格小于 0（即 Δ₁ = a₁₁ < 0 且 Δ₂ > 0）。',
    },
  ],

  mount(ctx: ChapterMountContext): ChapterInstance {
    let destroyed = false;
    let theme: ThemeMode = ctx.theme;

    let editMode: EditMode = 'entries';
    let a11 = 2.0;
    let a12 = 0.5;
    let a22 = 1.5;

    let lambda1 = 2.3;
    let lambda2 = 1.2;
    let angleDeg = 31.7;

    let showContoursOnPlane = true;
    let showContourInset = true;
    let activeChallengeId: string | null = null;
    const animator = new Animator();

    const scene = new Camera3DScene(ctx.canvasHost, {
      theme,
      yaw: Math.PI * 0.25,
      pitch: 0.44,
      distance: 11.4,
      target: [0, 0, 0.35],
      onViewChange: () => renderScene(),
    });

    // UI refs
    let editSeg: { setValue(v: string): void } | null = null;
    let entriesWrap: HTMLElement | null = null;
    let spectralWrap: HTMLElement | null = null;
    let sA11: { setValue(v: number): void } | null = null;
    let sA12: { setValue(v: number): void } | null = null;
    let sA22: { setValue(v: number): void } | null = null;
    let sL1: { setValue(v: number): void } | null = null;
    let sL2: { setValue(v: number): void } | null = null;
    let sTheta: { setValue(v: number): void } | null = null;
    let contoursPlaneToggle: { setChecked(c: boolean): void } | null = null;
    let contourInsetToggle: { setChecked(c: boolean): void } | null = null;

    function getMatrix(): Mat {
      return [
        [a11, a12],
        [a12, a22],
      ];
    }

    function syncSpectralFromEntries(): void {
      const eig = eigenSymmetric(getMatrix());
      lambda1 = Number(eig.eigenvalues[0].toFixed(2));
      lambda2 = Number(eig.eigenvalues[1].toFixed(2));
      const v0 = eig.eigenvectors[0] ?? [1, 0];
      let deg = (Math.atan2(v0[1], v0[0]) * 180) / Math.PI;
      if (deg < -90) deg += 180;
      if (deg > 90) deg -= 180;
      angleDeg = Number(deg.toFixed(1));
      sL1?.setValue(lambda1);
      sL2?.setValue(lambda2);
      sTheta?.setValue(angleDeg);
    }

    function syncEntriesFromSpectral(): void {
      const rad = (angleDeg * Math.PI) / 180;
      const c = Math.cos(rad);
      const s = Math.sin(rad);
      a11 = Number((lambda1 * c * c + lambda2 * s * s).toFixed(3));
      a12 = Number(((lambda1 - lambda2) * c * s).toFixed(3));
      a22 = Number((lambda1 * s * s + lambda2 * c * c).toFixed(3));
      sA11?.setValue(Number(a11.toFixed(2)));
      sA12?.setValue(Number(a12.toFixed(2)));
      sA22?.setValue(Number(a22.toFixed(2)));
    }

    function setEntries(n11: number, n12: number, n22: number): void {
      a11 = n11;
      a12 = n12;
      a22 = n22;
      sA11?.setValue(a11);
      sA12?.setValue(a12);
      sA22?.setValue(a22);
      syncSpectralFromEntries();
    }

    function validateChallenge(): ChallengeValidation | null {
      if (!activeChallengeId) return null;
      const A = getMatrix();
      const minors = leadingPrincipalMinors(A, 1e-4);
      const inertia = inertiaIndices(A, 0.03);
      const def = classifyQuadraticForm(A, 0.03);

      if (activeChallengeId === 'ch7-saddle') {
        const d2 = minors[1] ?? 0;
        const passed = def === 'indefinite' && d2 < -0.1;
        const progress = passed ? 1 : clamp(1 - (d2 + 0.1) / 1.5, 0, 0.9);
        return {
          passed,
          progress,
          feedback: passed
            ? `成功！Δ₂ = ${d2.toFixed(2)} < 0，曲面已翻转为不定马鞍面。`
            : `当前 Δ₂ = ${d2.toFixed(2)}（要求 Δ₂ < -0.1），请增大 |a₁₂| 或改变对角元符号。`,
        };
      }

      if (activeChallengeId === 'ch7-psd') {
        const passed = inertia.positive === 1 && inertia.zero === 1 && inertia.negative === 0;
        const minEig = Math.min(...inertia.eigenvalues.map(Math.abs));
        const progress = passed ? 1 : clamp(1 - minEig / 1.5, 0, 0.9);
        return {
          passed,
          progress,
          feedback: passed
            ? `成功！惯性指数 (p, q, z) = (1, 0, 1)，构成半正定抛物柱面！`
            : `当前惯性指数 (${inertia.positive}, ${inertia.negative}, ${inertia.zero})，需构造 p = 1, z = 1（即恰有一个特征值为 0，另一个 > 0）。`,
        };
      }

      if (activeChallengeId === 'ch7-nd') {
        const passed = inertia.positive === 0 && inertia.negative === 2;
        const maxEig = Math.max(...inertia.eigenvalues);
        const progress = passed ? 1 : clamp(1 - Math.max(0, maxEig + 0.05) / 2.5, 0, 0.9);
        return {
          passed,
          progress,
          feedback: passed
            ? `成功！惯性指数 (p, q, z) = (0, 2, 0)，曲面为负定倒扣穹顶！`
            : `当前惯性指数 (${inertia.positive}, ${inertia.negative}, ${inertia.zero})，需使 p = 0, q = 2（所有特征值严格为负）。`,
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

    function drawContourInsetOverlay(): void {
      if (!showContourInset) return;
      const c2d = scene.getContext();
      const { width, height } = scene.getSize();
      if (!c2d || width < 320 || height < 240) return;

      const pal = scene.getPalette();
      const size = clamp(Math.floor(Math.min(width, height) * 0.25), 112, 168);
      const pad = 12;
      const x0 = width - size - pad;
      const y0 = pad;
      const range = 2.2;
      const A = getMatrix();
      const qFn = (x: number, y: number): number => evalQuadraticForm(A, [x, y]);
      const rad = (angleDeg * Math.PI) / 180;
      const q1: Vec2 = [Math.cos(rad), Math.sin(rad)];
      const q2: Vec2 = [-Math.sin(rad), Math.cos(rad)];

      c2d.save();
      c2d.fillStyle =
        pal.mode === 'dark' ? 'rgba(13, 17, 23, 0.88)' : 'rgba(255, 255, 255, 0.92)';
      c2d.strokeStyle = pal.gridMajor;
      c2d.lineWidth = 1.2;
      c2d.beginPath();
      c2d.roundRect?.(x0, y0, size, size + 22, 8);
      if (!c2d.roundRect) c2d.rect(x0, y0, size, size + 22);
      c2d.fill();
      c2d.stroke();

      c2d.fillStyle = pal.text;
      c2d.font = '600 11px system-ui, -apple-system, sans-serif';
      c2d.textAlign = 'center';
      c2d.textBaseline = 'middle';
      c2d.fillText('2D 等高线 xᵀAx = c', x0 + size * 0.5, y0 + 12);

      const plotX = x0 + 8;
      const plotY = y0 + 22;
      const plotS = size - 16;
      const toPx = (wx: number, wy: number): Vec2 => [
        plotX + ((wx + range) / (2 * range)) * plotS,
        plotY + ((range - wy) / (2 * range)) * plotS,
      ];

      c2d.save();
      c2d.beginPath();
      c2d.rect(plotX, plotY, plotS, plotS);
      c2d.clip();

      // Axes
      const [ox, oy] = toPx(0, 0);
      c2d.strokeStyle = pal.gridMajor;
      c2d.lineWidth = 1;
      c2d.beginPath();
      c2d.moveTo(plotX, oy);
      c2d.lineTo(plotX + plotS, oy);
      c2d.moveTo(ox, plotY);
      c2d.lineTo(ox, plotY + plotS);
      c2d.stroke();

      // Contour lines
      const levels = [-3.0, -1.5, -0.5, 0.5, 1.5, 3.0];
      for (const lv of levels) {
        const segs = extractContourSegments(qFn, lv, range, 26);
        c2d.strokeStyle = lv > 0 ? pal.primary : pal.accent;
        c2d.lineWidth = 1.25;
        c2d.beginPath();
        for (const [p1, p2] of segs) {
          const s1 = toPx(p1[0], p1[1]);
          const s2 = toPx(p2[0], p2[1]);
          c2d.moveTo(s1[0], s1[1]);
          c2d.lineTo(s2[0], s2[1]);
        }
        c2d.stroke();
      }

      // Principal axes (locked to q₁ / q₂ from angleDeg)
      const colors = [pal.positive, pal.secondary];
      [q1, q2].forEach((ev, idx) => {
        const len = 1.7;
        const a = toPx(-ev[0] * len, -ev[1] * len);
        const b = toPx(ev[0] * len, ev[1] * len);
        c2d.strokeStyle = colors[idx];
        c2d.lineWidth = 1.2;
        c2d.setLineDash([4, 3]);
        c2d.beginPath();
        c2d.moveTo(a[0], a[1]);
        c2d.lineTo(b[0], b[1]);
        c2d.stroke();
      });

      c2d.restore();
      c2d.restore();
    }

    function renderScene(): void {
      if (destroyed) return;
      const pal = scene.getPalette();
      const A = getMatrix();
      const qFn = (x: number, y: number): number => evalQuadraticForm(A, [x, y]);
      const rad = (angleDeg * Math.PI) / 180;
      const q1: Vec2 = [Math.cos(rad), Math.sin(rad)];
      const q2: Vec2 = [-Math.sin(rad), Math.cos(rad)];
      const z1 = clamp(lambda1, -3, 3);
      const z2 = clamp(lambda2, -3, 3);

      scene.clear();
      scene.drawGridPlane3D(3, 0);
      scene.drawAxes3D(3.2);

      // Draw 3D surface z = x^T A x (smooth Lambertian shading + clean framing)
      scene.drawSurfaceMesh3D(qFn, [-1.85, 1.85], 22, {
        alpha: 0.9,
        wireframe: true,
        zClamp: 4.5,
      });

      // Synchronized 2D contour projection on z = 0 plane
      if (showContoursOnPlane) {
        const levels = [-3.0, -1.5, -0.5, 0.5, 1.5, 3.0];
        for (const lv of levels) {
          const segs = extractContourSegments(qFn, lv, 2.2, 22);
          const color = lv > 0 ? pal.primary : pal.accent;
          for (const [p1, p2] of segs) {
            scene.drawLine3D([p1[0], p1[1], 0.01], [p2[0], p2[1], 0.01], {
              color,
              width: 1.6,
              alpha: 0.9,
            });
          }
        }
      }

      // Draw principal axes on z = 0 plane & vertical stems qᵢᵀAqᵢ = λᵢ
      const q1Tip: [number, number, number] = [q1[0] * 1.8, q1[1] * 1.8, 0.02];
      const q2Tip: [number, number, number] = [q2[0] * 1.8, q2[1] * 1.8, 0.02];
      const l1Tip: [number, number, number] = [q1[0], q1[1], z1];
      const l2Tip: [number, number, number] = [q2[0], q2[1], z2];

      scene.drawVector3D([0, 0, 0.02], q1Tip, {
        color: pal.positive,
        width: 2.5,
        label: 'q₁',
      });
      scene.drawVector3D([0, 0, 0.02], q2Tip, {
        color: pal.secondary,
        width: 2.5,
        label: 'q₂',
      });
      scene.drawLine3D([q1[0], q1[1], 0.01], l1Tip, {
        color: pal.positive,
        width: 2.0,
        dashed: true,
        alpha: 0.9,
      });
      scene.drawLine3D([q2[0], q2[1], 0.01], l2Tip, {
        color: pal.secondary,
        width: 2.0,
        dashed: true,
        alpha: 0.9,
      });

      scene.setHandles([
        {
          id: 'q1',
          pos: q1Tip,
          color: pal.positive,
          onDrag: (p) => {
            if (Math.hypot(p[0], p[1]) > 0.25) {
              angleDeg = Number(((Math.atan2(p[1], p[0]) * 180) / Math.PI).toFixed(1));
              sTheta?.setValue(angleDeg);
              syncEntriesFromSpectral();
              renderAll();
              notifyChallenge();
            }
          },
        },
        {
          id: 'q2',
          pos: q2Tip,
          color: pal.secondary,
          onDrag: (p) => {
            if (Math.hypot(p[0], p[1]) > 0.25) {
              let deg = (Math.atan2(p[1], p[0]) * 180) / Math.PI - 90;
              while (deg > 180) deg -= 360;
              while (deg < -180) deg += 360;
              angleDeg = Number(deg.toFixed(1));
              sTheta?.setValue(angleDeg);
              syncEntriesFromSpectral();
              renderAll();
              notifyChallenge();
            }
          },
        },
        {
          id: 'lambda1',
          pos: l1Tip,
          color: pal.positive,
          label: `λ₁=${fmtNum(lambda1)}`,
          onDrag: (p) => {
            lambda1 = clamp(Math.round(p[2] * 20) / 20, -3, 3);
            sL1?.setValue(lambda1);
            syncEntriesFromSpectral();
            renderAll();
            notifyChallenge();
          },
        },
        {
          id: 'lambda2',
          pos: l2Tip,
          color: pal.secondary,
          label: `λ₂=${fmtNum(lambda2)}`,
          onDrag: (p) => {
            lambda2 = clamp(Math.round(p[2] * 20) / 20, -3, 3);
            sL2?.setValue(lambda2);
            syncEntriesFromSpectral();
            renderAll();
            notifyChallenge();
          },
        },
      ]);

      scene.drawHandles();
      scene.render();
      drawContourInsetOverlay();
    }

    function renderMathPanel(): void {
      if (destroyed) return;
      const A = getMatrix();
      const minors = leadingPrincipalMinors(A, 1e-4);
      const inertia = inertiaIndices(A, 0.02);
      const def = classifyQuadraticForm(A, 0.02);
      const defMeta = DEFINITENESS_LABELS[def];

      const twoA12 = 2 * a12;
      const expandedLatex =
        `f(x_1, x_2) = x^T A x = ${fmtNum(a11)}x_1^2` +
        ` ${twoA12 >= 0 ? '+' : '-'} ${fmtNum(Math.abs(twoA12))}x_1 x_2` +
        ` ${a22 >= 0 ? '+' : '-'} ${fmtNum(Math.abs(a22))}x_2^2`;

      const l1 = inertia.eigenvalues[0] ?? 0;
      const l2 = inertia.eigenvalues[1] ?? 0;
      const canonLatex =
        `f(y_1, y_2) = ${fmtNum(l1)}y_1^2 ${l2 >= 0 ? '+' : '-'} ${fmtNum(Math.abs(l2))}y_2^2`;

      ctx.mathHost.innerHTML = `
        <div class="math-block">
          <div class="math-label">定性判定：<span class="badge badge-${defMeta.colorKey}">${defMeta.zh}</span></div>
          ${mathToHtml(`A = ${matToLatex(A)}`, true)}
          ${mathToHtml(expandedLatex, true)}
        </div>
        <div class="math-block">
          <div class="math-label">主轴标准形与惯性指数 (Sylvester 惯性定理)</div>
          ${mathToHtml(canonLatex, true)}
          ${mathToHtml(`\\lambda_1 = ${fmtNum(l1)},\\; \\lambda_2 = ${fmtNum(l2)}, \\quad (p, q, z) = (${inertia.positive},\\; ${inertia.negative},\\; ${inertia.zero})`, true)}
        </div>
        <div class="math-block">
          <div class="math-label">顺序主子式 (Sylvester 准则)</div>
          ${mathToHtml(`\\Delta_1 = a_{11} = ${fmtNum(minors[0] ?? 0)}, \\quad \\Delta_2 = \\det(A) = ${fmtNum(minors[1] ?? 0)}`, true)}
        </div>
      `;
    }

    function renderAll(): void {
      renderScene();
      renderMathPanel();
    }

    function syncEditModeVisibility(): void {
      if (entriesWrap) {
        const card = (entriesWrap.parentElement as HTMLElement | null) ?? entriesWrap;
        card.style.display = editMode === 'entries' ? '' : 'none';
        entriesWrap.style.display = editMode === 'entries' ? '' : 'none';
      }
      if (spectralWrap) {
        const card = (spectralWrap.parentElement as HTMLElement | null) ?? spectralWrap;
        card.style.display = editMode === 'spectral' ? '' : 'none';
        spectralWrap.style.display = editMode === 'spectral' ? '' : 'none';
      }
    }

    // Build controls
    const secMode = ctx.ui.createSection(ctx.controlsHost, '参数调节模式');
    editSeg = ctx.ui.createSegmentedControl(secMode, {
      options: [
        { value: 'entries', label: '矩阵元素 (a₁₁, a₁₂, a₂₂)' },
        { value: 'spectral', label: '特征值 + 旋转 (λ₁, λ₂, θ)' },
      ],
      value: editMode,
      onChange: (val) => {
        editMode = val as EditMode;
        syncEditModeVisibility();
      },
    });

    entriesWrap = ctx.ui.createSection(ctx.controlsHost, '对称矩阵元素');
    sA11 = ctx.ui.createSlider(entriesWrap, {
      label: 'a₁₁ (x₁² 系数)',
      min: -3,
      max: 3,
      step: 0.1,
      value: a11,
      onChange: (v) => {
        a11 = v;
        syncSpectralFromEntries();
        renderAll();
        notifyChallenge();
      },
    });
    sA12 = ctx.ui.createSlider(entriesWrap, {
      label: 'a₁₂ (交叉耦合项)',
      min: -3,
      max: 3,
      step: 0.1,
      value: a12,
      onChange: (v) => {
        a12 = v;
        syncSpectralFromEntries();
        renderAll();
        notifyChallenge();
      },
    });
    sA22 = ctx.ui.createSlider(entriesWrap, {
      label: 'a₂₂ (x₂² 系数)',
      min: -3,
      max: 3,
      step: 0.1,
      value: a22,
      onChange: (v) => {
        a22 = v;
        syncSpectralFromEntries();
        renderAll();
        notifyChallenge();
      },
    });

    spectralWrap = ctx.ui.createSection(ctx.controlsHost, '谱分解参数 (主轴形态)');
    sL1 = ctx.ui.createSlider(spectralWrap, {
      label: '特征值 λ₁',
      min: -3,
      max: 3,
      step: 0.1,
      value: lambda1,
      onChange: (v) => {
        lambda1 = v;
        syncEntriesFromSpectral();
        renderAll();
        notifyChallenge();
      },
    });
    sL2 = ctx.ui.createSlider(spectralWrap, {
      label: '特征值 λ₂',
      min: -3,
      max: 3,
      step: 0.1,
      value: lambda2,
      onChange: (v) => {
        lambda2 = v;
        syncEntriesFromSpectral();
        renderAll();
        notifyChallenge();
      },
    });
    sTheta = ctx.ui.createSlider(spectralWrap, {
      label: '主轴旋转角 θ',
      min: -180,
      max: 180,
      step: 5,
      value: angleDeg,
      unit: '°',
      onChange: (v) => {
        angleDeg = v;
        syncEntriesFromSpectral();
        renderAll();
        notifyChallenge();
      },
    });

    const secView = ctx.ui.createSection(ctx.controlsHost, '等高线与视角');
    contoursPlaneToggle = ctx.ui.createToggle(secView, {
      label: '在 z = 0 平面投影 2D 等高线',
      checked: showContoursOnPlane,
      onChange: (checked) => {
        showContoursOnPlane = checked;
        renderScene();
      },
    });
    contourInsetToggle = ctx.ui.createToggle(secView, {
      label: '显示右上角 2D 等高线俯视窗',
      checked: showContourInset,
      onChange: (checked) => {
        showContourInset = checked;
        renderScene();
      },
    });
    ctx.ui.createButtonGroup(secView, [
      {
        id: 'reset-cam',
        label: '重置 3D 视角',
        variant: 'ghost',
        onClick: () => {
          scene.resetView();
          renderScene();
        },
      },
    ]);

    syncSpectralFromEntries();
    syncEditModeVisibility();
    renderAll();

    return {
      applyPreset(presetId: string): void {
        animator.cancel();
        activeChallengeId = null;
        ctx.onChallengeUpdate({ activeChallengeId: null, validation: null });

        if (presetId === 'pos-def') {
          setEntries(2.0, 0.5, 1.5);
        } else if (presetId === 'indef-saddle') {
          setEntries(1.0, 2.0, 1.0);
        } else if (presetId === 'pos-semidef') {
          setEntries(1.0, 1.0, 1.0);
        } else if (presetId === 'neg-def') {
          setEntries(-2.0, 0.4, -1.5);
        }
        renderAll();
      },

      startChallenge(challengeId: string | null): void {
        animator.cancel();
        activeChallengeId = challengeId;

        if (challengeId === 'ch7-saddle') {
          editMode = 'entries';
          setEntries(1.0, 0.0, 1.0); // PD bowl -> non-passing
        } else if (challengeId === 'ch7-psd') {
          editMode = 'entries';
          setEntries(1.5, 0.0, 1.5); // PD p=2, z=0 -> non-passing
        } else if (challengeId === 'ch7-nd') {
          editMode = 'entries';
          setEntries(2.0, 0.0, 1.0); // PD p=2, q=0 -> non-passing
        }

        editSeg?.setValue(editMode);
        syncEditModeVisibility();
        renderAll();
        notifyChallenge();
      },

      getChallengeValidation(): ChallengeValidation | null {
        return validateChallenge();
      },

      getShareState(): ChapterShareState {
        return {
          editMode,
          a11,
          a12,
          a22,
          lambda1,
          lambda2,
          angleDeg,
          showContoursOnPlane,
          showContourInset,
        };
      },

      applyShareState(raw: ChapterShareState): void {
        animator.cancel();
        if (!raw || typeof raw !== 'object') return;

        editMode = asEnum(raw.editMode, ['entries', 'spectral'] as const, editMode);
        const nextA11 = asFiniteNumber(raw.a11, a11, -3, 3);
        const nextA12 = asFiniteNumber(raw.a12, a12, -3, 3);
        const nextA22 = asFiniteNumber(raw.a22, a22, -3, 3);
        const nextL1 = asFiniteNumber(raw.lambda1, lambda1, -3, 3);
        const nextL2 = asFiniteNumber(raw.lambda2, lambda2, -3, 3);
        const nextAngle = asFiniteNumber(raw.angleDeg, angleDeg, -180, 180);
        showContoursOnPlane = asBoolean(raw.showContoursOnPlane, showContoursOnPlane);
        showContourInset = asBoolean(raw.showContourInset, showContourInset);

        if (editMode === 'spectral') {
          lambda1 = nextL1;
          lambda2 = nextL2;
          angleDeg = nextAngle;
          sL1?.setValue(lambda1);
          sL2?.setValue(lambda2);
          sTheta?.setValue(angleDeg);
          syncEntriesFromSpectral();
        } else {
          setEntries(nextA11, nextA12, nextA22);
        }

        contoursPlaneToggle?.setChecked(showContoursOnPlane);
        contourInsetToggle?.setChecked(showContourInset);
        editSeg?.setValue(editMode);
        syncEditModeVisibility();
        renderAll();
        notifyChallenge();
      },

      setTheme(nextTheme: ThemeMode): void {
        theme = nextTheme;
        scene.setTheme(nextTheme);
        renderScene();
      },

      exportPNG(filename = 'ch7-quadratic.png'): void {
        scene.exportPNG(filename);
      },

      resize(): void {
        scene.resize();
        renderScene();
      },

      playDemo(): void {
        animator.cancel();
        const startL2 = lambda2;
        animator.tween(2400, (t) => {
          // Smooth morph: bowl (+1.6) -> parabolic cylinder (0) -> saddle (-1.6) -> restore
          if (t < 0.5) {
            const p = t * 2;
            lambda2 = Number((1.6 - 3.2 * p).toFixed(2));
          } else {
            const p = (t - 0.5) * 2;
            lambda2 = Number((-1.6 + (startL2 + 1.6) * p).toFixed(2));
          }
          syncEntriesFromSpectral();
          renderAll();
        }, () => {
          lambda2 = startL2;
          syncEntriesFromSpectral();
          renderAll();
        });
      },

      destroy(): void {
        destroyed = true;
        animator.destroy();
        scene.destroy();
        ctx.controlsHost.innerHTML = '';
        ctx.mathHost.innerHTML = '';
        ctx.canvasHost.innerHTML = '';
      },
    };
  },
};
