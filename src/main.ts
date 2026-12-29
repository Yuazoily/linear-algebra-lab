import './styles/main.css';
import { PART1_CHAPTERS } from './chapters/part1';
import { PART2_CHAPTERS } from './chapters/part2';
import { mountApp } from './ui/app';

const root = document.getElementById('app');
if (root) {
  mountApp(root, [...PART1_CHAPTERS, ...PART2_CHAPTERS]);
}

if (
  'serviceWorker' in navigator &&
  (window.location.protocol === 'https:' || window.location.protocol === 'http:')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  });
}
