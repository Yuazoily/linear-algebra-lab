import katex from 'katex';
import 'katex/dist/katex.min.css';
import type { ComplexNum, Mat, VecN } from '../core/types';

export function fmtNum(x: number, digits = 2): string {
  if (!Number.isFinite(x)) {
    if (Number.isNaN(x)) return '\\text{NaN}';
    return x > 0 ? '\\infty' : '-\\infty';
  }
  const threshold = Math.pow(10, -Math.max(digits + 2, 6));
  const cleaned = Math.abs(x) < threshold ? 0 : x;
  const fixed = cleaned.toFixed(digits);
  const trimmed = fixed.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '');
  return trimmed === '-0' ? '0' : trimmed;
}

export function matToLatex(A: Mat, digits = 2): string {
  if (A.length === 0) return '\\begin{bmatrix}\\end{bmatrix}';
  const rows = A.map((row) => row.map((v) => fmtNum(v, digits)).join(' & '));
  return `\\begin{bmatrix} ${rows.join(' \\\\ ')} \\end{bmatrix}`;
}

export function augMatToLatex(A: Mat, b: VecN, digits = 2): string {
  if (A.length === 0) return '\\left[\\begin{array}{c|c}\\end{array}\\right]';
  const cols = A[0]?.length ?? 0;
  const colSpec = `${'c'.repeat(Math.max(1, cols))}|c`;
  const rows = A.map((row, i) => {
    const lhs = row.map((v) => fmtNum(v, digits)).join(' & ');
    const rhs = fmtNum(b[i] ?? 0, digits);
    return cols > 0 ? `${lhs} & ${rhs}` : rhs;
  });
  return `\\left[\\begin{array}{${colSpec}} ${rows.join(' \\\\ ')} \\end{array}\\right]`;
}

export function vecToLatex(v: VecN, digits = 2): string {
  if (v.length === 0) return '\\begin{bmatrix}\\end{bmatrix}';
  return `\\begin{bmatrix} ${v.map((x) => fmtNum(x, digits)).join(' \\\\ ')} \\end{bmatrix}`;
}

export function complexToLatex(c: ComplexNum, digits = 2): string {
  const reZero = Math.abs(c.re) < 1e-8;
  const imZero = Math.abs(c.im) < 1e-8;
  if (imZero) return fmtNum(c.re, digits);
  const absIm = Math.abs(c.im);
  const imStr = Math.abs(absIm - 1) < 1e-8 ? 'i' : `${fmtNum(absIm, digits)}i`;
  if (reZero) {
    return c.im < 0 ? `-${imStr}` : imStr;
  }
  const sign = c.im < 0 ? ' - ' : ' + ';
  return `${fmtNum(c.re, digits)}${sign}${imStr}`;
}

export function mathToHtml(latex: string, displayMode = false): string {
  return katex.renderToString(latex, {
    displayMode,
    throwOnError: false,
    strict: false,
  });
}

export function renderMath(el: HTMLElement, latex: string, displayMode = false): void {
  katex.render(latex, el, {
    displayMode,
    throwOnError: false,
    strict: false,
  });
}
