import type { ChapterModule } from '../core/types';
import { ch5Orthogonality } from './ch5_orthogonality';
import { ch6Eigen } from './ch6_eigen';
import { ch7Quadratic } from './ch7_quadratic';
import { ch8Svd } from './ch8_svd';

export const PART2_CHAPTERS: ChapterModule[] = [
  ch5Orthogonality,
  ch6Eigen,
  ch7Quadratic,
  ch8Svd,
];
