import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, '..', '..');
const distDir = path.join(projectRoot, 'dist');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const CHAPTER_IDS = ['ch1', 'ch2', 'ch3', 'ch4', 'ch5', 'ch6', 'ch7', 'ch8'];

function assert(cond, message) {
  if (!cond) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function auditDistOfflineAndRelativePaths() {
  const indexPath = path.join(distDir, 'index.html');
  assert(fs.existsSync(indexPath), `Missing ${indexPath}; run npm run build first`);
  const html = fs.readFileSync(indexPath, 'utf8');

  assert(!/https?:\/\//i.test(html), 'dist/index.html contains external http(s):// URL');
  assert(/\.\//.test(html), 'dist/index.html does not use relative ./ paths');

  const assetsDir = path.join(distDir, 'assets');
  assert(fs.existsSync(assetsDir), 'Missing dist/assets directory');
  const assetFiles = fs.readdirSync(assetsDir);
  const cssFiles = assetFiles.filter((f) => f.endsWith('.css'));
  const woff2Files = assetFiles.filter((f) => f.endsWith('.woff2'));
  assert(cssFiles.length > 0, 'No CSS bundle found in dist/assets');
  assert(woff2Files.length > 0, 'No bundled KaTeX .woff2 font files found in dist/assets');

  for (const cssFile of cssFiles) {
    const css = fs.readFileSync(path.join(assetsDir, cssFile), 'utf8');
    const urlMatches = css.match(/url\(([^)]+)\)/gi) ?? [];
    for (const u of urlMatches) {
      assert(!/https?:\/\//i.test(u), `${cssFile} contains external URL: ${u}`);
    }
  }

  const requiredPwaFiles = ['manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'sw.js'];
  for (const f of requiredPwaFiles) {
    assert(fs.existsSync(path.join(distDir, f)), `Missing PWA file in dist/: ${f}`);
  }

  const manifestRaw = fs.readFileSync(path.join(distDir, 'manifest.webmanifest'), 'utf8');
  assert(!/https?:\/\//i.test(manifestRaw), 'dist/manifest.webmanifest contains external http(s):// URL');
  const manifest = JSON.parse(manifestRaw);
  assert(manifest.start_url === './' && manifest.scope === './', 'manifest must use relative ./ start_url and scope');
  for (const icon of manifest.icons ?? []) {
    const iconRel = String(icon.src || '').replace(/^\.\//, '');
    assert(fs.existsSync(path.join(distDir, iconRel)), `Missing manifest icon file: ${icon.src}`);
  }

  const swRaw = fs.readFileSync(path.join(distDir, 'sw.js'), 'utf8');
  assert(!/https?:\/\//i.test(swRaw), 'dist/sw.js contains external http(s):// URL');
  const precacheMatch = swRaw.match(/const\s+PRECACHE_URLS\s*=\s*(\[[\s\S]*?\]);/);
  assert(precacheMatch, 'Missing PRECACHE_URLS array in dist/sw.js');
  const precacheList = JSON.parse(precacheMatch[1]);
  assert(Array.isArray(precacheList) && precacheList.length >= 6, 'PRECACHE_URLS too small');
  for (const entry of precacheList) {
    assert(String(entry).startsWith('./'), `Precache entry must be relative ./ path: ${entry}`);
    const rel = entry === './' ? 'index.html' : entry.slice(2);
    assert(fs.existsSync(path.join(distDir, rel)), `Missing precached file in dist/: ${entry}`);
  }

  return {
    indexUsesRelativePaths: true,
    cssBundles: cssFiles.length,
    bundledWoff2Fonts: woff2Files.length,
    precacheEntries: precacheList.length,
  };
}

async function sampleCanvasNonBlank(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('[data-testid="canvas-host"] canvas');
    if (!canvas) {
      return { ok: false, reason: 'canvas element missing' };
    }
    const width = canvas.width;
    const height = canvas.height;
    if (width <= 0 || height <= 0) {
      return { ok: false, reason: `invalid dimensions ${width}x${height}` };
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { ok: false, reason: '2d context unavailable' };
    }
    const img = ctx.getImageData(0, 0, width, height).data;
    const colors = new Set();
    const stride = Math.max(1, Math.floor((width * height) / 4000));
    for (let i = 0; i < width * height; i += stride) {
      const idx = i * 4;
      const r = img[idx];
      const g = img[idx + 1];
      const b = img[idx + 2];
      const a = img[idx + 3];
      colors.add(`${r},${g},${b},${a}`);
      if (colors.size >= 8) break;
    }
    return {
      ok: colors.size >= 3,
      width,
      height,
      distinctSampledColors: colors.size,
      reason: colors.size >= 3 ? 'ok' : `only ${colors.size} distinct color(s) sampled`,
    };
  });
}

async function run() {
  const distAudit = auditDistOfflineAndRelativePaths();
  console.log('[Audit] dist/ offline & relative paths:', JSON.stringify(distAudit));

  assert(fs.existsSync(CHROME_PATH), `Chrome executable not found at ${CHROME_PATH}`);

  const server = await preview({
    root: projectRoot,
    preview: {
      port: 0,
      strictPort: false,
      host: '127.0.0.1',
    },
  });

  let browser;
  const consoleErrors = [];
  const pageErrors = [];
  const externalRequests = [];

  try {
    const resolved = server.resolvedUrls?.local?.[0];
    const addr = server.httpServer?.address();
    const baseUrl =
      resolved ??
      (typeof addr === 'object' && addr ? `http://127.0.0.1:${addr.port}/` : null);
    assert(baseUrl, 'Failed to resolve Vite preview URL');
    console.log(`[Preview] Serving dist/ at ${baseUrl}`);

    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
    });

    // ============================================================
    // Desktop 1440x900 Verification
    // ============================================================
    const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await desktopCtx.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const loc = msg.location()?.url ?? '';
        consoleErrors.push(`[desktop] ${msg.text()}${loc ? ` (${loc})` : ''}`);
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        consoleErrors.push(`[desktop HTTP ${res.status()}] ${res.url()}`);
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(`[desktop] ${err.message}`);
    });
    page.on('request', (req) => {
      const u = req.url();
      if (
        !u.startsWith('http://127.0.0.1:') &&
        !u.startsWith('http://localhost:') &&
        !u.startsWith('data:') &&
        !u.startsWith('blob:')
      ) {
        externalRequests.push(u);
      }
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page.waitForTimeout(200);

    const desktopReport = [];

    for (const chId of CHAPTER_IDS) {
      await page.click(`[data-chapter-id="${chId}"]`);
      await page.waitForTimeout(180);

      // Single-row topbar (desktop <= 68px)
      const topbarH = await page.evaluate(() => document.querySelector('.topbar')?.getBoundingClientRect().height || 0);
      assert(topbarH > 0 && topbarH <= 68, `[desktop ${chId}] Expected single-row topbar <= 68px, got ${topbarH}px`);

      // Intuition + KaTeX AND Stage Dock presets must be visible above the fold at 1440x900
      const foldCheck = await page.evaluate(() => {
        const mathRect = document.querySelector('[data-testid="math-host"]')?.getBoundingClientRect();
        const dockRect = document.querySelector('[data-testid="stage-dock"]')?.getBoundingClientRect();
        return {
          mathTop: mathRect ? Math.round(mathRect.top) : 9999,
          dockBottom: dockRect ? Math.round(dockRect.bottom) : 9999,
        };
      });
      assert(foldCheck.mathTop < 900, `[desktop ${chId}] KaTeX math-host pushed below fold (top=${foldCheck.mathTop})`);
      assert(foldCheck.dockBottom <= 900, `[desktop ${chId}] Stage dock pushed below fold (bottom=${foldCheck.dockBottom})`);

      // Verify canvas rendered non-blank
      const canvasStats = await sampleCanvasNonBlank(page);
      assert(
        canvasStats.ok,
        `[desktop ${chId}] Canvas non-blank check failed: ${canvasStats.reason}`
      );

      // Verify KaTeX rendered
      const katexCount = await page.locator('[data-testid="math-host"] .katex').count();
      assert(katexCount >= 1, `[desktop ${chId}] Expected >= 1 .katex node, got ${katexCount}`);

      // Verify play-demo button clicks cleanly
      const playBtn = page.locator('[data-testid="play-demo"]');
      if (await playBtn.isVisible()) {
        await playBtn.click();
        await page.waitForTimeout(80);
      }

      // Verify no horizontal overflow
      const overflowDark = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      );
      assert(overflowDark, `[desktop ${chId}] Horizontal overflow detected in dark theme`);

      // Click presets (at least 2nd and last preset)
      const presetLoc = page.locator('[data-preset-id]');
      const presetCount = await presetLoc.count();
      assert(presetCount >= 3, `[desktop ${chId}] Expected >= 3 presets, got ${presetCount}`);
      await presetLoc.nth(1).click();
      await page.waitForTimeout(120);
      await presetLoc.nth(presetCount - 1).click();
      await page.waitForTimeout(120);

      const canvasAfterPreset = await sampleCanvasNonBlank(page);
      assert(
        canvasAfterPreset.ok,
        `[desktop ${chId}] Canvas blank after preset: ${canvasAfterPreset.reason}`
      );

      // Verify controls tab has ZERO visible empty zombie .ctrl-section boxes
      await page.click('[data-inspector-tab="controls"]');
      await page.waitForTimeout(60);
      const zombieSections = await page.evaluate(() => {
        const secs = Array.from(document.querySelectorAll('[data-testid="controls-host"] .ctrl-section'));
        const bad = [];
        for (const s of secs) {
          const st = window.getComputedStyle(s);
          if (st.display === 'none' || st.visibility === 'hidden') continue;
          const body = s.querySelector('.ctrl-section-body');
          const bh = body ? body.getBoundingClientRect().height : 0;
          if (!body || bh < 4 || body.children.length === 0) {
            bad.push(s.querySelector('.ctrl-section-title')?.textContent?.trim() || 'unnamed');
          }
        }
        return bad;
      });
      assert(zombieSections.length === 0, `[desktop ${chId}] Empty zombie control section(s): ${zombieSections.join(', ')}`);

      // Switch to challenges tab, click first challenge, verify badge updates, then exit
      await page.click('[data-inspector-tab="challenges"]');
      await page.waitForTimeout(60);
      const challengeLoc = page.locator('[data-challenge-id]');
      const challengeCount = await challengeLoc.count();
      assert(
        challengeCount >= 2,
        `[desktop ${chId}] Expected >= 2 challenges, got ${challengeCount}`
      );
      await challengeLoc.first().click();
      await page.waitForTimeout(100);
      const badgeText = await page
        .locator('[data-testid="challenges-panel"] .challenge-badge')
        .textContent();
      assert(
        badgeText?.trim() === '进行中',
        `[desktop ${chId}] Expected challenge badge '进行中', got '${badgeText}'`
      );
      await challengeLoc.first().click(); // toggle exit
      await page.waitForTimeout(80);

      // Switch back to intuition tab
      await page.click('[data-inspector-tab="intuition"]');

      desktopReport.push({
        id: chId,
        canvas: `${canvasStats.width}x${canvasStats.height}`,
        colors: canvasStats.distinctSampledColors,
        katexCount,
        presets: presetCount,
        challenges: challengeCount,
      });
    }

    // Theme toggle dark -> light -> dark + overflow check
    const initialTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    assert(initialTheme === 'dark', `Expected initial theme 'dark', got '${initialTheme}'`);

    await page.click('[data-testid="theme-toggle"]');
    await page.waitForTimeout(150);
    const lightTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    assert(lightTheme === 'light', `Expected toggled theme 'light', got '${lightTheme}'`);
    const overflowLight = await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    assert(overflowLight, '[desktop] Horizontal overflow detected in light theme');

    // Export PNG test (listen for download)
    const downloadPromise = page.waitForEvent('download', { timeout: 5000 });
    await page.click('[data-testid="export-png"]');
    const download = await downloadPromise;
    assert(
      download.suggestedFilename().endsWith('.png'),
      `Unexpected export filename: ${download.suggestedFilename()}`
    );

    await page.click('[data-testid="theme-toggle"]');
    await page.waitForTimeout(100);
    const restoredTheme = await page.evaluate(() => document.documentElement.dataset.theme);
    assert(restoredTheme === 'dark', `Expected restored theme 'dark', got '${restoredTheme}'`);

    // ============================================================
    // Upgrade 1: URL Share State Deep Link & Malformed Fallback
    // ============================================================
    await page.click('[data-chapter-id="ch2"]');
    await page.waitForTimeout(150);
    await page.click('[data-preset-id="horiz-shear"]');
    await page.waitForTimeout(200);
    await page.click('[data-testid="copy-share-link"]');
    await page.waitForTimeout(150);
    const shareHash = await page.evaluate(() => window.location.hash);
    assert(shareHash.startsWith('#ch2?s='), `Expected share hash '#ch2?s=...', got '${shareHash}'`);
    const toastVisible = await page.locator('[data-testid="toast"]').isVisible();
    assert(toastVisible, 'Expected toast notification after clicking copy-share-link');

    // Open copied deep link in a fresh page
    const sharePage = await desktopCtx.newPage();
    sharePage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`[share] ${msg.text()}`);
    });
    sharePage.on('pageerror', (err) => pageErrors.push(`[share] ${err.message}`));
    await sharePage.goto(`${baseUrl}${shareHash}`, { waitUntil: 'networkidle' });
    await sharePage.waitForTimeout(250);
    const shareTitle = await sharePage.locator('.chapter-title').textContent();
    assert(shareTitle?.includes('矩阵与线性变换'), `Deep link did not restore ch2, got '${shareTitle}'`);

    // Verify malformed share parameter falls back silently without errors
    await sharePage.goto(`${baseUrl}#ch3?s=!!!invalid_base64!!!`, { waitUntil: 'networkidle' });
    await sharePage.waitForTimeout(200);
    const fallbackTitle = await sharePage.locator('.chapter-title').textContent();
    assert(fallbackTitle?.includes('行列式与秩'), `Malformed share link failed fallback to ch3, got '${fallbackTitle}'`);
    await sharePage.close();

    // ============================================================
    // Upgrade 2: Challenge Progress Persistence & Overview Modal
    // ============================================================
    await page.click('[data-chapter-id="ch1"]');
    await page.waitForTimeout(150);
    await page.click('[data-inspector-tab="challenges"]');
    await page.locator('[data-challenge-id="target-combo"]').click();
    await page.waitForTimeout(120);
    // Switch to Controls and set c1=3, c2=2 to solve target-combo
    await page.click('[data-inspector-tab="controls"]');
    await page.waitForTimeout(100);
    await page.evaluate(() => {
      const labels = Array.from(document.querySelectorAll('[data-testid="controls-host"] label'));
      const setRange = (substr, val) => {
        const lbl = labels.find((l) => l.textContent && l.textContent.includes(substr));
        const input = lbl ? document.getElementById(lbl.htmlFor) : null;
        if (!input) throw new Error('Missing slider ' + substr);
        input.value = String(val);
        input.dispatchEvent(new Event('input', { bubbles: true }));
      };
      setRange('系数 c₁', 3);
      setRange('系数 c₂', 2);
    });
    await page.waitForTimeout(150);
    const progText = (await page.locator('[data-testid="progress-badge"]').textContent())?.trim();
    assert(progText === '1 / 24', `Expected progress badge '1 / 24', got '${progText}'`);

    // Reload and confirm localStorage persistence
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(200);
    const progAfterReload = (await page.locator('[data-testid="progress-badge"]').textContent())?.trim();
    assert(progAfterReload === '1 / 24', `Expected persisted progress '1 / 24' after reload, got '${progAfterReload}'`);

    // Open modal, cancel reset, then confirm reset
    await page.click('[data-testid="progress-badge"]');
    await page.waitForTimeout(100);
    assert(await page.locator('[data-testid="progress-modal"]').isVisible(), 'Progress modal should be visible');
    await page.click('[data-testid="progress-reset-btn"]');
    await page.click('[data-testid="progress-reset-cancel"]');
    assert((await page.locator('[data-testid="progress-badge"]').textContent())?.trim() === '1 / 24', 'Cancel reset must keep progress');
    await page.click('[data-testid="progress-reset-btn"]');
    await page.click('[data-testid="progress-reset-confirm"]');
    await page.waitForTimeout(100);
    assert((await page.locator('[data-testid="progress-badge"]').textContent())?.trim() === '0 / 24', 'Confirm reset must clear progress to 0 / 24');
    await page.click('[data-testid="progress-close"]');

    // ============================================================
    // Upgrade 3: WebM Export Capability & Smoke Early-Stop Download
    // ============================================================
    const webmBtn = page.locator('[data-testid="export-webm"]');
    const webmVisible = await webmBtn.isVisible();
    let webmStatus = 'hidden-unsupported';
    if (webmVisible) {
      const webmDownloadPromise = page.waitForEvent('download', { timeout: 6000 });
      await webmBtn.click();
      await page.waitForTimeout(450);
      const isRec = await webmBtn.evaluate((el) => el.classList.contains('is-recording'));
      assert(isRec, 'Expected export-webm button to enter is-recording state');
      await webmBtn.click(); // early stop -> download .webm
      const webmDl = await webmDownloadPromise;
      assert(webmDl.suggestedFilename().endsWith('.webm'), `Unexpected WebM filename: ${webmDl.suggestedFilename()}`);
      webmStatus = `recorded:${webmDl.suggestedFilename()}`;
      await page.waitForTimeout(150);
    }

    // ============================================================
    // Upgrade 4: Bilingual 中 / EN Toggle + Persistence + KaTeX Intact
    // ============================================================
    await page.click('[data-testid="locale-toggle"]');
    await page.waitForTimeout(180);
    const enLang = await page.evaluate(() => document.documentElement.lang);
    assert(enLang === 'en', `Expected document.lang='en', got '${enLang}'`);
    const enNavText = (await page.locator('[data-chapter-id="ch1"] .chapter-pill-name').textContent())?.trim();
    assert(enNavText === 'Vec', `Expected EN short title 'Vec', got '${enNavText}'`);
    const enTopbarH = await page.evaluate(() => document.querySelector('.topbar')?.getBoundingClientRect().height || 0);
    assert(enTopbarH > 0 && enTopbarH <= 68, `[desktop EN] Expected single-row topbar <= 68px, got ${enTopbarH}px`);
    const enOverflow = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    assert(enOverflow, '[desktop EN] Horizontal overflow detected');
    const enKatex = await page.locator('[data-testid="math-host"] .katex').count();
    assert(enKatex >= 1, '[desktop EN] KaTeX missing after EN switch');

    // Reload preserves EN locale
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(200);
    assert((await page.evaluate(() => document.documentElement.lang)) === 'en', 'EN locale did not persist across reload');
    // Toggle back to Chinese
    await page.click('[data-testid="locale-toggle"]');
    await page.waitForTimeout(150);
    assert((await page.evaluate(() => document.documentElement.lang)) === 'zh-CN', 'Locale did not toggle back to zh-CN');

    // Verify Service Worker registration & offline cache activation
    const swInfo = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const reg = await navigator.serviceWorker.ready;
      return {
        supported: true,
        scope: reg.scope,
        active: Boolean(reg.active),
        caches: await caches.keys(),
      };
    });
    assert(!swInfo.supported || swInfo.active, 'Service Worker did not activate');
    console.log('[Upgrades] Verified share link, progress persistence, WebM:', webmStatus, 'i18n, SW:', JSON.stringify(swInfo));

    await desktopCtx.close();

    // ============================================================
    // Mobile 390x844 Verification
    // ============================================================
    const mobileCtx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const mPage = await mobileCtx.newPage();

    mPage.on('console', (msg) => {
      if (msg.type() === 'error') {
        const loc = msg.location()?.url ?? '';
        consoleErrors.push(`[mobile] ${msg.text()}${loc ? ` (${loc})` : ''}`);
      }
    });
    mPage.on('response', (res) => {
      if (res.status() >= 400) {
        consoleErrors.push(`[mobile HTTP ${res.status()}] ${res.url()}`);
      }
    });
    mPage.on('pageerror', (err) => {
      pageErrors.push(`[mobile] ${err.message}`);
    });
    mPage.on('request', (req) => {
      const u = req.url();
      if (
        !u.startsWith('http://127.0.0.1:') &&
        !u.startsWith('http://localhost:') &&
        !u.startsWith('data:') &&
        !u.startsWith('blob:')
      ) {
        externalRequests.push(u);
      }
    });

    await mPage.goto(baseUrl, { waitUntil: 'networkidle' });
    await mPage.waitForTimeout(200);

    const mobileReport = [];
    for (const chId of CHAPTER_IDS) {
      await mPage.click(`[data-chapter-id="${chId}"]`);
      await mPage.waitForTimeout(150);

      const dims = await mPage.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        canvasCount: document.querySelectorAll('[data-testid="canvas-host"] canvas').length,
        katexCount: document.querySelectorAll('[data-testid="math-host"] .katex').length,
      }));
      assert(
        dims.scrollWidth <= dims.innerWidth,
        `[mobile ${chId}] Horizontal overflow: scrollWidth=${dims.scrollWidth} > innerWidth=${dims.innerWidth}`
      );
      assert(dims.canvasCount >= 1, `[mobile ${chId}] Missing canvas`);
      assert(dims.katexCount >= 1, `[mobile ${chId}] Missing KaTeX nodes`);

      mobileReport.push({
        id: chId,
        scrollWidth: dims.scrollWidth,
        innerWidth: dims.innerWidth,
        katexCount: dims.katexCount,
      });
    }

    // Trigger preset, challenge, and theme toggle on mobile
    await mPage.locator('[data-preset-id]').first().click();
    await mPage.click('[data-inspector-tab="challenges"]');
    await mPage.locator('[data-challenge-id]').first().click();
    await mPage.click('[data-testid="theme-toggle"]');
    await mPage.waitForTimeout(120);
    const mobileLightOverflow = await mPage.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    assert(mobileLightOverflow, '[mobile] Horizontal overflow in light theme');

    await mPage.click('[data-testid="locale-toggle"]');
    await mPage.waitForTimeout(120);
    const mobileEnOverflow = await mPage.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    );
    assert(mobileEnOverflow, '[mobile] Horizontal overflow in EN locale');

    await mobileCtx.close();

    console.log('[Desktop 1440x900] All 8 chapters verified:', JSON.stringify(desktopReport));
    console.log('[Mobile 390x844] All 8 chapters verified:', JSON.stringify(mobileReport));

    assert(consoleErrors.length === 0, `Console errors detected:\n${consoleErrors.join('\n')}`);
    assert(pageErrors.length === 0, `Page errors detected:\n${pageErrors.join('\n')}`);
    assert(
      externalRequests.length === 0,
      `External non-localhost requests detected:\n${externalRequests.join('\n')}`
    );

    console.log('[Summary] 0 console.error, 0 pageerror, 0 external requests, 0 overflow.');
  } finally {
    if (browser) {
      await browser.close();
    }
    await server.close();
  }
}

run().catch((err) => {
  console.error('[E2E FAILED]', err);
  process.exitCode = 1;
});
