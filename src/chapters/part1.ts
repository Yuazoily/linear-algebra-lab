import type { ChapterModule } from '../core/types';
import { ch1Vectors } from './ch1_vectors';
import { ch2Matrices } from './ch2_matrices';
import { ch3Determinant } from './ch3_determinant';
import { ch4Systems } from './ch4_systems';

export const PART1_CHAPTERS: ChapterModule[] = [
  ch1Vectors,
  ch2Matrices,
  ch3Determinant,
  ch4Systems,
];
