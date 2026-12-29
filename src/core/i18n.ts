import type { StorageLike } from './progress';
import type { ChapterModule, LocaleMode } from './types';

export const LOCALE_STORAGE_KEY = 'la-lab-locale';

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage === null) return null;
  if (storage !== undefined) return storage;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore SecurityError or unavailable storage
  }
  return null;
}

export function loadStoredLocale(storage?: StorageLike | null): LocaleMode {
  const backing = resolveStorage(storage);
  if (!backing) return 'zh';
  try {
    const raw = backing.getItem(LOCALE_STORAGE_KEY);
    return raw === 'en' ? 'en' : 'zh';
  } catch {
    return 'zh';
  }
}

export function saveLocale(locale: LocaleMode, storage?: StorageLike | null): void {
  const backing = resolveStorage(storage);
  if (!backing) return;
  try {
    backing.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage errors
  }
}

export interface UICopy {
  brandTitle: string;
  chapterNavAria: string;
  themeToLight: string;
  themeToDark: string;
  themeToLightAria: string;
  themeToDarkAria: string;
  copyLink: string;
  copyLinkTitle: string;
  toastLinkCopied: string;
  toastLinkFallback: string;
  exportPng: string;
  exportPngTitle: string;
  exportWebm: string;
  exportWebmTitle: string;
  exportWebmStopFmt: (sec: number) => string;
  toastWebmStarted: string;
  toastWebmDone: string;
  toastWebmStopped: string;
  toastWebmUnsupported: string;
  toastWebmError: string;
  toastWebmCancelled: string;
  localeToggle: string;
  localeToggleTitle: string;
  progressBadgeTitle: string;
  progressModalTitle: string;
  progressModalSubtitleFmt: (done: number, total: number) => string;
  progressJump: string;
  progressDoneLabel: string;
  progressReset: string;
  progressResetConfirmPrompt: string;
  progressResetConfirmYes: string;
  progressResetCancel: string;
  progressClose: string;
  toastProgressReset: string;
  toastChallengePassedFmt: (title: string) => string;
  canvasHint: string;
  playDemo: string;
  inspectorAria: string;
  tabIntuition: string;
  tabControls: string;
  tabChallenges: string;
  mathSectionLabel: string;
  keyPointsSectionLabel: string;
  challengesHintTitle: string;
  challengeExit: string;
  challengeIdlePrompt: string;
  challengeHintSummary: string;
  challengeBadgePassed: string;
  challengeBadgePending: string;
  challengeCompletedTag: string;
  chapterDoneAria: string;
  chBadgeFmt: (n: number) => string;
}

export const UI_COPY: Record<LocaleMode, UICopy> = {
  zh: {
    brandTitle: 'Linear Algebra Lab',
    chapterNavAria: '章节导航',
    themeToLight: '☀ 白板',
    themeToDark: '🌙 深色',
    themeToLightAria: '切换为浅色白板主题',
    themeToDarkAria: '切换为深色 3B1B 主题',
    copyLink: '复制链接',
    copyLinkTitle: '复制包含当前参数的分享链接',
    toastLinkCopied: '已复制参数分享链接',
    toastLinkFallback: '复制失败，请手动复制地址栏链接',
    exportPng: '导出 PNG',
    exportPngTitle: '将当前画布导出为高清 PNG',
    exportWebm: '录制 WebM',
    exportWebmTitle: '录制当前画布动画为 WebM 视频（4 秒）',
    exportWebmStopFmt: (sec) => `停止 (${sec}s)`,
    toastWebmStarted: '开始录制 WebM 动画…',
    toastWebmDone: 'WebM 视频已导出',
    toastWebmStopped: '已提前停止并导出 WebM',
    toastWebmUnsupported: '当前浏览器不支持 WebM 画布录制',
    toastWebmError: 'WebM 录制失败',
    toastWebmCancelled: '已取消 WebM 录制',
    localeToggle: 'EN',
    localeToggleTitle: 'Switch interface language to English',
    progressBadgeTitle: '查看全章微挑战通关进度',
    progressModalTitle: '学习进度总览',
    progressModalSubtitleFmt: (done, total) => `已完成 ${done} / ${total} 个微挑战`,
    progressJump: '前往本章',
    progressDoneLabel: '已通关',
    progressReset: '重置进度',
    progressResetConfirmPrompt: '确定清空所有章节的微挑战通关记录吗？',
    progressResetConfirmYes: '确认清空',
    progressResetCancel: '取消',
    progressClose: '关闭',
    toastProgressReset: '已清空所有微挑战进度',
    toastChallengePassedFmt: (title) => `已达成微挑战：${title}`,
    canvasHint: '拖拽彩色圆点调参 · 空白处拖动旋转 · 滚轮缩放 · Shift 竖直/吸附',
    playDemo: '▶ 播放直觉动画',
    inspectorAria: '右侧检查器面板',
    tabIntuition: '直觉与推导',
    tabControls: '参数精调',
    tabChallenges: '微挑战',
    mathSectionLabel: '实时演算 KaTeX',
    keyPointsSectionLabel: '核心定理与考点速查',
    challengesHintTitle: '动手调参数过关',
    challengeExit: '退出挑战',
    challengeIdlePrompt: '选择上方任意微挑战开始实验，去画布拖动或切到「参数精调」达成目标。',
    challengeHintSummary: '查看提示 Hint',
    challengeBadgePassed: '已达成',
    challengeBadgePending: '进行中',
    challengeCompletedTag: '已完成',
    chapterDoneAria: '本章微挑战已全部通关',
    chBadgeFmt: (n) => `Ch ${n}`,
  },
  en: {
    brandTitle: 'Linear Algebra Lab',
    chapterNavAria: 'Chapters',
    themeToLight: '☀ Light',
    themeToDark: '🌙 Dark',
    themeToLightAria: 'Switch to Light Whiteboard theme',
    themeToDarkAria: 'Switch to Dark 3B1B theme',
    copyLink: 'Link',
    copyLinkTitle: 'Copy shareable link with current parameters',
    toastLinkCopied: 'Shareable link copied',
    toastLinkFallback: 'Please copy the URL from the address bar',
    exportPng: 'PNG',
    exportPngTitle: 'Export current canvas as high-DPI PNG',
    exportWebm: 'WebM',
    exportWebmTitle: 'Record current canvas animation as WebM (4s)',
    exportWebmStopFmt: (sec) => `Stop (${sec}s)`,
    toastWebmStarted: 'Recording WebM clip…',
    toastWebmDone: 'WebM video exported',
    toastWebmStopped: 'Recording stopped and WebM exported',
    toastWebmUnsupported: 'WebM canvas recording is not supported in this browser',
    toastWebmError: 'WebM recording failed',
    toastWebmCancelled: 'WebM recording cancelled',
    localeToggle: '中文',
    localeToggleTitle: '切换界面语言为中文',
    progressBadgeTitle: 'View challenge progress across chapters',
    progressModalTitle: 'Challenge Progress',
    progressModalSubtitleFmt: (done, total) => `Completed ${done} / ${total} micro-challenges`,
    progressJump: 'Open',
    progressDoneLabel: 'Done',
    progressReset: 'Reset',
    progressResetConfirmPrompt: 'Clear all completed challenge records across every chapter?',
    progressResetConfirmYes: 'Clear All',
    progressResetCancel: 'Cancel',
    progressClose: 'Close',
    toastProgressReset: 'All challenge progress cleared',
    toastChallengePassedFmt: (title) => `Challenge passed: ${title}`,
    canvasHint: 'Drag colored handles · Drag canvas to orbit · Scroll to zoom · Shift to snap',
    playDemo: '▶ Play Intuition Demo',
    inspectorAria: 'Inspector panels',
    tabIntuition: 'Intuition',
    tabControls: 'Controls',
    tabChallenges: 'Challenges',
    mathSectionLabel: 'Live KaTeX Derivation',
    keyPointsSectionLabel: 'Key Theorems & Takeaways',
    challengesHintTitle: 'Adjust parameters to pass',
    challengeExit: 'Exit',
    challengeIdlePrompt: 'Select a micro-challenge above, then drag on the canvas or adjust parameters in Controls.',
    challengeHintSummary: 'Show Hint',
    challengeBadgePassed: 'Passed',
    challengeBadgePending: 'In Progress',
    challengeCompletedTag: 'Done',
    chapterDoneAria: 'All challenges completed in this chapter',
    chBadgeFmt: (n) => `Ch ${n}`,
  },
};

export interface LocalizedChapterCopy {
  title: string;
  shortTitle: string;
  subtitle: string;
  intuition: {
    headline: string;
    summary: string;
    keyPoints: Array<{ title: string; body: string }>;
  } | null;
  presets: Record<string, { label: string; description: string }>;
  challenges: Record<string, { title: string; prompt: string; hint: string }>;
}

const CHAPTER_COPY_EN: Record<string, LocalizedChapterCopy> = {
  ch1: {
    title: 'Vectors & Linear Combinations',
    shortTitle: 'Vec',
    subtitle: 'Drag basis vectors and scalar weights to see the Span and dimension collapse under linear dependence.',
    intuition: {
      headline: 'Every place linear combinations can reach is the Span',
      summary: 'Think of vectors as scalable arrows. When two arrows are not collinear, scaling and adding them covers the whole plane; once collinear, the entire world collapses to a line.',
      keyPoints: [
        { title: 'Independent = No Redundant Arrows', body: 'Each new vector unlocks a fresh dimension: at most 2 in 2D and 3 in 3D.' },
        { title: 'Dependent = Dimension Collapse', body: 'When one vector is a combination of the others (e.g. v₂ = k·v₁), the Span loses a dimension and the matrix becomes singular.' },
        { title: 'Maximal Independent Subset', body: 'The minimum number of vectors needed to span the same subspace is the rank.' },
      ],
    },
    presets: {
      'standard-basis': {
        label: 'Standard Basis',
        description: 'Orthonormal basis e₁=(1,0), e₂=(0,1) spanning all of ℝ².',
      },
      'orthogonal-pair': {
        label: 'Orthogonal Pair',
        description: 'Perpendicular vectors v₁=(2,1), v₂=(-1,2) meeting at 90°.',
      },
      'collinear-collapse': {
        label: 'Collinear Collapse',
        description: 'v₂ = 2v₁ creates dependence, collapsing the Span into a 1D line.',
      },
      'coplanar-3d': {
        label: '3D Coplanar Trap',
        description: 'Three nonzero vectors lie in one plane (v₃ = v₁ + v₂) and fail to span ℝ³.',
      },
    },
    challenges: {
      'target-combo': {
        title: 'Hit the Target Vector',
        prompt: 'In 2D mode, adjust c₁, c₂ (or drag vectors) so w = c₁v₁ + c₂v₂ reaches b = (3, 2) within error 0.2.',
        hint: 'Watch the distance between the blue arrow w and the gold ring at b = (3, 2); c₁ = 3, c₂ = 2 hits it exactly.',
      },
      'rank1-collapse': {
        title: 'Trigger Dimension Collapse',
        prompt: 'Drag v₂ so nonzero v₁ and v₂ become collinear, reducing the Span dimension to 1 (Rank = 1).',
        hint: 'Align v₂ parallel or antiparallel to v₁ (e.g. v₂ = k·v₁) and watch the collinearity warning.',
      },
      'orthogonal-pair': {
        title: 'Build an Orthogonal Pair',
        prompt: 'Rotate two nonzero 2D vectors v₁ and v₂ until their angle is within 3° of 90°.',
        hint: 'Orthogonality means v₁·v₂ = 0; try placing v₂ near (-y₁, x₁).',
      },
    },
  },
  ch2: {
    title: 'Matrices & Linear Transformations',
    shortTitle: 'Mat',
    subtitle: 'Drag basis vectors to morph the entire coordinate grid and compare dashed original axes with transformed axes.',
    intuition: {
      headline: 'A matrix’s columns tell you where e₁ and e₂ land',
      summary: 'The gray dashed grid is the untouched original plane; the cyan grid is the transformed world. Lines stay straight, parallel, and evenly spaced while the origin stays fixed.',
      keyPoints: [
        { title: 'Read a Matrix from the Grid', body: 'Column 1 shows where (1,0) goes, column 2 shows where (0,1) goes, and every other point follows proportionally.' },
        { title: 'Order Matters: AB ≠ BA', body: '“Rotate then shear” and “shear then rotate” generally produce completely different grids.' },
        { title: 'Inverse A⁻¹ = Rewind', body: 'As long as area is not crushed to zero (det ≠ 0), A⁻¹ maps the warped grid cleanly back to the identity.' },
      ],
    },
    presets: {
      'rot-90': {
        label: '90° Rotation',
        description: 'Orthogonal rotation: e₁→(0,1), e₂→(-1,0), preserving area and angles.',
      },
      'horiz-shear': {
        label: 'Horizontal Shear',
        description: 'Keeps e₁=(1,0) fixed and pushes e₂ to (1.5, 1) with area unchanged.',
      },
      'non-commute': {
        label: 'AB ≠ BA Pair',
        description: 'Compare shear-then-rotate (AB) against rotate-then-shear (BA).',
      },
      'line-proj': {
        label: 'Line Projection',
        description: 'Singular matrix squishes ℝ² onto a line; no inverse can restore it.',
      },
    },
    challenges: {
      'match-rot90': {
        title: 'Match 90° Rotation',
        prompt: 'Adjust matrix A (or drag T(e₁), T(e₂)) to match the 90° CCW rotation [[0, -1], [1, 0]] within 0.15.',
        hint: 'Place column 1 T(e₁) at (0, 1) and column 2 T(e₂) at (-1, 0).',
      },
      'build-shear': {
        title: 'Build a Shear Matrix',
        prompt: 'Keep T(e₁) = (1, 0) fixed and move T(e₂) to (2, 1) within 0.15.',
        hint: 'Column 1 is [1, 0]ᵀ and column 2 is [2, 1]ᵀ, giving [[1, 2], [0, 1]].',
      },
      involution: {
        title: 'Build an Involution (A² = I)',
        prompt: 'Construct a non-identity matrix A such that applying it twice returns to identity (A² ≈ I, A ≠ I).',
        hint: 'Reflections across a line or origin (e.g. [[-1, 0], [0, 1]] or [[0, 1], [1, 0]]) satisfy A² = I.',
      },
    },
  },
  ch3: {
    title: 'Determinants & Rank',
    shortTitle: 'Det',
    subtitle: 'Drag column vectors to vary signed parallelogram area or parallelepiped volume, observing flips and singular collapse.',
    intuition: {
      headline: 'Determinant = Signed scaling factor of unit area or volume',
      summary: 'The dashed box is the original 1×1 square (or 1×1×1 cube). Larger means |det| > 1, red flipped means det < 0, and crushed flat means det = 0.',
      keyPoints: [
        { title: 'det(AB) = det(A)·det(B)', body: 'Scaling area by 2× and then 3× scales the total area by 6×.' },
        { title: 'Negative det = Flip', body: 'In 2D right-handed flips to left-handed (like turning paper over); in 3D it acts like a mirror.' },
        { title: 'det = 0 ⇔ Singular', body: 'Dependent columns crush area/volume to zero, losing information irreversibly.' },
      ],
    },
    presets: {
      'unit-shear': {
        label: 'Area-Preserving Shear',
        description: '[[1, 1.5], [0, 1]]: base and height stay unchanged so det = 1.',
      },
      'area-scale': {
        label: 'Area Scale (det=3)',
        description: '[[2, 0.5], [0, 1.5]]: planar area scales by a factor of 3.',
      },
      'orient-flip': {
        label: 'Orientation Flip (-2)',
        description: '[[1, 2], [1.5, 1]]: det < 0 flips right-handed orientation to left-handed.',
      },
      'singular-collapse': {
        label: 'Singular Collapse (0)',
        description: '[[2, 1], [1, 0.5]]: area collapses to zero into a collinear segment.',
      },
    },
    challenges: {
      'target-det-4': {
        title: 'Scale Area to 4.0',
        prompt: 'In 2D mode, drag columns or edit the matrix so det(A) = 4.0 ± 0.15.',
        hint: 'Try diagonal entries 2 and 2, i.e., c₁ = (2, 0) and c₂ = (0, 2).',
      },
      'flip-orientation': {
        title: 'Flip Orientation (< -1.5)',
        prompt: 'Adjust the columns or entries so det(A) < -1.5, triggering an orientation flip.',
        hint: 'Swap relative order so c₂ lies clockwise from c₁ (e.g. c₁=(1,1), c₂=(2,0)).',
      },
      'rank1-collapse': {
        title: 'Rank-1 Singular Collapse',
        prompt: 'Keep ||c₁|| ≥ 0.4 and drag c₂ until the parallelogram collapses to rank 1 (|det(A)| ≤ 0.12).',
        hint: 'Drag c₂ anywhere collinear with c₁ (including near the origin or a scalar multiple of c₁).',
      },
    },
  },
  ch4: {
    title: 'Linear Systems & Four Subspaces',
    shortTitle: 'Sys',
    subtitle: 'Step through Gauss-Jordan elimination (RREF) linked with 2D/3D solution geometry, rank-nullity, and four subspaces.',
    intuition: {
      headline: 'Solving Ax = b means finding weights x to build b from columns of A',
      summary: 'The row view looks for intersections of lines or planes; the column view combines columns to reach b. Row operations preserve the solution set while revealing the answer.',
      keyPoints: [
        { title: 'Consistency Condition', body: 'b must lie inside the column space C(A), equivalently rank(A) = rank([A|b]).' },
        { title: 'General Solution = Particular + Null', body: 'Solutions to Ax = 0 form N(A), determining whether the solution set is a point, line, or plane.' },
        { title: 'Fundamental Orthogonalities', body: 'Row space ⊥ Null space in ℝⁿ, and Column space ⊥ Left null space in ℝᵐ.' },
      ],
    },
    presets: {
      'unique-3d': {
        label: '3×3 Unique Point',
        description: 'Three independent planes intersecting at one point (1, 2, -1).',
      },
      'infinite-line-3d': {
        label: '3×3 Solution Line',
        description: 'Consistent rank-2 system whose solution set is a line along N(A).',
      },
      'inconsistent-parallel': {
        label: 'Inconsistent System',
        description: 'b ∉ C(A); RREF produces a contradiction 0 = c ≠ 0 with no common intersection.',
      },
      'rank1-nullplane': {
        label: 'Rank-1 Null Plane',
        description: 'When rank = 1, N(A) becomes a 2D plane so rank + nullity = 3.',
      },
    },
    challenges: {
      'make-consistent': {
        title: 'Pull b into C(A)',
        prompt: 'The current system Ax = b is inconsistent. Edit b so it falls inside column space C(A).',
        hint: 'Both columns of A are multiples of [1, 2]ᵀ, so b₂ must equal 2·b₁ (e.g. b = [2, 4]).',
      },
      'nullspace-dim-1': {
        title: 'Create 1D Null Space',
        prompt: 'Edit matrix A so dim N(A) = 1 (one free variable / infinite line of solutions).',
        hint: 'In 2×2, make row 2 a multiple of row 1 (e.g. [[1, -2], [2, -4]]) to drop rank to 1.',
      },
      'unique-2-1': {
        title: 'Pin Unique Solution (2, 1)',
        prompt: 'In 2D mode, tune A and b so Ax = b has the unique solution (2, 1) within 0.12.',
        hint: 'If A = I, simply set b = [2, 1]; or pick any invertible A and set b = A·[2, 1]ᵀ.',
      },
    },
  },
  ch5: {
    title: 'Inner Product, Orthogonality & Least Squares',
    shortTitle: 'Ortho',
    subtitle: 'From orthogonal projection and overdetermined least squares to Gram-Schmidt and QR factorization.',
    intuition: {
      headline: 'When no exact solution exists, project b orthogonally onto C(A)',
      summary: 'Shortest distance follows the perpendicular! Least squares picks the best-fit projection minimizing squared residuals, while Gram-Schmidt straightens skewed bases into orthonormal ones.',
      keyPoints: [
        { title: 'Dot Product = Projection × Length', body: 'u·v = 0 means two vectors are perpendicular with zero shared component.' },
        { title: 'Orthogonal Q Preserves Geometry', body: 'QᵀQ = I (so Q⁻¹ = Qᵀ): pure rotation or reflection preserving lengths and angles.' },
        { title: 'QR Factorization', body: 'Matrix form of Gram-Schmidt: A = QR splits A into orthonormal Q times upper-triangular R.' },
      ],
    },
    presets: {
      'noisy-linear': {
        label: 'Noisy Linear Fit',
        description: '2D scatter points with noise showing orthogonal residuals and normal equations.',
      },
      'perfect-fit': {
        label: 'Perfect Collinear Fit',
        description: 'All data points lie on one line: residual = 0 and R² = 1.',
      },
      'gs-2d': {
        label: '2D Gram-Schmidt',
        description: 'Project and normalize a skewed 2D basis step by step into orthonormal Q.',
      },
      'gs-3d': {
        label: '3D Gram-Schmidt',
        description: 'Watch 3D vectors project onto subspaces and normalize in space.',
      },
    },
    challenges: {
      'ch5-r2': {
        title: 'Challenge 1: High R² Fit',
        prompt: 'In Least Squares mode, drag scatter points until R² ≥ 0.95.',
        hint: 'Pull outlier points closer to the main line to shrink vertical residuals.',
      },
      'ch5-flat': {
        title: 'Challenge 2: Zero Slope',
        prompt: 'Adjust the scatter points so the linear regression slope is nearly horizontal (|m| ≤ 0.05).',
        hint: 'Balance the average height of the left and right points.',
      },
      'ch5-ortho': {
        title: 'Challenge 3: Orthogonal Basis',
        prompt: 'In 2D Gram-Schmidt mode, adjust v₁ and v₂ so they start orthogonal (|cos θ| < 0.05).',
        hint: 'Aim for v₁·v₂ ≈ 0 (for example v₁ = (2, 0), v₂ = (0, 2)).',
      },
    },
  },
  ch6: {
    title: 'Eigenvalues, Eigenvectors & Diagonalization',
    shortTitle: 'Eigen',
    subtitle: '360° eigenvector radar sweep, complex rotation planes, and the A = PΛP⁻¹ three-step animation.',
    intuition: {
      headline: 'Unchanged directions are eigenvectors v; scale factors are eigenvalues λ',
      summary: 'A matrix bends most vectors off course, but eigenvectors stay on their own line and only scale by λ (reversing if λ < 0). No real invariant line signals complex rotation eigenvalues.',
      keyPoints: [
        { title: 'Trace & Det Quick Check', body: 'tr(A) = λ₁ + λ₂ and det(A) = λ₁·λ₂.' },
        { title: 'Complex Eigenvalues = Rotation', body: 'When Δ < 0 there are no real invariant directions; pure rotations are the classic case.' },
        { title: 'Diagonalization A = PΛP⁻¹', body: 'Change into the eigenbasis (P⁻¹), scale along axes (Λ), and transform back (P).' },
      ],
    },
    presets: {
      'sym-real': {
        label: 'Symmetric Real Eigs',
        description: 'Orthogonal eigendirections with λ₁ = 3, λ₂ = 1; cleanly diagonalizable.',
      },
      'rot-60': {
        label: '60° Pure Rotation',
        description: 'Discriminant Δ < 0, no real eigenlines; conjugate eigenvalues cos60° ± i sin60°.',
      },
      'defective-shear': {
        label: 'Defective Shear',
        description: 'Repeated eigenvalue λ = 1 with only one eigenline; not diagonalizable.',
      },
      'saddle-hyperbolic': {
        label: 'Hyperbolic Saddle',
        description: 'Opposite-sign eigenvalues (λ₁ = 2, λ₂ = -1): stretch on one axis, flip on the other.',
      },
    },
    challenges: {
      'ch6-lock': {
        title: 'Challenge 1: Radar Lock',
        prompt: 'Adjust scan angle θ to lock v(θ) onto an eigenvector of A (|sin∠(v, Av)| < 0.04).',
        hint: 'Watch where blue unit vector v and gold Av align or oppose (around 45° / 135° here).',
      },
      'ch6-complex': {
        title: 'Challenge 2: Complex Eigenvalues',
        prompt: 'Edit matrix A so its characteristic discriminant Δ = tr(A)² - 4det(A) < 0.',
        hint: 'Try a rotation-like setup: diagonal near 0 with opposite-sign off-diagonals (e.g. a₁₂=-1, a₂₁=1).',
      },
      'ch6-target-eigs': {
        title: 'Challenge 3: Target Spectrum',
        prompt: 'Tune matrix A to have real eigenvalues λ₁ ≈ 3 and λ₂ ≈ 1 (error < 0.12).',
        hint: 'Aim for tr(A) ≈ 4 and det(A) ≈ 3 (e.g. diag(3, 1) or a symmetric pair).',
      },
    },
  },
  ch7: {
    title: 'Quadratic Forms, Inertia & Definiteness',
    shortTitle: 'Quad',
    subtitle: '3D quadric surface z = xᵀAx, projected z = 0 contours, and principal-axis diagonalization.',
    intuition: {
      headline: 'The signs of the eigenvalues decide bowl, saddle, or inverted dome',
      summary: 'After an orthogonal rotation removes the x₁x₂ cross term, the form splits into perpendicular parabolas: all positive gives a bowl (PD), mixed signs give a saddle (indefinite).',
      keyPoints: [
        { title: "Sylvester's Criterion", body: 'All leading principal minors > 0 ⇔ all eigenvalues > 0 ⇔ unique global minimum at the origin.' },
        { title: "Sylvester's Law of Inertia", body: 'Counts of positive (p), negative (q), and zero (z) terms never change under congruence.' },
        { title: 'Role of Cross Term a₁₂', body: 'Changing the rotation angle twists the principal axes without altering the intrinsic shape type.' },
      ],
    },
    presets: {
      'pos-def': {
        label: 'Positive Definite Bowl',
        description: 'λ₁, λ₂ > 0 and Δ₁, Δ₂ > 0: upward elliptic paraboloid.',
      },
      'indef-saddle': {
        label: 'Indefinite Saddle',
        description: 'λ₁ > 0, λ₂ < 0 (Δ₂ < 0): curves upward along one axis and downward along the other.',
      },
      'pos-semidef': {
        label: 'PSD Parabolic Cylinder',
        description: 'λ₁ > 0, λ₂ = 0: zero-eigenvalue direction stays flat at height zero.',
      },
      'neg-def': {
        label: 'Negative Definite Dome',
        description: 'λ₁, λ₂ < 0 (Δ₁ < 0, Δ₂ > 0): strict global maximum at the origin.',
      },
    },
    challenges: {
      'ch7-saddle': {
        title: 'Challenge 1: Bend into Saddle',
        prompt: 'Increase cross term |a₁₂| (or edit entries) to flip the bowl into an indefinite saddle (Δ₂ < -0.1).',
        hint: 'Since Δ₂ = a₁₁a₂₂ - a₁₂², push |a₁₂| > √(a₁₁a₂₂) (e.g. a₁₂ ≥ 1.1).',
      },
      'ch7-psd': {
        title: 'Challenge 2: Build PSD Cylinder',
        prompt: 'Create a positive semidefinite parabolic cylinder with inertia p = 1, z = 1.',
        hint: 'Make a₁₁a₂₂ = a₁₂² (e.g. 1, 1, 1), or switch to Spectral mode and set λ₁ > 0.2, λ₂ = 0.',
      },
      'ch7-nd': {
        title: 'Challenge 3: Flip to Negative Definite',
        prompt: 'Construct a negative definite quadratic form with inertia (p = 0, q = 2).',
        hint: 'Make both eigenvalues strictly negative (Δ₁ = a₁₁ < 0 and Δ₂ > 0).',
      },
    },
  },
  ch8: {
    title: 'SVD & Engineering Applications',
    shortTitle: 'SVD',
    subtitle: 'Three-step geometry A = UΣVᵀ, low-rank image compression, and 2D point-cloud PCA.',
    intuition: {
      headline: 'Every rectangular matrix is just Rotate → Stretch → Rotate',
      summary: 'Eigendecomposition needs square matrices, while SVD works for any m×n matrix: Vᵀ aligns the input circle, Σ stretches axes by singular values σ₁, σ₂, and U rotates to the output.',
      keyPoints: [
        { title: 'Larger Singular Value = More Info', body: 'σ₁ ≥ σ₂ ≥ … ≥ 0 are sorted by energy, so dropping tiny ones compresses images dramatically.' },
        { title: 'Condition Number κ = σ₁ / σₘᵢₙ', body: 'Measures how severely the circle is squashed; large κ amplifies numerical noise.' },
        { title: 'PCA is SVD in Disguise', body: 'SVD of centered data immediately yields principal directions of maximum variance.' },
      ],
    },
    presets: {
      'svd-stretch-rotate': {
        label: 'Stretch & Rotate (UΣVᵀ)',
        description: 'Follow the unit circle through Vᵀ rotation, Σ axis stretch, and U rotation.',
      },
      'svd-rank1': {
        label: 'Rank-1 Collapse',
        description: 'When σ₂ = 0, the unit circle flattens to a line segment and κ → ∞.',
      },
      'img-letter-a': {
        label: 'Image Compress · Letter A',
        description: 'Reconstruct the 32×32 grayscale image from its top k singular values.',
      },
      'pca-correlated': {
        label: 'Correlated Cloud (PCA)',
        description: 'Extract PC₁, PC₂ axes and project 2D points onto the dominant 1D axis.',
      },
    },
    challenges: {
      'ch8-cond': {
        title: 'Challenge 1: High Condition Number',
        prompt: 'In Geometry mode, adjust 2×2 matrix A so κ(A) = σ₁/σ₂ ≥ 5 while staying invertible (σ₂ > 0.05).',
        hint: 'Stretch one axis strongly while shrinking the other (e.g. diag(3, 0.5)).',
      },
      'ch8-compress': {
        title: 'Challenge 2: Low-Rank Fidelity',
        prompt: 'In Image Compression mode (Letter A), find rank k ≤ 8 keeping ≥ 90% energy.',
        hint: 'Slide k right and watch retained Frobenius energy cross 90%.',
      },
      'ch8-pca': {
        title: 'Challenge 3: Concentrate Variance',
        prompt: 'In PCA mode, drag scatter points until PC₁ explains ≥ 90% of total variance.',
        hint: 'Elongate the cloud along a single line and narrow the perpendicular spread.',
      },
    },
  },
};

export function getChapterCopy(
  ch: ChapterModule,
  locale: LocaleMode
): LocalizedChapterCopy {
  if (locale === 'zh') {
    const presets: Record<string, { label: string; description: string }> = {};
    for (const p of ch.presets) {
      presets[p.id] = { label: p.label, description: p.description };
    }
    const challenges: Record<string, { title: string; prompt: string; hint: string }> = {};
    for (const c of ch.challenges) {
      challenges[c.id] = { title: c.title, prompt: c.prompt, hint: c.hint };
    }
    return {
      title: ch.title,
      shortTitle: ch.shortTitle ?? ch.title,
      subtitle: ch.subtitle,
      intuition: ch.intuition
        ? {
            headline: ch.intuition.headline,
            summary: ch.intuition.summary,
            keyPoints: ch.intuition.keyPoints,
          }
        : null,
      presets,
      challenges,
    };
  }

  const en = CHAPTER_COPY_EN[ch.id];
  if (!en) {
    return getChapterCopy(ch, 'zh');
  }

  const presets: Record<string, { label: string; description: string }> = {};
  for (const p of ch.presets) {
    presets[p.id] = en.presets[p.id] ?? { label: p.label, description: p.description };
  }
  const challenges: Record<string, { title: string; prompt: string; hint: string }> = {};
  for (const c of ch.challenges) {
    challenges[c.id] = en.challenges[c.id] ?? { title: c.title, prompt: c.prompt, hint: c.hint };
  }

  return {
    title: en.title,
    shortTitle: en.shortTitle,
    subtitle: en.subtitle,
    intuition: en.intuition,
    presets,
    challenges,
  };
}

// Comprehensive exact-match dictionary for control & mathHost UI labels
const EXACT_TEXT_EN = new Map<string, string>([
  // Chapter 1
  ['空间维度与显示', 'Dimensions & Display'],
  ['维度模式', 'Dimension Mode'],
  ['2D 平面', '2D Plane'],
  ['3D 空间', '3D Space'],
  ['显示张成空间 Span', 'Show Span'],
  ['显示平行四边形/分量投影', 'Show Parallelogram / Components'],
  ['线性组合系数', 'Linear Combination Scalars'],
  ['系数 c₁', 'Scalar c₁'],
  ['系数 c₂', 'Scalar c₂'],
  ['系数 c₃ (3D)', 'Scalar c₃ (3D)'],
  ['基向量数值', 'Basis Vector Entries'],
  ['线性组合与张成空间', 'Linear Combination & Span'],

  // Chapter 2
  ['变换模式与显示', 'Transform Mode & Display'],
  ['演示视图', 'View Mode'],
  ['单矩阵 A', 'Single A'],
  ['初等分解', 'Elementary'],
  ['变形插值 t (0=原坐标系 → 1=变换后)', 'Morph t (0=Identity → 1=Transformed)'],
  ['对照原始坐标系 (I 虚线)', 'Show Original Grid (Dashed I)'],
  ['高亮单位正方形像', 'Highlight Unit Square Image'],
  ['矩阵输入 (可拖拽箭头)', 'Matrix Input (Draggable Tips)'],
  ['复合矩阵 B (用于 AB vs BA)', 'Second Matrix B (for AB vs BA)'],
  ['动画与逆变换操作', 'Animation & Inverse Actions'],
  ['播放 I → A 变形', 'Play I → A'],
  ['逆变换 A⁻¹ 复原', 'Apply A⁻¹'],
  ['对比 AB vs BA', 'Compare AB vs BA'],
  ['重置为 I', 'Reset to I'],
  ['初等矩阵分解播放器 (A = E₁⋯Eₖ)', 'Elementary Factorization Player (A = E₁⋯Eₖ)'],
  ['起点', 'Start'],
  ['上一步', 'Prev'],
  ['下一步', 'Next'],
  ['分步播放', 'Play Steps'],
  ['矩阵变换与代数性质', 'Matrix Transform & Algebraic Properties'],
  ['AB = BA (可交换)', 'AB = BA (Commutative)'],
  ['AB ≠ BA (矩阵乘法一般不可交换)', 'AB ≠ BA (Non-commutative in general)'],
  ['交换行 R₁ ↔ R₂ (反射)', 'Swap R₁ ↔ R₂ (Reflection)'],
  ['正在演示单位基 I 平滑变换为 A', 'Animating smooth transform from I to A'],
  ['det(A) ≈ 0：空间已降维坍缩，不存在逆矩阵 A⁻¹ 恢复原网格！', 'det(A) ≈ 0: Space collapsed; no inverse A⁻¹ exists to restore the grid!'],
  ['应用逆矩阵 A⁻¹：将扭曲网格还原为单位标准网格 I', 'Applying inverse A⁻¹: restoring warped grid to identity I'],
  ['已通过 A⁻¹ 复原至单位矩阵 I（A⁻¹A = I）', 'Restored to identity I via A⁻¹ (A⁻¹A = I)'],
  ['第1阶段：AB 先应用 B，BA 先应用 A', 'Stage 1: AB applies B first; BA applies A first'],
  ['第2阶段：AB 再应用 A，BA 再应用 B', 'Stage 2: AB then applies A; BA then applies B'],
  ['当前恰好满足 AB = BA（特殊交换对）', 'Special commuting pair: AB = BA'],
  ['拖拽 (AB) 基向量：已反解更新矩阵 A，同步对比 BA 变化', 'Dragging (AB) basis: back-solved A and updated BA'],
  ['矩阵 B 接近奇异，改为直接更新矩阵 A 对应列', 'B is nearly singular; directly updating column of A'],
  ['拖拽 (BA) 基向量：已反解更新矩阵 B，同步对比 AB 变化', 'Dragging (BA) basis: back-solved B and updated AB'],
  ['矩阵 A 接近奇异，改为直接更新矩阵 B 对应列', 'A is nearly singular; directly updating column of B'],

  // Chapter 3
  ['维度与几何标注', 'Dimension & Annotations'],
  ['几何维度', 'Geometry Dimension'],
  ['2D 面积', '2D Area'],
  ['3D 体积', '3D Volume'],
  ['显示定向环/参考网格', 'Show Orientation Arc / Grid'],
  ['矩阵元素 (列向量可拖拽)', 'Matrix Entries (Draggable Columns)'],
  ['矩阵 A', 'Matrix A'],
  ['行列式、有向面积与秩', 'Determinant, Signed Area & Rank'],
  ['行列式、有向体积与秩', 'Determinant, Signed Volume & Rank'],

  // Chapter 4
  ['系统规模与图层', 'System Size & Layers'],
  ['方程组维度', 'System Dimension'],
  ['显示方程直线/平面与解集', 'Show Lines / Planes & Solution Set'],
  ['叠加列空间 C(A) 与零空间 N(A)', 'Overlay Column Space C(A) & Null Space N(A)'],
  ['重置 3D 视角', 'Reset 3D View'],
  ['系数矩阵 A 与右端项 b', 'Coefficient Matrix A & RHS b'],
  ['向量 b', 'Vector b'],
  ['高斯-约旦消元播放器 (RREF)', 'Gauss-Jordan Elimination Player (RREF)'],
  ['重置', 'Reset'],
  ['播放消元', 'Play RREF'],
  ['初始矩阵', 'Initial matrix'],
  ['初始增广矩阵', 'Initial augmented matrix'],
  ['唯一解 (Rank = n，零空间仅含零向量)', 'Unique Solution (Rank = n, Null Space = {0})'],
  ['无解 (b ∉ C(A)，RREF 出现 0 = 非零矛盾行)', 'Inconsistent (b ∉ C(A), RREF has 0 = nonzero row)'],
  ['秩-零度定理与四基本子空间', 'Rank-Nullity & Four Fundamental Subspaces'],

  // Chapter 5
  ['实验子模式', 'Sub-mode'],
  ['最小二乘拟合', 'Least Squares'],
  ['Gram-Schmidt 正交化', 'Gram-Schmidt'],
  ['最小二乘参数与散点', 'Least Squares & Points'],
  ['回归模型', 'Regression Model'],
  ['一次线性', 'Linear'],
  ['二次抛物线', 'Quadratic'],
  ['显示正交残差垂线', 'Show Orthogonal Residuals'],
  ['+ 添加散点', '+ Add Point'],
  ['- 删除末点', '- Remove Last'],
  ['重置散点', 'Reset Points'],
  ['Gram-Schmidt 正交化控制', 'Gram-Schmidt Controls'],
  ['空间维度', 'Space Dimension'],
  ['正交化进度步数', 'Orthogonalization Step'],
  ['归一化为单位正交基 qₖ', 'Normalize to Orthonormal qₖ'],
  ['播放正交化动画', 'Play GS Animation'],
  ['正规方程 (Normal Equations)', 'Normal Equations'],
  ['拟合结果与正交残差', 'Fit Result & Orthogonal Residual'],
  ['QR 分解与正交性验证', 'QR Factorization & Orthogonality Check'],

  // Chapter 6
  ['观测视角', 'View Mode'],
  ['360° 特征雷达', '360° Eigen Radar'],
  ['PΛP⁻¹ 对角化动画', 'PΛP⁻¹ Diagonalization'],
  ['2×2 矩阵与纯旋转开关', '2×2 Matrix & Rotation Toggle'],
  ['变换矩阵 A', 'Matrix A'],
  ['纯旋转矩阵模式 R(φ)（复特征值演示）', 'Pure Rotation R(φ) (Complex Eigenvalues)'],
  ['旋转角 φ', 'Rotation Angle φ'],
  ['360° 雷达扫描控制', '360° Radar Sweep'],
  ['扫描角 θ', 'Sweep Angle θ'],
  ['自动 360° 连续扫描', 'Auto 360° Sweep'],
  ['相似对角化 PΛP⁻¹ 三步回放', 'Diagonalization PΛP⁻¹ Playback'],
  ['变换进度 (0→3)', 'Progress (0→3)'],
  ['0: 原空间', '0: Identity'],
  ['播放三步曲', 'Play 3 Steps'],
  ['特征多项式与不变量', 'Characteristic Polynomial & Invariants'],
  ['复特征值与旋转效应 (Δ < 0)', 'Complex Eigenvalues & Rotation (Δ < 0)'],
  ['亏损矩阵 (重特征值不可对角化)', 'Defective Matrix (Non-diagonalizable)'],
  ['特征对与相似对角化 A = PΛP⁻¹', 'Eigenpairs & Diagonalization A = PΛP⁻¹'],

  // Chapter 7
  ['参数调节模式', 'Edit Mode'],
  ['矩阵元素 (a₁₁, a₁₂, a₂₂)', 'Entries (a₁₁, a₁₂, a₂₂)'],
  ['特征值 + 旋转 (λ₁, λ₂, θ)', 'Eigenvalues + Angle (λ₁, λ₂, θ)'],
  ['对称矩阵元素', 'Symmetric Matrix Entries'],
  ['a₁₁ (x₁² 系数)', 'a₁₁ (x₁² coeff)'],
  ['a₁₂ (交叉耦合项)', 'a₁₂ (cross term)'],
  ['a₂₂ (x₂² 系数)', 'a₂₂ (x₂² coeff)'],
  ['谱分解参数 (主轴形态)', 'Spectral Parameters'],
  ['特征值 λ₁', 'Eigenvalue λ₁'],
  ['特征值 λ₂', 'Eigenvalue λ₂'],
  ['主轴旋转角 θ', 'Principal Angle θ'],
  ['等高线与视角', 'Contours & Camera'],
  ['在 z = 0 平面投影 2D 等高线', 'Project 2D Contours on z = 0'],
  ['显示右上角 2D 等高线俯视窗', 'Show 2D Contour Inset'],
  ['定性判定：', 'Classification: '],
  ['正定 (Positive Definite)', 'Positive Definite (PD)'],
  ['半正定 (Positive Semidefinite)', 'Positive Semidefinite (PSD)'],
  ['负定 (Negative Definite)', 'Negative Definite (ND)'],
  ['半负定 (Negative Semidefinite)', 'Negative Semidefinite (NSD)'],
  ['不定 (Indefinite)', 'Indefinite'],
  ['主轴标准形与惯性指数 (Sylvester 惯性定理)', "Canonical Form & Inertia (Sylvester's Law)"],
  ['顺序主子式 (Sylvester 准则)', "Leading Principal Minors (Sylvester's Criterion)"],

  // Chapter 8
  ['SVD 实验室子模块', 'SVD Lab Sub-mode'],
  ['几何三步曲', 'Geometry'],
  ['低秩图像压缩', 'Compression'],
  ['二维点云 PCA', '2D PCA'],
  ['2×2 SVD 几何变换控制', '2×2 SVD Geometry Controls'],
  ['三步曲进度 (0→Vᵀ→Σ→U)', 'Step Progress (0→Vᵀ→Σ→U)'],
  ['0: 原圆', '0: Circle'],
  ['播放三步动画', 'Play 3 Steps'],
  ['低秩图像压缩 (64×64)', 'Low-Rank Image Compression (64×64)'],
  ['内置测试图像', 'Test Image'],
  ['字母 A', 'Letter A'],
  ['几何靶环', 'Target Rings'],
  ['波纹干涉', 'Wave Pattern'],
  ['保留奇异值秩 k', 'Retained Rank k'],
  ['二维点云 PCA 控制', '2D Point Cloud PCA'],
  ['显示向 PC₁ 的正交投影降维线', 'Show Projections onto PC₁'],
  ['强相关云', 'Correlated'],
  ['各向同性云', 'Isotropic'],
  ['奇异值分解 A = U Σ Vᵀ', 'SVD: A = U Σ Vᵀ'],
  ['奇异值与条件数', 'Singular Values & Condition Number'],
  ['截断 SVD 低秩近似 (32×32)', 'Truncated SVD Low-Rank Approx (32×32)'],
  ['压缩效率与 Frobenius 能量保留', 'Compression & Frobenius Energy Retained'],
  ['样本均值与协方差矩阵特征分解', 'Sample Mean & Covariance Eigendecomposition'],
  ['主成分方差与解释率', 'Principal Variance & Explained Ratio'],
]);

const CJK_RE = /[\u4e00-\u9fff]/;

const PHRASE_RULES_EN: ReadonlyArray<[RegExp, string]> = [
  // Ch1 dynamic badges
  [/维度坍缩警告：向量组线性相关（Span 维数 = /g, 'Dimension Collapse: Linearly Dependent (dim(Span) = '],
  [/线性无关：张成维数 dim\(Span\) = /g, 'Linearly Independent: dim(Span) = '],
  [/（满维 (ℝ²|ℝ³)）/g, ' (Full $1)'],

  // Ch2 dynamic messages & elementary factor descriptions
  [/初等分解步骤 /g, 'Elementary Step '],
  [/交换行 R₁ ↔ R₂ \(反射\)/g, 'Swap R₁ ↔ R₂ (Reflection)'],
  [/缩放行 /g, 'Scale Row '],
  [/剪切 /g, 'Shear '],
  [/复合顺序不同导致最终像不同：/g, 'Different composition order yields different output: '],

  // Ch3 dynamic badges
  [/奇异矩阵：体积\/面积坍缩为 0，rank\(A\) = /g, 'Singular Matrix: Area/Volume collapsed to 0, rank(A) = '],
  [/定向翻转：det\(A\) < 0，坐标系手性反转，rank\(A\) = /g, 'Orientation Flipped: det(A) < 0, handedness reversed, rank(A) = '],
  [/保持正定向：det\(A\) > 0，满秩 rank\(A\) = /g, 'Orientation Preserved: det(A) > 0, full rank(A) = '],

  // Ch4 RREF steps & dynamic labels
  [/RREF 消元步骤 \(/g, 'RREF Step ('],
  [/交换第 (\d+) 行与第 (\d+) 行/g, 'Swap row $1 and row $2'],
  [/第 (\d+) 行除以主元 /g, 'Divide row $1 by pivot '],
  [/用第 (\d+) 行消去第 (\d+) 行第 (\d+) 列/g, 'Eliminate row $2, col $3 using row $1'],
  [/主元位置：第 (\d+) 行第 (\d+) 列/g, 'Pivot at row $1, col $2'],
  [/初始增广矩阵/g, 'Initial augmented matrix'],
  [/初始矩阵/g, 'Initial matrix'],
  [/无穷多解 \(自由变量数 = /g, 'Infinite Solutions (Free vars = '],
  [/（(Pivot|Swap|Divide|Eliminate|Initial)([^）]*)）/g, ' ($1$2)'],

  // Ch5 dynamic labels
  [/输入向量 /g, 'Input Vector '],
  [/当前正交化步骤 \(第 /g, 'Current GS Step ('],
  [/ 步\)/g, ')'],

  // ARIA matrix/vector labels fallback
  [/矩阵 A/g, 'Matrix A'],
  [/向量 b/g, 'Vector b'],
  [/变换矩阵 A/g, 'Matrix A'],

  // Common trailing punctuation/wrappers
  [/：/g, ': '],
  [/）/g, ')'],
  [/（/g, ' ('],
];

function translateTextToEn(raw: string): string {
  if (!CJK_RE.test(raw)) return raw;
  const trimmed = raw.trim();
  const exact = EXACT_TEXT_EN.get(trimmed);
  if (exact !== undefined) {
    const startIdx = raw.indexOf(trimmed);
    const leading = raw.slice(0, startIdx);
    const trailing = raw.slice(startIdx + trimmed.length);
    return `${leading}${exact}${trailing}`;
  }

  let out = raw;
  for (const [pattern, replacement] of PHRASE_RULES_EN) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA']);

function hasClass(el: Element, className: string): boolean {
  if (el.classList && typeof el.classList.contains === 'function') {
    return el.classList.contains(className);
  }
  const attr =
    typeof el.getAttribute === 'function' ? el.getAttribute('class') : null;
  if (typeof attr === 'string') {
    return attr.split(/\s+/).includes(className);
  }
  return false;
}

function shouldSkipElement(el: Element): boolean {
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (SKIP_TAGS.has(tag)) return true;
  if (hasClass(el, 'katex')) return true;
  return false;
}

function isInsideSkipped(node: Node, boundary: Node): boolean {
  let cur: Node | null = node.parentNode;
  while (cur && cur !== boundary) {
    if (cur.nodeType === 1 && shouldSkipElement(cur as Element)) {
      return true;
    }
    cur = cur.parentNode;
  }
  return false;
}

function collectTextNodes(root: HTMLElement): Text[] {
  const out: Text[] = [];
  if (
    typeof document !== 'undefined' &&
    typeof document.createTreeWalker === 'function' &&
    typeof NodeFilter !== 'undefined'
  ) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let current = walker.nextNode();
    while (current) {
      if (!isInsideSkipped(current, root)) {
        out.push(current as Text);
      }
      current = walker.nextNode();
    }
    return out;
  }

  const walk = (node: Node): void => {
    const children = node.childNodes;
    if (!children) return;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!child) continue;
      if (child.nodeType === 3) {
        out.push(child as Text);
      } else if (child.nodeType === 1) {
        if (!shouldSkipElement(child as Element)) {
          walk(child);
        }
      }
    }
  };
  walk(root);
  return out;
}

function collectElements(root: HTMLElement): Element[] {
  const out: Element[] = [];
  const walk = (node: Node): void => {
    if (node.nodeType === 1) {
      const el = node as Element;
      if (shouldSkipElement(el)) return;
      out.push(el);
    }
    const children = node.childNodes;
    if (!children) return;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (child && child.nodeType === 1) {
        walk(child);
      }
    }
  };
  walk(root);
  return out;
}

export function createDomTranslator(): {
  apply(root: HTMLElement, locale: LocaleMode): void;
  applyToAria(root: HTMLElement, locale: LocaleMode): void;
} {
  const origText = new WeakMap<Text, string>();
  const lastText = new WeakMap<Text, string>();

  const origAriaLabel = new WeakMap<Element, string>();
  const lastAriaLabel = new WeakMap<Element, string>();

  const origTitle = new WeakMap<Element, string>();
  const lastTitle = new WeakMap<Element, string>();

  const applyAttr = (
    el: Element,
    attr: 'aria-label' | 'title',
    locale: LocaleMode,
    origMap: WeakMap<Element, string>,
    lastMap: WeakMap<Element, string>
  ): void => {
    if (typeof el.getAttribute !== 'function' || typeof el.setAttribute !== 'function') {
      return;
    }
    const current = el.getAttribute(attr);
    if (current === null) return;

    if (locale === 'en') {
      if (!origMap.has(el) || (lastMap.has(el) && current !== lastMap.get(el))) {
        origMap.set(el, current);
      }
      const source = origMap.get(el) ?? current;
      const translated = translateTextToEn(source);
      if (translated !== current) {
        el.setAttribute(attr, translated);
      }
      lastMap.set(el, translated);
    } else if (origMap.has(el)) {
      const original = origMap.get(el)!;
      if (!lastMap.has(el) || current === lastMap.get(el)) {
        if (current !== original) {
          el.setAttribute(attr, original);
        }
      }
      lastMap.delete(el);
    }
  };

  return {
    apply(root: HTMLElement, locale: LocaleMode): void {
      const textNodes = collectTextNodes(root);
      for (const node of textNodes) {
        const current = node.nodeValue ?? '';
        if (locale === 'en') {
          if (
            !origText.has(node) ||
            (lastText.has(node) && current !== lastText.get(node))
          ) {
            origText.set(node, current);
          }
          const source = origText.get(node) ?? current;
          const translated = translateTextToEn(source);
          if (translated !== current) {
            node.nodeValue = translated;
          }
          lastText.set(node, translated);
        } else if (origText.has(node)) {
          const original = origText.get(node)!;
          if (!lastText.has(node) || current === lastText.get(node)) {
            if (current !== original) {
              node.nodeValue = original;
            }
          }
          lastText.delete(node);
        }
      }
    },

    applyToAria(root: HTMLElement, locale: LocaleMode): void {
      const elements = collectElements(root);
      for (const el of elements) {
        applyAttr(el, 'aria-label', locale, origAriaLabel, lastAriaLabel);
        applyAttr(el, 'title', locale, origTitle, lastTitle);
      }
    },
  };
}
