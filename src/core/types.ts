export type Vec2 = [number, number];
export type Vec3 = [number, number, number];
export type VecN = number[];
export type Mat = number[][]; // row-major m x n: A[row][col]

export type ThemeMode = 'dark' | 'light';
export type LocaleMode = 'zh' | 'en';
export type ChapterShareState = Record<string, unknown>;

export type RowOpKind = 'init' | 'swap' | 'scale' | 'eliminate';

export interface RrefStep {
  kind: RowOpKind;
  description: string;
  latex: string;
  matrix: Mat;
  pivotRow?: number;
  pivotCol?: number;
  targetRow?: number;
  sourceRow?: number;
  factor?: number;
}

export interface RrefResult {
  rref: Mat;
  rrefA: Mat;
  rrefB: VecN | null;
  steps: RrefStep[];
  pivots: Array<{ row: number; col: number }>;
  pivotCols: number[];
  freeCols: number[];
  rank: number;
  detFactor: number;
  consistent: boolean;
}

export interface LinearSystemSolution {
  consistent: boolean;
  solutionType: 'unique' | 'infinite' | 'inconsistent';
  particular: VecN | null;
  nullSpaceBasis: VecN[];
  rref: RrefResult;
}

export interface FourSubspacesResult {
  rank: number;
  colSpace: VecN[];
  nullSpace: VecN[];
  rowSpace: VecN[];
  leftNullSpace: VecN[];
}

export interface GramSchmidtStep {
  index: number;
  inputVector: VecN;
  projections: VecN[];
  orthogonal: VecN;
  orthonormal: VecN;
  dependent: boolean;
  latex: string;
}

export interface GramSchmidtResult {
  orthonormal: VecN[];
  qMatrix: Mat;
  rMatrix: Mat;
  steps: GramSchmidtStep[];
}

export interface LeastSquaresResult {
  xHat: VecN;
  projection: VecN;
  residual: VecN;
  residualNorm: number;
  rSquared: number;
  normalMatrix: Mat;
  isFullColRank: boolean;
}

export interface ComplexNum {
  re: number;
  im: number;
}

export interface Eigen2x2Result {
  trace: number;
  det: number;
  discriminant: number;
  isComplex: boolean;
  eigenvalues: [ComplexNum, ComplexNum];
  realPairs: Array<{ eigenvalue: number; eigenvector: Vec2 }>;
  defective: boolean;
}

export interface SymmetricEigenResult {
  eigenvalues: number[]; // sorted descending
  eigenvectors: VecN[];  // unit orthonormal eigenvectors
  Q: Mat;                // columns = eigenvectors
  D: Mat;                // diag(eigenvalues)
  iterations: number;
}

export type QuadraticDefiniteness =
  | 'positive-definite'
  | 'positive-semidefinite'
  | 'negative-definite'
  | 'negative-semidefinite'
  | 'indefinite';

export interface InertiaIndices {
  positive: number;
  negative: number;
  zero: number;
  eigenvalues: number[];
}

export interface SvdResult {
  U: Mat;
  S: number[];
  Sigma: Mat;
  V: Mat;
  Vt: Mat;
  rank: number;
  conditionNumber: number;
}

export interface LowRankApproxResult {
  approx: Mat;
  relativeFrobError: number;
  energyRetained: number;
  compressionRatio: number;
}

export interface Pca2DResult {
  mean: Vec2;
  centered: Vec2[];
  eigenvalues: [number, number];
  components: [Vec2, Vec2];
  projected1D: number[];
  reconstructed1D: Vec2[];
  explainedVarianceRatio: [number, number];
}

// --- Chapter & UI Integration Contracts ---

export interface ChallengeValidation {
  passed: boolean;
  feedback: string;
  progress?: number; // 0..1
}

export interface ChapterPreset {
  id: string;
  label: string;
  description: string;
}

export interface MicroChallenge {
  id: string;
  title: string;
  prompt: string;
  hint: string;
}

export interface ChapterUIHelpers {
  createSection(parent: HTMLElement, title: string): HTMLElement;
  createSlider(
    parent: HTMLElement,
    opts: {
      label: string;
      min: number;
      max: number;
      step: number;
      value: number;
      unit?: string;
      format?: (v: number) => string;
      onChange: (v: number) => void;
    }
  ): { setValue(v: number): void; root: HTMLElement };
  createToggle(
    parent: HTMLElement,
    opts: {
      label: string;
      checked: boolean;
      onChange: (checked: boolean) => void;
    }
  ): { setChecked(c: boolean): void; root: HTMLElement };
  createButtonGroup(
    parent: HTMLElement,
    buttons: Array<{
      id: string;
      label: string;
      variant?: 'primary' | 'secondary' | 'ghost';
      onClick: () => void;
    }>
  ): { setActive(id: string): void; root: HTMLElement };
  createSegmentedControl(
    parent: HTMLElement,
    opts: {
      label?: string;
      options: Array<{ value: string; label: string }>;
      value: string;
      onChange: (value: string) => void;
    }
  ): { setValue(v: string): void; root: HTMLElement };
  createMatrixInput(
    parent: HTMLElement,
    opts: {
      label: string;
      matrix: Mat;
      min?: number;
      max?: number;
      step?: number;
      onChange: (matrix: Mat) => void;
    }
  ): { setMatrix(m: Mat): void; root: HTMLElement }; // re-renders grid if matrix dimensions change (e.g. 2x2 <-> 3x3)
  createVectorInput(
    parent: HTMLElement,
    opts: {
      label: string;
      vector: VecN;
      min?: number;
      max?: number;
      step?: number;
      onChange: (v: VecN) => void;
    }
  ): { setVector(v: VecN): void; root: HTMLElement };
}

export interface ChapterMountContext {
  canvasHost: HTMLElement;      // container where chapter mounts its <canvas>
  controlsHost: HTMLElement;    // left/bottom interactive parameter & playback controls
  mathHost: HTMLElement;        // KaTeX live derivation & formula output
  theme: ThemeMode;
  locale?: LocaleMode;
  ui: ChapterUIHelpers;
  onChallengeUpdate(status: {
    activeChallengeId: string | null;
    validation: ChallengeValidation | null;
  }): void;
}

export interface ChapterInstance {
  applyPreset(presetId: string): void;
  startChallenge(challengeId: string | null): void; // resets to deterministic non-passing initial state and immediately calls ctx.onChallengeUpdate(...)
  getChallengeValidation(): ChallengeValidation | null;
  getShareState?(): ChapterShareState;
  applyShareState?(state: ChapterShareState): void;
  setTheme(theme: ThemeMode): void;
  setLocale?(locale: LocaleMode): void;
  exportPNG(filename?: string): void; // sole PNG export contract; top bar invokes activeChapter.exportPNG(...)
  playDemo?(): void;
  resize(): void;
  destroy(): void;
}

export interface ChapterIntuition {
  headline: string;
  formula?: string;
  summary: string;
  keyPoints: Array<{ title: string; body: string }>;
}

export interface ChapterModule {
  id: string;        // 'ch1' .. 'ch8'
  number: number;    // 1 .. 8
  title: string;     // Chinese title
  shortTitle?: string; // 2-3 char compact label for single-row desktop nav
  titleEn: string;   // English title
  subtitle: string;
  tags: string[];
  intuition?: ChapterIntuition;
  presets: ChapterPreset[];
  challenges: MicroChallenge[];
  mount(ctx: ChapterMountContext): ChapterInstance;
}
