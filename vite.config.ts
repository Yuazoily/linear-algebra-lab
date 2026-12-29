import { defineConfig, type Plugin } from 'vite';

const CORE_PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
];

const PRECACHE_EXT_RE = /\.(?:js|css|woff2|svg|png|webp|avif|json|webmanifest)$/i;
const MANIFEST_MARKER_RE = /\/\*\s*__PRECACHE_MANIFEST__\s*\*\/\s*\[[^\]]*\]/;

interface FsPromisesLike {
  readFile(path: string, encoding: string): Promise<string>;
  writeFile(path: string, data: string, encoding: string): Promise<void>;
}

function hashStrings(items: string[]): string {
  let hash = 0x811c9dc5;
  const input = items.join('\n');
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function joinPath(dir: string, file: string): string {
  return `${dir.replace(/[\\/]+$/, '')}/${file}`;
}

function pwaPrecachePlugin(): Plugin {
  let publicDir = 'public';
  let outDir = 'dist';
  let precacheUrls: string[] = [...CORE_PRECACHE_URLS];

  return {
    name: 'pwa-precache-manifest',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
      outDir = config.build.outDir;
    },
    generateBundle(_options, bundle) {
      const entries = new Set<string>(CORE_PRECACHE_URLS);
      for (const fileName of Object.keys(bundle)) {
        const normalized = fileName.replace(/\\/g, '/');
        if (normalized === 'sw.js' || normalized.endsWith('/sw.js')) continue;
        if (PRECACHE_EXT_RE.test(normalized)) {
          entries.add(`./${normalized}`);
        }
      }
      precacheUrls = Array.from(entries).sort();
    },
    async closeBundle() {
      const fsModuleName = 'node:fs/promises';
      const fs = (await import(/* @vite-ignore */ fsModuleName)) as FsPromisesLike;
      const source = await fs.readFile(joinPath(publicDir, 'sw.js'), 'utf-8');
      if (!MANIFEST_MARKER_RE.test(source)) {
        throw new Error('pwa-precache-manifest: __PRECACHE_MANIFEST__ placeholder not found in sw.js');
      }
      const version = hashStrings(precacheUrls);
      const patched = source
        .replace("'la-lab-v1'", `'la-lab-${version}'`)
        .replace(MANIFEST_MARKER_RE, JSON.stringify(precacheUrls, null, 2));
      await fs.writeFile(joinPath(outDir, 'sw.js'), patched, 'utf-8');
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [pwaPrecachePlugin()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
});
