import {
  eigen2x2,
  inverse,
  matClone,
  matIdentity,
  matMul,
  matVecMul,
  norm,
} from '../core/linalg';
import {
  asBoolean,
  asEnum,
  asFiniteNumber,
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
import { Animator, clamp, easeInOutCubic, lerpMat } from '../engine/animator';
import { Canvas2DScene, type DragHandle2D } from '../engine/canvas2d';
import {
  complexToLatex,
  fmtNum,
  matToLatex,
  mathToHtml,
  vecToLatex,
} from '../ui/katex';

type EigenViewMode = 'radar' | 'diag';

const PRESET_MATRICES: Record<string, Mat> = {
  'sym-real': [
    [2, 1],
    [1, 2],
  ],
  'rot-60': [
    [0.5, -0.866],
    [0.866, 0.5],
  ],
  'defective-shear': [
    [1, 1.5],
    [0, 1],
  ],
  'saddle-hyperbolic': [
    [0.5, 1.5],
    [1.5, 0.5],
  ],
};

function computeSinAngle(v: Vec2, av: Vec2): number {
  const nAv = norm(av);
  const nV = norm(v);
  if (nAv < 1e-8 || nV < 1e-8) return 1;
  const cross = Math.abs(v[0] * av[1] - v[1] * av[0]);
  return clamp(cross / (nV * nAv), 0, 1);
}

export const ch6Eigen: ChapterModule = {
  id: 'ch6',
  number: 6,
  title: '特征值、特征向量与相似对角化',
  shortTitle: '特征值',
  titleEn: 'Eigenvalues, Eigenvectors & Diagonalization',
  subtitle: '360° 特征方向雷达扫描、复特征值旋转平面与 A = PΛP⁻¹ 几何三步曲',
  tags: ['特征值', '特征向量', '雷达扫描', '相似对角化'],
  intuition: {
    headline: '方向不变的轴 = 特征向量 v，伸缩倍数 = 特征值 λ',
    formula: 'A\\mathbf{v} = \\lambda \\mathbf{v}',
    summary: '矩阵变换会让绝大多数向量拐弯；唯有特征向量始终坚守原方向，仅做 λ 倍伸缩（λ < 0 则反向）。若没有实不变方向，说明特征值变成了复数旋转。',
    keyPoints: [
      { title: '迹与行列式快速校验', body: 'tr(A) = λ₁ + λ₂（对角和等于特征值和），det(A) = λ₁·λ₂（行列式等于特征值积）。' },
      { title: '复特征值 = 平面旋转', body: '判别式 Δ < 0 时无实不变方向，纯旋转矩阵就是典型例子。' },
      { title: '相似对角化 A = PΛP⁻¹', body: '先换到特征基 P⁻¹ → 沿各轴简单拉伸 Λ → 再换回原坐标系 P。' },
    ],
  },
  presets: [
    {
      id: 'sym-real',
      label: '对称实特征值',
      description: '正交特征方向，λ₁ = 3, λ₂ = 1，可完美对角化',
    },
    {
      id: 'rot-60',
      label: '60° 纯旋转 (复特征值)',
      description: '判别式 Δ < 0，无任何实特征方向，共轭复特征值 λ = cos60° ± i sin60°',
    },
    {
      id: 'defective-shear',
      label: '亏损剪切矩阵',
      description: '重特征值 λ = 1 但仅有 1 条特征线，不可对角化',
    },
    {
      id: 'saddle-hyperbolic',
      label: '双曲鞍点矩阵',
      description: '正负特征值并存（λ₁ = 2, λ₂ = -1），沿特征轴拉伸与反向翻转',
    },
  ],
  challenges: [
    {
      id: 'ch6-lock',
      title: '微挑战 1：雷达锁定特征方向',
      prompt: '拖动扫描角度 θ，将雷达向量 v(θ) 锁定到矩阵 A 的特征方向上（|sin∠(v, Av)| < 0.04）。',
      hint: '观察蓝色单位向量 v 与金色变换向量 Av 何时重合或反向共线（该矩阵约在 45° / 135°）。',
    },
    {
      id: 'ch6-complex',
      title: '微挑战 2：构造复特征值旋转',
      prompt: '调节矩阵 A 的元素，使特征判别式 Δ = tr(A)² - 4det(A) < 0。',
      hint: '例如构造反对称/旋转趋势：令主对角线接近 0，且非对角元异号（如 a₁₂ = -1, a₂₁ = 1）。',
    },
    {
      id: 'ch6-target-eigs',
      title: '微挑战 3：定制目标特征谱',
      prompt: '调节矩阵 A，使其具有实特征值 λ₁ ≈ 3 且 λ₂ ≈ 1（误差 < 0.12）。',
      hint: '使矩阵的迹 tr(A) = a₁₁ + a₂₂ ≈ 4，且行列式 det(A) ≈ 3（例如对角阵 diag(3, 1) 或对称矩阵）。',
    },
  ],

  mount(ctx: ChapterMountContext): ChapterInstance {
    let destroyed = false;
    let theme: ThemeMode = ctx.theme;

    let matrix: Mat = matClone(PRESET_MATRICES['sym-real']);
    let viewMode: EigenViewMode = 'radar';
    let theta = 0.25;
    let autoSweep = false;
    let pureRotEnabled = false;
    let rotPhiDeg = 60;

    // Diagonalization animation state: 0 = I, 1 = P^-1, 2 = Lambda*P^-1, 3 = P*Lambda*P^-1 = A
    let diagProgress = 3;
    let diagMatrices: [Mat, Mat, Mat, Mat] | null = null;

    let activeChallengeId: string | null = null;
    let sweepRafId: number | null = null;
    let lastSweepTime: number | null = null;
    const animator = new Animator();

    const scene = new Canvas2DScene(ctx.canvasHost, {
      theme,
      scale: 68,
      onViewChange: () => renderScene(),
    });

    // UI refs
    let viewSeg: { setValue(v: string): void } | null = null;
    let matInput: { setMatrix(m: Mat): void } | null = null;
    let thetaSlider: { setValue(v: number): void } | null = null;
    let autoSweepToggle: { setChecked(c: boolean): void } | null = null;
    let rotToggle: { setChecked(c: boolean): void } | null = null;
    let rotSlider: { setValue(v: number): void } | null = null;
    let diagSlider: { setValue(v: number): void } | null = null;
    let radarControlsEl: HTMLElement | null = null;
    let diagControlsEl: HTMLElement | null = null;

    function stopAutoSweep(): void {
      autoSweep = false;
      if (sweepRafId !== null && typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(sweepRafId);
      }
      sweepRafId = null;
      lastSweepTime = null;
      autoSweepToggle?.setChecked(false);
    }

    function startAutoSweep(): void {
      if (destroyed) return;
      autoSweep = true;
      autoSweepToggle?.setChecked(true);
      if (typeof requestAnimationFrame === 'undefined') return;
      if (sweepRafId !== null) cancelAnimationFrame(sweepRafId);
      lastSweepTime = null;

      const tick = (now: number) => {
        if (destroyed || !autoSweep || viewMode !== 'radar') {
          sweepRafId = null;
          return;
        }
        if (lastSweepTime === null) lastSweepTime = now;
        const dt = Math.min(0.05, (now - lastSweepTime) / 1000);
        lastSweepTime = now;
        theta = (theta + dt * 1.15) % (Math.PI * 2);
        thetaSlider?.setValue(Number(((theta * 180) / Math.PI).toFixed(1)));
        renderAll();
        notifyChallenge();
        sweepRafId = requestAnimationFrame(tick);
      };
      sweepRafId = requestAnimationFrame(tick);
    }

    function computeDiagStages(): [Mat, Mat, Mat, Mat] | null {
      const eig = eigen2x2(matrix);
      if (eig.isComplex || eig.defective || eig.realPairs.length < 2) {
        return null;
      }
      const p0 = eig.realPairs[0].eigenvector;
      const p1 = eig.realPairs[1].eigenvector;
      const P: Mat = [
        [p0[0], p1[0]],
        [p0[1], p1[1]],
      ];
      const Pinv = inverse(P, 1e-7);
      if (!Pinv) return null;
      const Lambda: Mat = [
        [eig.realPairs[0].eigenvalue, 0],
        [0, eig.realPairs[1].eigenvalue],
      ];
      const step1 = Pinv;
      const step2 = matMul(Lambda, Pinv);
      const step3 = matMul(P, step2);
      return [matIdentity(2), step1, step2, step3];
    }

    function getInterpolatedDiagMatrix(): Mat {
      diagMatrices = computeDiagStages();
      if (!diagMatrices) return matrix;
      const p = clamp(diagProgress, 0, 3);
      const idx = Math.min(2, Math.floor(p));
      const frac = easeInOutCubic(p - idx);
      return lerpMat(diagMatrices[idx], diagMatrices[idx + 1], frac);
    }

    function validateChallenge(): ChallengeValidation | null {
      if (!activeChallengeId) return null;
      const eig = eigen2x2(matrix);

      if (activeChallengeId === 'ch6-lock') {
        const v: Vec2 = [Math.cos(theta), Math.sin(theta)];
        const av = matVecMul(matrix, v) as Vec2;
        const sinAng = computeSinAngle(v, av);
        const passed = !eig.isComplex && norm(av) > 1e-6 && sinAng < 0.04;
        const progress = eig.isComplex
          ? 0
          : clamp(1 - (sinAng - 0.04) / 0.5, 0, 1);
        return {
          passed,
          progress: passed ? 1 : progress,
          feedback: passed
            ? `锁定成功！v 与 Av 共线（|sin∠(v, Av)| = ${sinAng.toFixed(3)}），发现特征向量！`
            : eig.isComplex
            ? '当前矩阵为复特征值，实平面不存在特征方向。'
            : `当前 |sin∠(v, Av)| = ${sinAng.toFixed(3)}（目标 < 0.04），请继续调节 θ。`,
        };
      }

      if (activeChallengeId === 'ch6-complex') {
        const passed = eig.isComplex && eig.discriminant < -1e-4;
        const progress = passed
          ? 1
          : clamp(1 / (1 + Math.max(0, eig.discriminant)), 0, 0.9);
        return {
          passed,
          progress,
          feedback: passed
            ? `成功！判别式 Δ = ${eig.discriminant.toFixed(2)} < 0，矩阵表现为平面旋转缩放，无实特征方向。`
            : `当前判别式 Δ = ${eig.discriminant.toFixed(2)} ≥ 0，请调整矩阵元素使 Δ < 0。`,
        };
      }

      if (activeChallengeId === 'ch6-target-eigs') {
        if (eig.isComplex) {
          return {
            passed: false,
            progress: 0,
            feedback: '当前为复特征值，请调整矩阵使特征值为实数 λ₁ ≈ 3, λ₂ ≈ 1。',
          };
        }
        const vals = eig.eigenvalues.map((c) => c.re).sort((a, b) => b - a);
        const err1 = Math.abs(vals[0] - 3);
        const err2 = Math.abs(vals[1] - 1);
        const maxErr = Math.max(err1, err2);
        const passed = maxErr < 0.12;
        const progress = clamp(1 - (maxErr - 0.12) / 2.0, 0, 1);
        return {
          passed,
          progress: passed ? 1 : progress,
          feedback: passed
            ? `成功！特征值 λ₁ = ${vals[0].toFixed(2)}, λ₂ = ${vals[1].toFixed(2)}，已匹配目标谱！`
            : `当前特征值 λ₁ = ${vals[0].toFixed(2)}, λ₂ = ${vals[1].toFixed(2)}（目标 3 和 1）。`,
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

    function renderRadarScene(): void {
      const pal = scene.getPalette();
      scene.clear();
      scene.drawOriginalReferenceOverlay({
        showUnitCircle: true,
        showUnitSquare: false,
        showBasis: true,
        showNumbers: true,
        alpha: 0.9,
      });
      scene.drawTransformedGrid(matrix, {
        range: 6,
        step: 1,
        color: pal.primary,
        alpha: 0.28,
      });

      const a1: Vec2 = [matrix[0][0], matrix[1][0]];
      const a2: Vec2 = [matrix[0][1], matrix[1][1]];
      const handles: DragHandle2D[] = [
        {
          id: 'col1',
          pos: a1,
          radius: 13,
          color: pal.textMuted,
          onDrag: (np) => {
            pureRotEnabled = false;
            rotToggle?.setChecked(false);
            matrix[0][0] = clamp(Number(np[0].toFixed(2)), -4, 4);
            matrix[1][0] = clamp(Number(np[1].toFixed(2)), -4, 4);
            matInput?.setMatrix(matClone(matrix));
            renderAll();
            notifyChallenge();
          },
        },
        {
          id: 'col2',
          pos: a2,
          radius: 13,
          color: pal.textMuted,
          onDrag: (np) => {
            pureRotEnabled = false;
            rotToggle?.setChecked(false);
            matrix[0][1] = clamp(Number(np[0].toFixed(2)), -4, 4);
            matrix[1][1] = clamp(Number(np[1].toFixed(2)), -4, 4);
            matInput?.setMatrix(matClone(matrix));
            renderAll();
            notifyChallenge();
          },
        },
      ];
      scene.setHandles(handles);

      const eig = eigen2x2(matrix);

      // Subtle real eigenspace lines
      if (!eig.isComplex) {
        eig.realPairs.forEach((pair) => {
          scene.drawInfiniteLine([0, 0], pair.eigenvector, {
            color: pal.positive,
            width: 1.5,
            dashed: true,
            alpha: 0.45,
          });
        });
      }

      // Unit circle and transformed ellipse
      scene.drawCircle([0, 0], 1, {
        stroke: pal.textMuted,
        width: 1.6,
        dashed: true,
        alpha: 0.7,
      });
      scene.drawEllipseTransformed(matrix, {
        stroke: pal.secondary,
        width: 1.8,
        alpha: 0.65,
      });

      // Radar vector v(theta) and Av(theta)
      const v: Vec2 = [Math.cos(theta), Math.sin(theta)];
      const av = matVecMul(matrix, v) as Vec2;
      const sinAng = computeSinAngle(v, av);
      const locked = !eig.isComplex && norm(av) > 1e-6 && sinAng < 0.04;

      if (locked) {
        // Glow halo along eigenspace
        scene.drawInfiniteLine([0, 0], v, {
          color: pal.positive,
          width: 4,
          alpha: 0.35,
        });
        scene.drawVector([0, 0], v, {
          color: pal.positive,
          width: 5.5,
          alpha: 0.4,
        });
        scene.drawVector([0, 0], av, {
          color: pal.positive,
          width: 6.5,
          alpha: 0.32,
        });
      }

      scene.drawVector([0, 0], av, {
        color: locked ? pal.positive : pal.secondary,
        width: locked ? 3.2 : 2.6,
        label: 'Av',
      });
      scene.drawVector([0, 0], v, {
        color: locked ? pal.positive : pal.primary,
        width: locked ? 3.2 : 2.6,
        label: 'v(θ)',
      });

      // Matrix columns as draggable tips
      scene.drawPoint(a1, { radius: 4, color: pal.textMuted, label: 'Ae₁' });
      scene.drawPoint(a2, { radius: 4, color: pal.textMuted, label: 'Ae₂' });
      scene.drawHandles();

      // Status badge on canvas
      const c2d = scene.getContext();
      const { width } = scene.getSize();
      if (c2d) {
        c2d.save();
        const badgeText = eig.isComplex
          ? '复特征值 (无实特征方向)'
          : locked
          ? 'LOCKED! Av = λv'
          : `|sin∠(v, Av)| = ${sinAng.toFixed(3)}`;
        c2d.font = '600 12px system-ui, -apple-system, sans-serif';
        const tw = c2d.measureText(badgeText).width + 20;
        const bx = width - tw - 14;
        const by = 14;
        c2d.fillStyle = locked
          ? 'rgba(131, 193, 103, 0.22)'
          : eig.isComplex
          ? 'rgba(252, 98, 85, 0.2)'
          : pal.mode === 'dark'
          ? 'rgba(13, 17, 23, 0.85)'
          : 'rgba(255, 255, 255, 0.9)';
        c2d.strokeStyle = locked
          ? pal.positive
          : eig.isComplex
          ? pal.accent
          : pal.gridMajor;
        c2d.lineWidth = 1.4;
        c2d.beginPath();
        c2d.roundRect?.(bx, by, tw, 28, 8);
        if (!c2d.roundRect) c2d.rect(bx, by, tw, 28);
        c2d.fill();
        c2d.stroke();
        c2d.fillStyle = locked
          ? pal.positive
          : eig.isComplex
          ? pal.accent
          : pal.text;
        c2d.textAlign = 'center';
        c2d.textBaseline = 'middle';
        c2d.fillText(badgeText, bx + tw * 0.5, by + 14);
        c2d.restore();
      }

      scene.drawLegend([
        { label: '单位扫描向量 v(θ)', color: locked ? pal.positive : pal.primary },
        { label: '变换后向量 Av(θ)', color: locked ? pal.positive : pal.secondary },
        { label: '实特征方向 (不变直线)', color: pal.positive },
      ]);
    }

    function renderDiagScene(): void {
      const pal = scene.getPalette();
      scene.clear();
      scene.drawOriginalReferenceOverlay({
        showUnitSquare: true,
        showUnitCircle: false,
        showBasis: true,
        showNumbers: true,
        alpha: 0.9,
      });
      scene.setHandles([]);

      const eig = eigen2x2(matrix);
      const curM = getInterpolatedDiagMatrix();

      scene.drawTransformedGrid(curM, {
        range: 6,
        step: 1,
        color: pal.primary,
        alpha: 0.32,
      });

      // Unit square deformed by curM
      const sq: Vec2[] = [
        [0, 0],
        [curM[0][0], curM[1][0]],
        [curM[0][0] + curM[0][1], curM[1][0] + curM[1][1]],
        [curM[0][1], curM[1][1]],
      ];
      scene.drawPolygon(sq, {
        fill: pal.surfacePos,
        stroke: pal.primary,
        width: 2,
      });

      // Draw eigenbasis vectors transformed by curM
      if (!eig.isComplex && !eig.defective && eig.realPairs.length >= 2) {
        const p0 = eig.realPairs[0].eigenvector;
        const p1 = eig.realPairs[1].eigenvector;
        const tp0 = matVecMul(curM, p0) as Vec2;
        const tp1 = matVecMul(curM, p1) as Vec2;
        scene.drawVector([0, 0], tp0, {
          color: pal.positive,
          width: 2.8,
          label: 'p₁',
        });
        scene.drawVector([0, 0], tp1, {
          color: pal.secondary,
          width: 2.8,
          label: 'p₂',
        });
      }

      const stageNames = [
        '0. 原始空间 I',
        '1. 换入特征基 P⁻¹',
        '2. 沿特征轴缩放 Λ',
        '3. 换回原坐标 PΛP⁻¹ = A',
      ];
      const stageIdx = Math.min(3, Math.round(diagProgress));
      scene.drawLegend([
        {
          label:
            eig.isComplex || eig.defective
              ? '当前矩阵在实数域不可对角化 (显示原变换 A)'
              : stageNames[stageIdx],
          color: pal.primary,
        },
        { label: '特征基像方向 p₁', color: pal.positive },
        { label: '特征基像方向 p₂', color: pal.secondary },
      ]);
    }

    function renderScene(): void {
      if (destroyed) return;
      if (viewMode === 'radar') {
        renderRadarScene();
      } else {
        renderDiagScene();
      }
    }

    function renderMathPanel(): void {
      if (destroyed) return;
      const eig = eigen2x2(matrix);
      const l1Latex = complexToLatex(eig.eigenvalues[0]);
      const l2Latex = complexToLatex(eig.eigenvalues[1]);

      let detailHtml = '';
      if (eig.isComplex) {
        detailHtml = `
          <div class="math-block">
            <div class="math-label">复特征值与旋转效应 (Δ &lt; 0)</div>
            ${mathToHtml(`\\Delta = \\operatorname{tr}(A)^2 - 4\\det(A) = ${fmtNum(eig.discriminant)} < 0`, true)}
            ${mathToHtml(`\\lambda_{1,2} = ${l1Latex},\\; ${l2Latex}`, true)}
          </div>
        `;
      } else if (eig.defective) {
        const p0 = eig.realPairs[0]?.eigenvector ?? [1, 0];
        detailHtml = `
          <div class="math-block">
            <div class="math-label">亏损矩阵 (重特征值不可对角化)</div>
            ${mathToHtml(`\\lambda_1 = \\lambda_2 = ${l1Latex}, \\quad v_1 = ${vecToLatex(p0)}`, true)}
            ${mathToHtml(`\\text{几何重数 } 1 < \\text{代数重数 } 2`, true)}
          </div>
        `;
      } else {
        const p0 = eig.realPairs[0].eigenvector;
        const p1 = eig.realPairs[1].eigenvector;
        const P: Mat = [
          [p0[0], p1[0]],
          [p0[1], p1[1]],
        ];
        const Lambda: Mat = [
          [eig.realPairs[0].eigenvalue, 0],
          [0, eig.realPairs[1].eigenvalue],
        ];
        detailHtml = `
          <div class="math-block">
            <div class="math-label">特征对与相似对角化 A = PΛP⁻¹</div>
            ${mathToHtml(`v_1 = ${vecToLatex(p0)}\\;(\\lambda_1=${fmtNum(eig.realPairs[0].eigenvalue)}), \\quad v_2 = ${vecToLatex(p1)}\\;(\\lambda_2=${fmtNum(eig.realPairs[1].eigenvalue)})`, true)}
            ${mathToHtml(`P = ${matToLatex(P)}, \\quad \\Lambda = ${matToLatex(Lambda)}`, true)}
          </div>
        `;
      }

      ctx.mathHost.innerHTML = `
        <div class="math-block">
          <div class="math-label">特征多项式与不变量</div>
          ${mathToHtml(`A = ${matToLatex(matrix)}, \\quad \\operatorname{tr}(A) = ${fmtNum(eig.trace)}, \\quad \\det(A) = ${fmtNum(eig.det)}`, true)}
          ${mathToHtml(`\\lambda^2 - (${fmtNum(eig.trace)})\\lambda + (${fmtNum(eig.det)}) = 0 \\implies \\lambda_1 = ${l1Latex},\\; \\lambda_2 = ${l2Latex}`, true)}
        </div>
        ${detailHtml}
      `;
    }

    function renderAll(): void {
      renderScene();
      renderMathPanel();
    }

    function syncViewModeUI(): void {
      if (radarControlsEl) {
        const card = (radarControlsEl.parentElement as HTMLElement | null) ?? radarControlsEl;
        card.style.display = viewMode === 'radar' ? '' : 'none';
        radarControlsEl.style.display = viewMode === 'radar' ? '' : 'none';
      }
      if (diagControlsEl) {
        const card = (diagControlsEl.parentElement as HTMLElement | null) ?? diagControlsEl;
        card.style.display = viewMode === 'diag' ? '' : 'none';
        diagControlsEl.style.display = viewMode === 'diag' ? '' : 'none';
      }
    }

    function setPureRotation(phiDeg: number): void {
      rotPhiDeg = phiDeg;
      const rad = (phiDeg * Math.PI) / 180;
      const c = Number(Math.cos(rad).toFixed(3));
      const s = Number(Math.sin(rad).toFixed(3));
      matrix = [
        [c, -s],
        [s, c],
      ];
      matInput?.setMatrix(matClone(matrix));
    }

    // Build controls
    const secView = ctx.ui.createSection(ctx.controlsHost, '观测视角');
    viewSeg = ctx.ui.createSegmentedControl(secView, {
      options: [
        { value: 'radar', label: '360° 特征雷达' },
        { value: 'diag', label: 'PΛP⁻¹ 对角化动画' },
      ],
      value: viewMode,
      onChange: (val) => {
        animator.cancel();
        viewMode = val as EigenViewMode;
        if (viewMode !== 'radar') {
          stopAutoSweep();
        }
        syncViewModeUI();
        renderAll();
      },
    });

    const secMatrix = ctx.ui.createSection(ctx.controlsHost, '2×2 矩阵与纯旋转开关');
    matInput = ctx.ui.createMatrixInput(secMatrix, {
      label: '变换矩阵 A',
      matrix,
      min: -5,
      max: 5,
      step: 0.1,
      onChange: (m) => {
        pureRotEnabled = false;
        rotToggle?.setChecked(false);
        matrix = matClone(m);
        renderAll();
        notifyChallenge();
      },
    });

    rotToggle = ctx.ui.createToggle(secMatrix, {
      label: '纯旋转矩阵模式 R(φ)（复特征值演示）',
      checked: pureRotEnabled,
      onChange: (checked) => {
        pureRotEnabled = checked;
        if (checked) {
          setPureRotation(rotPhiDeg);
          renderAll();
          notifyChallenge();
        }
      },
    });
    rotSlider = ctx.ui.createSlider(secMatrix, {
      label: '旋转角 φ',
      min: 0,
      max: 360,
      step: 5,
      value: rotPhiDeg,
      unit: '°',
      onChange: (v) => {
        rotPhiDeg = v;
        if (!pureRotEnabled) {
          pureRotEnabled = true;
          rotToggle?.setChecked(true);
        }
        setPureRotation(v);
        renderAll();
        notifyChallenge();
      },
    });

    // Radar section
    radarControlsEl = ctx.ui.createSection(ctx.controlsHost, '360° 雷达扫描控制');
    thetaSlider = ctx.ui.createSlider(radarControlsEl, {
      label: '扫描角 θ',
      min: 0,
      max: 360,
      step: 1,
      value: Number(((theta * 180) / Math.PI).toFixed(1)),
      unit: '°',
      onChange: (deg) => {
        if (autoSweep) stopAutoSweep();
        theta = (deg * Math.PI) / 180;
        renderAll();
        notifyChallenge();
      },
    });
    autoSweepToggle = ctx.ui.createToggle(radarControlsEl, {
      label: '自动 360° 连续扫描',
      checked: autoSweep,
      onChange: (checked) => {
        if (checked) startAutoSweep();
        else stopAutoSweep();
      },
    });

    // Diag section
    diagControlsEl = ctx.ui.createSection(ctx.controlsHost, '相似对角化 PΛP⁻¹ 三步回放');
    diagSlider = ctx.ui.createSlider(diagControlsEl, {
      label: '变换进度 (0→3)',
      min: 0,
      max: 3,
      step: 0.02,
      value: diagProgress,
      onChange: (v) => {
        animator.cancel();
        diagProgress = v;
        renderScene();
      },
    });
    ctx.ui.createButtonGroup(diagControlsEl, [
      {
        id: 'd0',
        label: '0: 原空间',
        variant: 'ghost',
        onClick: () => {
          animator.cancel();
          diagProgress = 0;
          diagSlider?.setValue(0);
          renderScene();
        },
      },
      {
        id: 'd1',
        label: '1: P⁻¹',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          diagProgress = 1;
          diagSlider?.setValue(1);
          renderScene();
        },
      },
      {
        id: 'd2',
        label: '2: Λ',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          diagProgress = 2;
          diagSlider?.setValue(2);
          renderScene();
        },
      },
      {
        id: 'd3',
        label: '3: P',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          diagProgress = 3;
          diagSlider?.setValue(3);
          renderScene();
        },
      },
      {
        id: 'dplay',
        label: '播放三步曲',
        variant: 'primary',
        onClick: () => {
          const start = 0;
          diagProgress = start;
          animator.tween(2400, (p) => {
            diagProgress = p * 3;
            diagSlider?.setValue(Number(diagProgress.toFixed(2)));
            renderScene();
          });
        },
      },
    ]);

    syncViewModeUI();
    renderAll();

    return {
      applyPreset(presetId: string): void {
        animator.cancel();
        stopAutoSweep();
        activeChallengeId = null;
        ctx.onChallengeUpdate({ activeChallengeId: null, validation: null });

        const target = PRESET_MATRICES[presetId];
        if (target) {
          matrix = matClone(target);
          matInput?.setMatrix(matClone(matrix));
        }
        pureRotEnabled = presetId === 'rot-60';
        rotToggle?.setChecked(pureRotEnabled);
        if (pureRotEnabled) {
          rotPhiDeg = 60;
          rotSlider?.setValue(60);
        }
        viewMode = 'radar';
        viewSeg?.setValue('radar');
        syncViewModeUI();
        renderAll();
      },

      startChallenge(challengeId: string | null): void {
        animator.cancel();
        stopAutoSweep();
        activeChallengeId = challengeId;

        if (challengeId === 'ch6-lock') {
          viewMode = 'radar';
          matrix = matClone(PRESET_MATRICES['sym-real']);
          pureRotEnabled = false;
          theta = 0; // v=(1,0), Av=(2,1) -> non-passing
        } else if (challengeId === 'ch6-complex') {
          viewMode = 'radar';
          matrix = [
            [2, 0],
            [0, 1],
          ]; // delta = 1 > 0 -> non-passing
          pureRotEnabled = false;
          theta = 0.4;
        } else if (challengeId === 'ch6-target-eigs') {
          viewMode = 'radar';
          matrix = [
            [1, 0],
            [0, 1],
          ]; // eigenvalues 1, 1 -> non-passing
          pureRotEnabled = false;
          theta = 0.4;
        }

        viewSeg?.setValue(viewMode);
        matInput?.setMatrix(matClone(matrix));
        rotToggle?.setChecked(pureRotEnabled);
        thetaSlider?.setValue(Number(((theta * 180) / Math.PI).toFixed(1)));
        syncViewModeUI();
        renderAll();
        notifyChallenge();
      },

      getChallengeValidation(): ChallengeValidation | null {
        return validateChallenge();
      },

      getShareState(): ChapterShareState {
        const rawDeg = ((theta * 180) / Math.PI) % 360;
        const normDeg = rawDeg < 0 ? rawDeg + 360 : rawDeg;
        return {
          viewMode,
          matrix: matClone(matrix),
          thetaDeg: Number(normDeg.toFixed(1)),
          pureRotEnabled,
          rotPhiDeg,
          diagProgress,
        };
      },

      applyShareState(raw: ChapterShareState): void {
        animator.cancel();
        stopAutoSweep();
        if (!raw || typeof raw !== 'object') return;

        viewMode = asEnum(raw.viewMode, ['radar', 'diag'] as const, viewMode);
        const nextMatrix = asMatrix(raw.matrix, 2, 2, matrix, -5, 5);
        const curRawDeg = ((theta * 180) / Math.PI) % 360;
        const curThetaDeg = curRawDeg < 0 ? curRawDeg + 360 : curRawDeg;
        const thetaDeg = asFiniteNumber(raw.thetaDeg, curThetaDeg, 0, 360);
        theta = (thetaDeg * Math.PI) / 180;
        pureRotEnabled = asBoolean(raw.pureRotEnabled, pureRotEnabled);
        rotPhiDeg = asFiniteNumber(raw.rotPhiDeg, rotPhiDeg, 0, 360);
        diagProgress = asFiniteNumber(raw.diagProgress, diagProgress, 0, 3);

        if (pureRotEnabled) {
          setPureRotation(rotPhiDeg);
        } else {
          matrix = nextMatrix;
          matInput?.setMatrix(matClone(matrix));
        }

        viewSeg?.setValue(viewMode);
        rotToggle?.setChecked(pureRotEnabled);
        rotSlider?.setValue(rotPhiDeg);
        thetaSlider?.setValue(Number(thetaDeg.toFixed(1)));
        diagSlider?.setValue(Number(diagProgress.toFixed(2)));
        syncViewModeUI();
        renderAll();
        notifyChallenge();
      },

      setTheme(nextTheme: ThemeMode): void {
        theme = nextTheme;
        scene.setTheme(nextTheme);
        renderScene();
      },

      exportPNG(filename = 'ch6-eigen.png'): void {
        scene.exportPNG(filename);
      },

      resize(): void {
        scene.resize();
        renderScene();
      },

      playDemo(): void {
        if (viewMode === 'radar') {
          if (autoSweep) stopAutoSweep();
          else startAutoSweep();
        } else {
          animator.cancel();
          diagProgress = 0;
          diagSlider?.setValue(0);
          animator.tween(2400, (t) => {
            diagProgress = t * 3;
            diagSlider?.setValue(Number(diagProgress.toFixed(2)));
            renderScene();
          }, () => {
            diagProgress = 3;
            diagSlider?.setValue(3);
            renderAll();
          });
        }
      },

      destroy(): void {
        destroyed = true;
        stopAutoSweep();
        animator.destroy();
        scene.destroy();
        ctx.controlsHost.innerHTML = '';
        ctx.mathHost.innerHTML = '';
        ctx.canvasHost.innerHTML = '';
      },
    };
  },
};
