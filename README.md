# Linear Algebra Visual Lab · 线性代数几何直觉交互实验室

> **An interactive, zero-CDN, pure-TypeScript 2D/3D linear algebra laboratory inspired by 3Blue1Brown's *Essence of Linear Algebra*.**  
> **受 3Blue1Brown《线性代数的本质》启发构建的纯客户端 2D/3D 交互式线性代数几何直觉实验室（零后端、零外部 CDN 依赖）。**

**Live Demo · 在线体验**：https://linear-algebra-lab-e5b.pages.dev/

---

## Highlights · 项目亮点

- **Zero-Backend & Zero-CDN Pure Static SPA / 纯静态零外部依赖**：Self-contained linear algebra kernel (`src/core/linalg.ts`), custom HiDPI 2D & 3D HTML5 Canvas engines (`src/engine/*`), and locally bundled `katex` CSS/WOFF2 fonts (`base: "./"`). Works completely offline and on any static subpath.
- **Live Geometric Intuition + KaTeX Proof / 几何动画与实时公式推导联动**：Drag vectors, edit matrices, or scrub parameters to watch grids warp, parallelepipeds flip orientation, Gram-Schmidt bend bases, 360° eigenvector radar lock on invariant directions, and quadratic forms morph continuously—while KaTeX equations update in real time.
- **8 Structured Chapters × 24 Micro-Challenges / 八大核心章节与微挑战关卡**：Each chapter provides classical presets (`>= 3`) and interactive "Hands-On Parameter Tuning" micro-challenges with live progress tracking and geometric hints.
- **Dual Visual Themes & HD PNG Export / 双主题切换与高清导出**：Switch seamlessly between **Dark (3Blue1Brown-inspired)** and **Light (Classroom Whiteboard)** themes, and export opaque high-DPI PNG snapshots from any chapter.

---

## 8-Chapter Curriculum & Mathematical Coverage · 八大章节与数学覆盖

| # | Chapter (中文 / English) | Interactive Visualizations · 交互可视化 | Core Algorithms & KaTeX Proofs · 核心算法与推导 |
| :-: | :--- | :--- | :--- |
| **1** | **向量与线性组合**<br>Vectors & Linear Combinations | 2D / 3D draggable vectors $v_1, v_2(, v_3)$, scalar sliders $c_i$, dynamic $\operatorname{Span}$ shading, collinear/coplanar collapse warning | Vector arithmetic, dot/cross product, linear dependence detection, maximal independent subset |
| **2** | **矩阵与线性变换**<br>Matrices & Linear Transformations | Draggable transformed basis $T(e_1), T(e_2)$, continuous grid & unit-square warp, animated $AB$ vs $BA$ non-commutativity, $A^{-1}$ restoration | Matrix multiplication, inverse $A^{-1}$, elementary row-operation factorization ($E_1 E_2 \cdots E_k$) |
| **3** | **行列式与秩**<br>Determinants & Rank | 2D oriented parallelogram area & 3D parallelepiped volume, positive/negative orientation color shift, $\det(A)=0$ collapse | Exact 1×1–3×3 & partial-pivoted $n \times n$ determinant, rank, singularity detection |
| **4** | **线性方程组与四基本子空间**<br>Linear Systems & Four Subspaces | Step-by-step RREF player (Prev/Next/Play), 2D/3D solution set geometry, $C(A)$ & $N(A)$ toggle | Gauss-Jordan RREF with operation history, Rank-Nullity Theorem, bases for $C(A), N(A), C(A^T), N(A^T)$ |
| **5** | **内积、正交与最小二乘**<br>Inner Products & Least Squares | Dual mode: draggable 2D scatter regression with orthogonal residual drops + animated 2D/3D Gram-Schmidt | Normal equations $(A^T A)\hat{x}=A^T b$, SVD pseudoinverse fallback, $R^2$, modified Gram-Schmidt $A=QR$ |
| **6** | **特征值、特征向量与相似对角化**<br>Eigenvalues & Diagonalization | 360° Eigenvector Radar sweep (locks & glows when $Av \parallel v$), complex rotation mode, 3-step $P\Lambda P^{-1}$ animation | Closed-form 2×2 eigenvalues/vectors (real, repeated/defective, complex conjugate), diagonalization check |
| **7** | **二次型、惯性定理与正定性**<br>Quadratic Forms & Definiteness | Interactive 3D surface $z = x^T A x$ + 2D contour projection; morph across elliptic bowl, hyperbolic saddle, cylinder & dome | Symmetrization, Jacobi symmetric eigendecomposition, leading principal minors ($\Delta_1, \Delta_2$), inertia $(p, q, z)$ |
| **8** | **奇异值分解 SVD 与工程应用**<br>SVD & Engineering Applications | 3 sub-tabs: 3-step $U\Sigma V^T$ circle-to-ellipse animation, 64×64 low-rank image compression ($k \in [1,64]$), 2D point cloud PCA | Full $U\Sigma V^T$ via symmetric eigendecomposition + orthogonal basis completion, Frobenius energy & compression ratio, 2D PCA |

---

## Local Development & Verification · 本地开发与测试

Requires **Node.js 20+** (verified on Node `24.16.0` / npm `11.13.0`).

```bash
# 1. Install dependencies / 安装依赖
npm install

# 2. Start local dev server / 启动本地开发服务器
npm run dev

# 3. Run unit & chapter lifecycle tests / 运行数学核心与章节单元测试
npm test

# 4. Type-check & build production bundle / 类型检查并构建生产包
npm run build

# 5. Preview production build locally / 本地预览生产构建产物
npm run preview
```

---

## Static Deployment · 纯静态部署指南

Because `vite.config.ts` sets `base: "./"` and all assets (including KaTeX fonts) are bundled into `dist/`, the built output works out-of-the-box on any static host or subpath.

### Option 1: GitHub Pages (Included Workflow · 已内置工作流)

1. Push the repository to GitHub with default branch `main`.
2. In your GitHub repository settings, go to **Settings → Pages → Build and deployment → Source** and select **GitHub Actions**.
3. The included workflow `.github/workflows/deploy.yml` automatically runs `npm ci`, `npm run build`, and deploys `dist/` using `actions/deploy-pages@v4` on every push to `main` (or manual `workflow_dispatch`).

### Option 2: Cloudflare Pages

1. Connect your repository in **Cloudflare Dashboard → Workers & Pages → Create → Pages**.
2. Configure the build settings:
   - **Build command**: `npm run build`
   - **Build output directory**: `dist`
   - **Node version** (environment variable `NODE_VERSION`): `24`
3. Deploy—zero extra server configuration or redirects needed.

---

## Project Structure · 目录结构

```text
src/
├── core/           # Frozen math types & pure linear algebra engine (linalg.ts)
├── engine/         # Theme palette, rAF Animator, Canvas2DScene, Camera3DScene
├── ui/             # KaTeX wrapper, reusable UI controls, main app shell
├── chapters/       # Chapters 1–8 interactive modules (part1.ts & part2.ts)
├── styles/         # Responsive dark/light theme stylesheet
└── main.ts         # Application entry point
tests/
├── linalg.test.ts  # Algebraic identity & edge-case tests
├── chapters.test.ts# Chapter metadata, preset & challenge lifecycle tests
└── e2e/            # Headless local Chrome end-to-end verification
```
