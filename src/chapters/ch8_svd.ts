import {
  determinant,
  lowRankApprox,
  matClone,
  matIdentity,
  matMul,
  matVecMul,
  pca2D,
  svd,
  svd2x2,
} from '../core/linalg';
import {
  asBoolean,
  asEnum,
  asFiniteNumber,
  asInt,
  asMatrix,
  asPointList2D,
} from '../core/share';
import type {
  ChallengeValidation,
  ChapterInstance,
  ChapterModule,
  ChapterMountContext,
  ChapterShareState,
  LowRankApproxResult,
  Mat,
  SvdResult,
  ThemeMode,
  Vec2,
} from '../core/types';
import { Animator, clamp, easeInOutCubic, lerpMat } from '../engine/animator';
import { Canvas2DScene, type DragHandle2D } from '../engine/canvas2d';
import { fmtNum, matToLatex, mathToHtml } from '../ui/katex';

type SvdTab = 'geom' | 'compress' | 'pca';
type ImageKey = 'letterA' | 'target' | 'wave';

const DEFAULT_SVD_MAT: Mat = [
  [1.8, 0.8],
  [-0.4, 1.2],
];

const RANK1_SVD_MAT: Mat = [
  [2.0, 1.0],
  [1.0, 0.5],
];

const DEFAULT_PCA_POINTS: Vec2[] = [
  [-2.6, -1.6],
  [-2.0, -0.9],
  [-1.4, -1.1],
  [-0.8, -0.2],
  [-0.2, -0.4],
  [0.3, 0.4],
  [0.9, 0.2],
  [1.5, 1.0],
  [2.0, 1.1],
  [2.5, 1.7],
];

const ISOTROPIC_PCA_POINTS: Vec2[] = [
  [-2.0, 0.0],
  [-1.4, 1.4],
  [0.0, 2.0],
  [1.4, 1.4],
  [2.0, 0.0],
  [1.4, -1.4],
  [0.0, -2.0],
  [-1.4, -1.4],
  [-0.6, 0.5],
  [0.6, -0.5],
];

function clonePts(pts: Vec2[]): Vec2[] {
  return pts.map((p) => [p[0], p[1]]);
}

function buildTestImage(key: ImageKey): Mat {
  const N = 64;
  const img: Mat = Array.from({ length: N }, () => new Array<number>(N).fill(0));

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const x = (c / (N - 1)) * 2 - 1; // -1..1
      const y = (r / (N - 1)) * 2 - 1; // -1..1

      if (key === 'target') {
        const dist = Math.hypot(x, y);
        const ring1 = Math.abs(dist - 0.68) < 0.11 ? 0.92 : 0;
        const ring2 = Math.abs(dist - 0.32) < 0.1 ? 0.88 : 0;
        const cross =
          (Math.abs(x) < 0.045 || Math.abs(y) < 0.045) && dist < 0.86 ? 0.72 : 0;
        const diag = Math.abs(x - y) < 0.065 ? 0.48 : 0;
        img[r][c] = clamp(0.08 + Math.max(ring1, ring2, cross, diag), 0, 1);
      } else if (key === 'letterA') {
        // High-contrast architectural 'A' with subtle diagonal shading so rank > 1 is needed
        const ny = (r - 6) / 51; // 0 at top, 1 at bottom
        let val = 0.07 + 0.12 * (1 - Math.abs(x - y * 0.3));
        if (ny >= 0 && ny <= 1) {
          const halfW = 0.08 + 0.56 * ny;
          const leftLeg = Math.abs(x + halfW) < 0.115;
          const rightLeg = Math.abs(x - halfW) < 0.115;
          const crossbar = Math.abs(ny - 0.62) < 0.07 && Math.abs(x) <= halfW;
          const apex = ny < 0.1 && Math.abs(x) < 0.14;
          if (leftLeg || rightLeg || crossbar || apex) {
            val = 0.97;
          }
        }
        img[r][c] = clamp(val, 0, 1);
      } else {
        // Wave interference
        const d1 = Math.hypot(x + 0.38, y + 0.25);
        const d2 = Math.hypot(x - 0.38, y - 0.25);
        const w =
          0.5 +
          0.25 * Math.cos(14 * d1) +
          0.25 * Math.cos(14 * d2);
        img[r][c] = clamp(w, 0, 1);
      }
    }
  }
  return img;
}

function interpRotationOrMat(from: Mat, to: Mat, t: number): Mat {
  // If to is pure rotation (det > 0), smoothly rotate by angle
  if (Math.abs(determinant(to) - 1) < 1e-4 && Math.abs(determinant(from) - 1) < 1e-4) {
    const aFrom = Math.atan2(from[1][0], from[0][0]);
    const aTo = Math.atan2(to[1][0], to[0][0]);
    let diff = aTo - aFrom;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    const ang = aFrom + diff * t;
    const c = Math.cos(ang);
    const s = Math.sin(ang);
    return [
      [c, -s],
      [s, c],
    ];
  }
  return lerpMat(from, to, t);
}

export const ch8Svd: ChapterModule = {
  id: 'ch8',
  number: 8,
  title: '奇异值分解 SVD 与工程应用',
  shortTitle: 'SVD',
  titleEn: 'Singular Value Decomposition & Applications',
  subtitle: '几何三步曲 A = UΣVᵀ、低秩图像压缩与二维点云 PCA 降维',
  tags: ['SVD', '低秩近似', '图像压缩', 'PCA'],
  intuition: {
    headline: '任何矩形矩阵的变换，都不过是“旋转 → 拉伸 → 再旋转”',
    formula: 'A = U \\Sigma V^T',
    summary: '特征分解只适用于方阵，而 SVD 通吃任意 m×n 矩阵：先用 Vᵀ 摆正输入圆，再沿坐标轴按奇异值 σ₁, σ₂ 拉伸成椭圆，最后用 U 旋到目标位置。',
    keyPoints: [
      { title: '奇异值越大，信息越重要', body: 'σ₁ ≥ σ₂ ≥ … ≥ 0 按重要性排好序，扔掉很小的奇异值就能大幅压缩图像。' },
      { title: '条件数 κ = σ₁ / σₘᵢₙ', body: '衡量矩阵把圆压得有多扁；κ 越大，解方程对数值噪声越敏感。' },
      { title: 'PCA 的本质就是 SVD', body: '对去均值数据矩阵做 SVD，右奇异向量就是方差最大的主成分方向。' },
    ],
  },
  presets: [
    {
      id: 'svd-stretch-rotate',
      label: '拉伸与旋转 (A = UΣVᵀ)',
      description: '单位圆依次经历 Vᵀ 旋转、Σ 主轴拉伸与 U 旋转的完整几何三步曲',
    },
    {
      id: 'svd-rank1',
      label: '秩-1 奇异坍缩',
      description: '当 σ₂ = 0 时，二维圆被压扁为穿过原点的线段，条件数趋于无穷',
    },
    {
      id: 'img-letter-a',
      label: '图像压缩 · 字母 A',
      description: '用前 k 个奇异值重构 32×32 灰度图像，观察能量保留率与压缩比',
    },
    {
      id: 'pca-correlated',
      label: '相关二维点云 (PCA)',
      description: '提取散点云主轴 PC₁, PC₂，将二维数据正交投影至一维主成分',
    },
  ],
  challenges: [
    {
      id: 'ch8-cond',
      title: '微挑战 1：高条件数拉伸矩阵',
      prompt: '在几何 SVD 模式下调整 2×2 矩阵 A，使条件数 κ(A) = σ₁/σ₂ ≥ 5（且保持可逆 σ₂ > 0.05）。',
      hint: '让一个方向强烈拉伸而另一个方向显著收缩（例如 diag(3, 0.5) 或靠近奇异但尚未完全坍缩）。',
    },
    {
      id: 'ch8-compress',
      title: '微挑战 2：低秩高保真压缩',
      prompt: '在图像压缩模式（字母 A）下，找到满足 k ≤ 8 且能量保留率 ≥ 90% 的秩 k。',
      hint: '向右拖动秩 k 滑块，观察右侧奇异值能量占比何时突破 90%。',
    },
    {
      id: 'ch8-pca',
      title: '微挑战 3：主成分方差浓缩',
      prompt: '在 PCA 模式下拖动点云散点，使第一主成分 PC₁ 解释的方差比例 ≥ 90%。',
      hint: '将原本圆盘状分布的散点沿着某一条直线（如对角线）拉长、收窄横向散布。',
    },
  ],

  mount(ctx: ChapterMountContext): ChapterInstance {
    let destroyed = false;
    let theme: ThemeMode = ctx.theme;

    let tab: SvdTab = 'geom';
    let matrix: Mat = matClone(DEFAULT_SVD_MAT);
    let svdStepProgress = 3;

    // Image compression state
    let imageKey: ImageKey = 'letterA';
    let rankK = 4;
    let cachedImageKey: ImageKey | null = null;
    let cachedImgMat: Mat = buildTestImage('letterA');
    let cachedImgSvd: SvdResult | null = null;
    let cachedApproxKey = '';
    let cachedApproxRes: LowRankApproxResult | null = null;

    // PCA state
    let pcaPoints: Vec2[] = clonePts(DEFAULT_PCA_POINTS);
    let showPcaProj = true;

    let activeChallengeId: string | null = null;
    const animator = new Animator();

    const scene = new Canvas2DScene(ctx.canvasHost, {
      theme,
      scale: 66,
      onViewChange: () => renderScene(),
    });

    // UI refs
    let tabSeg: { setValue(v: string): void } | null = null;
    let geomWrap: HTMLElement | null = null;
    let compressWrap: HTMLElement | null = null;
    let pcaWrap: HTMLElement | null = null;
    let matInput: { setMatrix(m: Mat): void } | null = null;
    let stepSlider: { setValue(v: number): void } | null = null;
    let imgSeg: { setValue(v: string): void } | null = null;
    let rankSlider: { setValue(v: number): void } | null = null;
    let pcaProjToggle: { setChecked(c: boolean): void } | null = null;

    function getCompressionData(): {
      imgMat: Mat;
      imgSvd: SvdResult;
      approx: LowRankApproxResult;
    } {
      if (cachedImageKey !== imageKey || !cachedImgSvd) {
        cachedImageKey = imageKey;
        cachedImgMat = buildTestImage(imageKey);
        cachedImgSvd = svd(cachedImgMat);
        cachedApproxKey = '';
      }
      const key = `${imageKey}:${rankK}`;
      if (cachedApproxKey !== key || !cachedApproxRes) {
        cachedApproxKey = key;
        cachedApproxRes = lowRankApprox(cachedImgMat, rankK);
      }
      return {
        imgMat: cachedImgMat,
        imgSvd: cachedImgSvd,
        approx: cachedApproxRes,
      };
    }

    function getStageMatrix(): { M: Mat; svdRes: SvdResult } {
      const svdRes = svd2x2(matrix);
      const p = clamp(svdStepProgress, 0, 3);
      if (p <= 1) {
        const t = easeInOutCubic(p);
        const M = interpRotationOrMat(matIdentity(2), svdRes.Vt, t);
        return { M, svdRes };
      }
      if (p <= 2) {
        const t = easeInOutCubic(p - 1);
        const Scur: Mat = [
          [1 + (svdRes.S[0] - 1) * t, 0],
          [0, 1 + (svdRes.S[1] - 1) * t],
        ];
        return { M: matMul(Scur, svdRes.Vt), svdRes };
      }
      const t = easeInOutCubic(p - 2);
      const Ucur = interpRotationOrMat(matIdentity(2), svdRes.U, t);
      const core = matMul(svdRes.Sigma, svdRes.Vt);
      return { M: matMul(Ucur, core), svdRes };
    }

    function validateChallenge(): ChallengeValidation | null {
      if (!activeChallengeId) return null;

      if (activeChallengeId === 'ch8-cond') {
        if (tab !== 'geom') {
          return {
            passed: false,
            progress: 0,
            feedback: '请切回「几何三步曲」模式并调整矩阵 A。',
          };
        }
        const s = svd2x2(matrix);
        const s1 = s.S[0];
        const s2 = s.S[1];
        const cond = s2 > 1e-6 ? s1 / s2 : Infinity;
        const passed = s2 > 0.05 && Number.isFinite(cond) && cond >= 5;
        const progress =
          s2 <= 0.05 ? 0 : clamp((cond - 1) / 4, 0, 1);
        return {
          passed,
          progress: passed ? 1 : progress,
          feedback: passed
            ? `成功！σ₁/σ₂ = ${cond.toFixed(2)} ≥ 5（σ₂ = ${s2.toFixed(2)} > 0.05）。`
            : s2 <= 0.05
            ? `当前 σ₂ = ${s2.toFixed(3)} ≤ 0.05（已奇异退化），需保持可逆且 κ ≥ 5。`
            : `当前条件数 κ = ${cond.toFixed(2)}（目标 ≥ 5），请继续拉大奇异值比例。`,
        };
      }

      if (activeChallengeId === 'ch8-compress') {
        if (tab !== 'compress') {
          return {
            passed: false,
            progress: 0,
            feedback: '请切回「低秩图像压缩」模式并调节秩 k。',
          };
        }
        const { approx } = getCompressionData();
        const energyPct = approx.energyRetained * 100;
        const passed = rankK <= 8 && approx.energyRetained >= 0.9;
        const progress = clamp(approx.energyRetained / 0.9, 0, 1);
        return {
          passed,
          progress: rankK > 8 ? 0.5 : progress,
          feedback: passed
            ? `成功！秩 k = ${rankK} ≤ 8 时已保留 ${energyPct.toFixed(1)}% 能量，压缩比 ${approx.compressionRatio.toFixed(2)}×！`
            : rankK > 8
            ? `当前 k = ${rankK} 超出上限 8，请将 k 降至 8 以内同时保持能量 ≥ 90%。`
            : `当前 k = ${rankK} 仅保留 ${energyPct.toFixed(1)}% 能量（目标 ≥ 90%）。`,
        };
      }

      if (activeChallengeId === 'ch8-pca') {
        if (tab !== 'pca') {
          return {
            passed: false,
            progress: 0,
            feedback: '请切回「二维点云 PCA」模式并拖动散点。',
          };
        }
        const res = pca2D(pcaPoints);
        const ratio = res.explainedVarianceRatio[0];
        const passed = ratio >= 0.9;
        const progress = clamp((ratio - 0.5) / 0.4, 0, 1);
        return {
          passed,
          progress: passed ? 1 : progress,
          feedback: passed
            ? `成功！PC₁ 解释了 ${(ratio * 100).toFixed(1)}% 的总方差，实现高效降维！`
            : `当前 PC₁ 方差解释率为 ${(ratio * 100).toFixed(1)}%（目标 ≥ 90%），请沿主方向拉长点云。`,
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

    function renderGeomScene(): void {
      const pal = scene.getPalette();
      scene.clear();
      scene.drawOriginalReferenceOverlay({
        showUnitCircle: true,
        showUnitSquare: false,
        showBasis: true,
        showNumbers: true,
        alpha: 0.9,
      });

      const a1: Vec2 = [matrix[0][0], matrix[1][0]];
      const a2: Vec2 = [matrix[0][1], matrix[1][1]];
      scene.setHandles([
        {
          id: 'svd-c1',
          pos: a1,
          radius: 12,
          color: pal.textMuted,
          onDrag: (np) => {
            matrix[0][0] = clamp(Number(np[0].toFixed(2)), -4, 4);
            matrix[1][0] = clamp(Number(np[1].toFixed(2)), -4, 4);
            matInput?.setMatrix(matClone(matrix));
            renderAll();
            notifyChallenge();
          },
        },
        {
          id: 'svd-c2',
          pos: a2,
          radius: 12,
          color: pal.textMuted,
          onDrag: (np) => {
            matrix[0][1] = clamp(Number(np[0].toFixed(2)), -4, 4);
            matrix[1][1] = clamp(Number(np[1].toFixed(2)), -4, 4);
            matInput?.setMatrix(matClone(matrix));
            renderAll();
            notifyChallenge();
          },
        },
      ]);

      const { M, svdRes } = getStageMatrix();
      scene.drawTransformedGrid(M, {
        range: 5,
        step: 1,
        color: pal.primary,
        alpha: 0.28,
      });

      // Transformed ellipse M * unit circle
      scene.drawEllipseTransformed(M, {
        fill: pal.surfacePos,
        stroke: pal.primary,
        width: 2.4,
      });

      // Singular vectors v1, v2 transformed by M
      const v1: Vec2 = [svdRes.V[0][0], svdRes.V[1][0]];
      const v2: Vec2 = [svdRes.V[0][1], svdRes.V[1][1]];
      const mv1 = matVecMul(M, v1) as Vec2;
      const mv2 = matVecMul(M, v2) as Vec2;

      scene.drawVector([0, 0], mv1, {
        color: pal.secondary,
        width: 2.8,
        label: svdStepProgress >= 1.8 ? 'σ₁u₁' : 'v₁',
      });
      scene.drawVector([0, 0], mv2, {
        color: pal.accent,
        width: 2.8,
        label: svdStepProgress >= 1.8 ? 'σ₂u₂' : 'v₂',
      });

      scene.drawPoint(a1, { radius: 4, color: pal.textMuted, label: 'Ae₁' });
      scene.drawPoint(a2, { radius: 4, color: pal.textMuted, label: 'Ae₂' });
      scene.drawHandles();

      const stageLabel =
        svdStepProgress < 0.5
          ? '0. 单位圆与右奇异基 v₁, v₂'
          : svdStepProgress < 1.5
          ? '1. Vᵀ 旋转对齐坐标轴'
          : svdStepProgress < 2.5
          ? '2. Σ 沿坐标轴主拉伸 (σ₁, σ₂)'
          : '3. U 旋转至目标空间 (A = UΣVᵀ)';

      scene.drawLegend([
        { label: stageLabel, color: pal.primary },
        { label: `主奇异半轴 σ₁ = ${svdRes.S[0].toFixed(2)}`, color: pal.secondary },
        { label: `次奇异半轴 σ₂ = ${svdRes.S[1].toFixed(2)}`, color: pal.accent },
      ]);
    }

    function renderCompressScene(): void {
      const pal = scene.getPalette();
      scene.clear();
      scene.setHandles([]);

      const c2d = scene.getContext();
      if (!c2d) return;

      const { width, height } = scene.getSize();
      const { imgMat, imgSvd, approx } = getCompressionData();
      const N = imgMat.length;

      const padX = Math.max(16, width * 0.04);
      const topY = 44;
      const chartH = clamp(height * 0.25, 86, 136);
      const availW = (width - padX * 3) * 0.5;
      const availH = height - topY - chartH - 52;
      const imgSize = Math.max(96, Math.min(availW, availH, 320));

      const totalImgW = imgSize * 2 + padX;
      const startX = (width - totalImgW) * 0.5;
      const leftX = startX;
      const rightX = startX + imgSize + padX;

      const drawMatrixImage = (mat: Mat, x0: number, y0: number, size: number, title: string) => {
        const cell = size / N;
        c2d.save();
        for (let r = 0; r < N; r++) {
          for (let c = 0; c < N; c++) {
            const v = clamp(Math.round(mat[r][c] * 255), 0, 255);
            c2d.fillStyle = `rgb(${v},${v},${v})`;
            c2d.fillRect(x0 + c * cell, y0 + r * cell, cell + 0.4, cell + 0.4);
          }
        }
        c2d.strokeStyle = pal.gridMajor;
        c2d.lineWidth = 1.5;
        c2d.strokeRect(x0, y0, size, size);
        c2d.fillStyle = pal.text;
        c2d.font = '600 13px system-ui, -apple-system, sans-serif';
        c2d.textAlign = 'center';
        c2d.textBaseline = 'bottom';
        c2d.fillText(title, x0 + size * 0.5, y0 - 8);
        c2d.restore();
      };

      drawMatrixImage(imgMat, leftX, topY, imgSize, '原始图像 (32×32, 秩 32)');
      drawMatrixImage(
        approx.approx,
        rightX,
        topY,
        imgSize,
        `秩-${rankK} 近似 (能量 ${(approx.energyRetained * 100).toFixed(1)}%)`
      );

      // Singular value spectrum bar chart
      const chartX = padX;
      const chartW = width - padX * 2;
      const chartY = topY + imgSize + 36;
      const maxS = Math.max(1e-6, imgSvd.S[0] ?? 1);
      const barW = chartW / imgSvd.S.length;

      c2d.save();
      c2d.fillStyle = pal.text;
      c2d.font = '600 12px system-ui, -apple-system, sans-serif';
      c2d.textAlign = 'left';
      c2d.textBaseline = 'bottom';
      c2d.fillText(
        `奇异值谱 σ₁…σ₃₂ (已选前 ${rankK} 项 · 压缩比 ${approx.compressionRatio.toFixed(2)}× · 相对误差 ${(approx.relativeFrobError * 100).toFixed(1)}%)`,
        chartX,
        chartY - 6
      );

      c2d.strokeStyle = pal.gridMajor;
      c2d.lineWidth = 1;
      c2d.strokeRect(chartX, chartY, chartW, chartH);

      imgSvd.S.forEach((s, idx) => {
        const h = (s / maxS) * (chartH - 10);
        c2d.fillStyle = idx < rankK ? pal.primary : pal.textMuted;
        c2d.globalAlpha = idx < rankK ? 0.92 : 0.35;
        c2d.fillRect(
          chartX + idx * barW + 1.5,
          chartY + chartH - h - 2,
          Math.max(2, barW - 3),
          h
        );
      });
      c2d.restore();
    }

    function renderPcaScene(): void {
      const pal = scene.getPalette();
      scene.clear();
      scene.drawGrid({ step: 1 });

      const handles: DragHandle2D[] = pcaPoints.map((pt, idx) => ({
        id: `pca-${idx}`,
        pos: pt,
        radius: 12,
        color: pal.secondary,
        onDrag: (np) => {
          pcaPoints[idx] = [
            clamp(Number(np[0].toFixed(2)), -5.5, 5.5),
            clamp(Number(np[1].toFixed(2)), -4.2, 4.2),
          ];
          renderAll();
          notifyChallenge();
        },
      }));
      scene.setHandles(handles);

      const res = pca2D(pcaPoints);
      const [muX, muY] = res.mean;
      const [pc1, pc2] = res.components;
      const s1 = Math.sqrt(Math.max(0, res.eigenvalues[0]));
      const s2 = Math.sqrt(Math.max(0, res.eigenvalues[1]));

      // Principal line PC1 through mean
      scene.drawInfiniteLine(res.mean, pc1, {
        color: pal.primary,
        width: 1.8,
        dashed: true,
        alpha: 0.7,
      });

      // 2-std covariance ellipse
      const covEllMat: Mat = [
        [2 * s1 * pc1[0], 2 * s2 * pc2[0]],
        [2 * s1 * pc1[1], 2 * s2 * pc2[1]],
      ];
      scene.drawEllipseTransformed(covEllMat, {
        center: res.mean,
        fill: pal.surfacePos,
        stroke: pal.primary,
        width: 1.8,
        alpha: 0.85,
      });

      // Orthogonal projections onto PC1
      if (showPcaProj) {
        pcaPoints.forEach((pt, i) => {
          const rec = res.reconstructed1D[i];
          scene.drawLine(pt, rec, {
            color: pal.accent,
            width: 1.4,
            dashed: true,
            alpha: 0.75,
          });
          scene.drawPoint(rec, {
            radius: 3.2,
            color: pal.primary,
          });
        });
      }

      // Principal component vectors scaled by 2*std
      const scale1 = Math.max(0.6, 2 * s1);
      const scale2 = Math.max(0.4, 2 * s2);
      scene.drawVector(res.mean, [muX + pc1[0] * scale1, muY + pc1[1] * scale1], {
        color: pal.positive,
        width: 3,
        label: 'PC₁',
      });
      scene.drawVector(res.mean, [muX + pc2[0] * scale2, muY + pc2[1] * scale2], {
        color: pal.purple,
        width: 2.4,
        label: 'PC₂',
      });

      // Points & Mean
      pcaPoints.forEach((pt) => {
        scene.drawPoint(pt, {
          radius: 5,
          color: pal.secondary,
          stroke: pal.bg,
        });
      });
      scene.drawPoint(res.mean, {
        radius: 6,
        color: pal.text,
        stroke: pal.primary,
        label: 'μ',
      });

      scene.drawHandles();
      scene.drawLegend([
        { label: `PC₁ 方差占比 ${(res.explainedVarianceRatio[0] * 100).toFixed(1)}%`, color: pal.positive },
        { label: `PC₂ 方差占比 ${(res.explainedVarianceRatio[1] * 100).toFixed(1)}%`, color: pal.purple },
        { label: '正交投影降维点 (可拖动散点)', color: pal.accent },
      ]);
    }

    function renderScene(): void {
      if (destroyed) return;
      if (tab === 'geom') {
        renderGeomScene();
      } else if (tab === 'compress') {
        renderCompressScene();
      } else {
        renderPcaScene();
      }
    }

    function renderMathPanel(): void {
      if (destroyed) return;
      if (tab === 'geom') {
        const s = svd2x2(matrix);
        const condStr = Number.isFinite(s.conditionNumber)
          ? fmtNum(s.conditionNumber)
          : '\\infty';
        ctx.mathHost.innerHTML = `
          <div class="math-block">
            <div class="math-label">奇异值分解 A = U Σ Vᵀ</div>
            ${mathToHtml(`A = ${matToLatex(matrix)} = ${matToLatex(s.U)} ${matToLatex(s.Sigma)} ${matToLatex(s.Vt)}`, true)}
          </div>
          <div class="math-block">
            <div class="math-label">奇异值与条件数</div>
            ${mathToHtml(`\\sigma_1 = ${fmtNum(s.S[0])}, \\quad \\sigma_2 = ${fmtNum(s.S[1])}, \\quad \\operatorname{rank}(A) = ${s.rank}`, true)}
            ${mathToHtml(`\\kappa(A) = \\frac{\\sigma_1}{\\sigma_2} = ${condStr}`, true)}
          </div>
        `;
      } else if (tab === 'compress') {
        const { imgSvd, approx } = getCompressionData();
        const top3 = imgSvd.S.slice(0, 3).map((v) => fmtNum(v)).join(', ');
        ctx.mathHost.innerHTML = `
          <div class="math-block">
            <div class="math-label">截断 SVD 低秩近似 (32×32)</div>
            ${mathToHtml(`A_k = \\sum_{i=1}^{k} \\sigma_i u_i v_i^T, \\quad k = ${rankK}`, true)}
            ${mathToHtml(`\\sigma_{1..3} = (${top3}, \\dots)`, true)}
          </div>
          <div class="math-block">
            <div class="math-label">压缩效率与 Frobenius 能量保留</div>
            ${mathToHtml(`\\text{Energy}(k) = \\frac{\\sum_{i=1}^k \\sigma_i^2}{\\sum_{i=1}^{32} \\sigma_i^2} = ${fmtNum(approx.energyRetained * 100, 1)}\\%`, true)}
            ${mathToHtml(`\\frac{\\|A - A_k\\|_F}{\\|A\\|_F} = ${fmtNum(approx.relativeFrobError * 100, 1)}\\%, \\quad \\text{压缩比} = ${fmtNum(approx.compressionRatio, 2)}\\times`, true)}
          </div>
        `;
      } else {
        const res = pca2D(pcaPoints);
        const covMat: Mat = [
          [
            res.eigenvalues[0] * res.components[0][0] * res.components[0][0] +
              res.eigenvalues[1] * res.components[1][0] * res.components[1][0],
            res.eigenvalues[0] * res.components[0][0] * res.components[0][1] +
              res.eigenvalues[1] * res.components[1][0] * res.components[1][1],
          ],
          [
            res.eigenvalues[0] * res.components[0][0] * res.components[0][1] +
              res.eigenvalues[1] * res.components[1][0] * res.components[1][1],
            res.eigenvalues[0] * res.components[0][1] * res.components[0][1] +
              res.eigenvalues[1] * res.components[1][1] * res.components[1][1],
          ],
        ];
        ctx.mathHost.innerHTML = `
          <div class="math-block">
            <div class="math-label">样本均值与协方差矩阵特征分解</div>
            ${mathToHtml(`\\mu = ${matToLatex([[res.mean[0]], [res.mean[1]]])}, \\quad \\Sigma = ${matToLatex(covMat)}`, true)}
          </div>
          <div class="math-block">
            <div class="math-label">主成分方差与解释率</div>
            ${mathToHtml(`\\lambda_1 = ${fmtNum(res.eigenvalues[0])}\\;(${fmtNum(res.explainedVarianceRatio[0] * 100, 1)}\\%), \\quad \\lambda_2 = ${fmtNum(res.eigenvalues[1])}\\;(${fmtNum(res.explainedVarianceRatio[1] * 100, 1)}\\%)`, true)}
            ${mathToHtml(`PC_1 = ${matToLatex([[res.components[0][0]], [res.components[0][1]]])}, \\quad PC_2 = ${matToLatex([[res.components[1][0]], [res.components[1][1]]])}`, true)}
          </div>
        `;
      }
    }

    function renderAll(): void {
      renderScene();
      renderMathPanel();
    }

    function syncTabUI(): void {
      if (geomWrap) {
        const card = (geomWrap.parentElement as HTMLElement | null) ?? geomWrap;
        card.style.display = tab === 'geom' ? '' : 'none';
        geomWrap.style.display = tab === 'geom' ? '' : 'none';
      }
      if (compressWrap) {
        const card = (compressWrap.parentElement as HTMLElement | null) ?? compressWrap;
        card.style.display = tab === 'compress' ? '' : 'none';
        compressWrap.style.display = tab === 'compress' ? '' : 'none';
      }
      if (pcaWrap) {
        const card = (pcaWrap.parentElement as HTMLElement | null) ?? pcaWrap;
        card.style.display = tab === 'pca' ? '' : 'none';
        pcaWrap.style.display = tab === 'pca' ? '' : 'none';
      }
    }

    // Build UI
    const secTab = ctx.ui.createSection(ctx.controlsHost, 'SVD 实验室子模块');
    tabSeg = ctx.ui.createSegmentedControl(secTab, {
      options: [
        { value: 'geom', label: '几何三步曲' },
        { value: 'compress', label: '低秩图像压缩' },
        { value: 'pca', label: '二维点云 PCA' },
      ],
      value: tab,
      onChange: (val) => {
        animator.cancel();
        tab = val as SvdTab;
        syncTabUI();
        renderAll();
        notifyChallenge();
      },
    });

    // Geom tab controls
    geomWrap = ctx.ui.createSection(ctx.controlsHost, '2×2 SVD 几何变换控制');
    matInput = ctx.ui.createMatrixInput(geomWrap, {
      label: '矩阵 A',
      matrix,
      min: -4,
      max: 4,
      step: 0.1,
      onChange: (m) => {
        matrix = matClone(m);
        renderAll();
        notifyChallenge();
      },
    });
    stepSlider = ctx.ui.createSlider(geomWrap, {
      label: '三步曲进度 (0→Vᵀ→Σ→U)',
      min: 0,
      max: 3,
      step: 0.02,
      value: svdStepProgress,
      onChange: (v) => {
        animator.cancel();
        svdStepProgress = v;
        renderScene();
      },
    });
    ctx.ui.createButtonGroup(geomWrap, [
      {
        id: 's0',
        label: '0: 原圆',
        variant: 'ghost',
        onClick: () => {
          animator.cancel();
          svdStepProgress = 0;
          stepSlider?.setValue(0);
          renderScene();
        },
      },
      {
        id: 's1',
        label: '1: Vᵀ',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          svdStepProgress = 1;
          stepSlider?.setValue(1);
          renderScene();
        },
      },
      {
        id: 's2',
        label: '2: Σ',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          svdStepProgress = 2;
          stepSlider?.setValue(2);
          renderScene();
        },
      },
      {
        id: 's3',
        label: '3: U',
        variant: 'secondary',
        onClick: () => {
          animator.cancel();
          svdStepProgress = 3;
          stepSlider?.setValue(3);
          renderScene();
        },
      },
      {
        id: 'splay',
        label: '播放三步动画',
        variant: 'primary',
        onClick: () => {
          svdStepProgress = 0;
          animator.tween(2400, (p) => {
            svdStepProgress = p * 3;
            stepSlider?.setValue(Number(svdStepProgress.toFixed(2)));
            renderScene();
          });
        },
      },
    ]);

    // Compress tab controls
    compressWrap = ctx.ui.createSection(ctx.controlsHost, '低秩图像压缩 (64×64)');
    imgSeg = ctx.ui.createSegmentedControl(compressWrap, {
      label: '内置测试图像',
      options: [
        { value: 'letterA', label: '字母 A' },
        { value: 'target', label: '几何靶环' },
        { value: 'wave', label: '波纹干涉' },
      ],
      value: imageKey,
      onChange: (val) => {
        imageKey = val as ImageKey;
        renderAll();
        notifyChallenge();
      },
    });
    rankSlider = ctx.ui.createSlider(compressWrap, {
      label: '保留奇异值秩 k',
      min: 1,
      max: 32,
      step: 1,
      value: rankK,
      onChange: (v) => {
        rankK = clamp(Math.round(v), 1, 32);
        renderAll();
        notifyChallenge();
      },
    });

    // PCA tab controls
    pcaWrap = ctx.ui.createSection(ctx.controlsHost, '二维点云 PCA 控制');
    pcaProjToggle = ctx.ui.createToggle(pcaWrap, {
      label: '显示向 PC₁ 的正交投影降维线',
      checked: showPcaProj,
      onChange: (checked) => {
        showPcaProj = checked;
        renderScene();
      },
    });
    ctx.ui.createButtonGroup(pcaWrap, [
      {
        id: 'pca-corr',
        label: '强相关云',
        variant: 'secondary',
        onClick: () => {
          pcaPoints = clonePts(DEFAULT_PCA_POINTS);
          renderAll();
          notifyChallenge();
        },
      },
      {
        id: 'pca-iso',
        label: '各向同性云',
        variant: 'ghost',
        onClick: () => {
          pcaPoints = clonePts(ISOTROPIC_PCA_POINTS);
          renderAll();
          notifyChallenge();
        },
      },
    ]);

    syncTabUI();
    renderAll();

    return {
      applyPreset(presetId: string): void {
        animator.cancel();
        activeChallengeId = null;
        ctx.onChallengeUpdate({ activeChallengeId: null, validation: null });

        if (presetId === 'svd-stretch-rotate') {
          tab = 'geom';
          matrix = matClone(DEFAULT_SVD_MAT);
          svdStepProgress = 3;
        } else if (presetId === 'svd-rank1') {
          tab = 'geom';
          matrix = matClone(RANK1_SVD_MAT);
          svdStepProgress = 3;
        } else if (presetId === 'img-letter-a') {
          tab = 'compress';
          imageKey = 'letterA';
          rankK = 4;
        } else if (presetId === 'pca-correlated') {
          tab = 'pca';
          pcaPoints = clonePts(DEFAULT_PCA_POINTS);
        }

        tabSeg?.setValue(tab);
        matInput?.setMatrix(matClone(matrix));
        stepSlider?.setValue(svdStepProgress);
        imgSeg?.setValue(imageKey);
        rankSlider?.setValue(rankK);
        syncTabUI();
        renderAll();
      },

      startChallenge(challengeId: string | null): void {
        animator.cancel();
        activeChallengeId = challengeId;

        if (challengeId === 'ch8-cond') {
          tab = 'geom';
          matrix = [
            [1.5, 0],
            [0, 1.2],
          ]; // cond = 1.25 < 5 -> non-passing
          svdStepProgress = 3;
        } else if (challengeId === 'ch8-compress') {
          tab = 'compress';
          imageKey = 'letterA';
          rankK = 1; // rank-1 energy on letterA < 0.90 -> non-passing
        } else if (challengeId === 'ch8-pca') {
          tab = 'pca';
          pcaPoints = clonePts(ISOTROPIC_PCA_POINTS); // PC1 ratio ~ 0.50 < 0.90 -> non-passing
        }

        tabSeg?.setValue(tab);
        matInput?.setMatrix(matClone(matrix));
        stepSlider?.setValue(svdStepProgress);
        imgSeg?.setValue(imageKey);
        rankSlider?.setValue(rankK);
        syncTabUI();
        renderAll();
        notifyChallenge();
      },

      getChallengeValidation(): ChallengeValidation | null {
        return validateChallenge();
      },

      getShareState(): ChapterShareState {
        return {
          tab,
          matrix: matClone(matrix),
          svdStepProgress,
          imageKey,
          rankK,
          pcaPoints: clonePts(pcaPoints),
          showPcaProj,
        };
      },

      applyShareState(raw: ChapterShareState): void {
        animator.cancel();
        if (!raw || typeof raw !== 'object') return;

        tab = asEnum(raw.tab, ['geom', 'compress', 'pca'] as const, tab);
        matrix = asMatrix(raw.matrix, 2, 2, matrix, -4, 4);
        svdStepProgress = asFiniteNumber(raw.svdStepProgress, svdStepProgress, 0, 3);
        imageKey = asEnum(raw.imageKey, ['letterA', 'target', 'wave'] as const, imageKey);
        rankK = asInt(raw.rankK, rankK, 1, 32);
        pcaPoints = asPointList2D(raw.pcaPoints, 3, 20, pcaPoints, -5.5, 5.5, -4.2, 4.2);
        showPcaProj = asBoolean(raw.showPcaProj, showPcaProj);

        tabSeg?.setValue(tab);
        matInput?.setMatrix(matClone(matrix));
        stepSlider?.setValue(Number(svdStepProgress.toFixed(2)));
        imgSeg?.setValue(imageKey);
        rankSlider?.setValue(rankK);
        pcaProjToggle?.setChecked(showPcaProj);
        syncTabUI();
        renderAll();
        notifyChallenge();
      },

      setTheme(nextTheme: ThemeMode): void {
        theme = nextTheme;
        scene.setTheme(nextTheme);
        renderScene();
      },

      exportPNG(filename = 'ch8-svd.png'): void {
        scene.exportPNG(filename);
      },

      resize(): void {
        scene.resize();
        renderScene();
      },

      playDemo(): void {
        animator.cancel();
        if (tab === 'geom') {
          svdStepProgress = 0;
          stepSlider?.setValue(0);
          animator.tween(2400, (t) => {
            svdStepProgress = t * 3;
            stepSlider?.setValue(Number(svdStepProgress.toFixed(2)));
            renderScene();
          }, () => {
            svdStepProgress = 3;
            stepSlider?.setValue(3);
            renderAll();
          });
        } else if (tab === 'compress') {
          rankK = 1;
          rankSlider?.setValue(1);
          animator.tween(2200, (t) => {
            const nextK = Math.max(1, Math.min(20, Math.round(1 + t * 19)));
            if (nextK !== rankK) {
              rankK = nextK;
              rankSlider?.setValue(rankK);
              renderAll();
            }
          });
        } else {
          showPcaProj = !showPcaProj;
          renderAll();
        }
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
