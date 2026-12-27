import type {
  ChallengeValidation,
  ChapterInstance,
  ChapterModule,
  ThemeMode,
} from '../core/types';
import { createChapterUIHelpers } from './controls';
import { mathToHtml } from './katex';

const THEME_STORAGE_KEY = 'la-lab-theme';

type InspectorTabId = 'intuition' | 'controls' | 'challenges';

function loadStoredTheme(): ThemeMode {
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return raw === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function saveTheme(theme: ThemeMode): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function createBrandLogo(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 28 28');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('brand-logo-svg');

  const grid = document.createElementNS(ns, 'path');
  grid.setAttribute('d', 'M4 22 L12 6 L24 6 L16 22 Z');
  grid.setAttribute('fill', 'none');
  grid.setAttribute('stroke', 'currentColor');
  grid.setAttribute('stroke-width', '1.8');
  grid.setAttribute('stroke-opacity', '0.45');

  const v1 = document.createElementNS(ns, 'path');
  v1.setAttribute('d', 'M4 22 L22 18');
  v1.setAttribute('stroke', '#58c4dd');
  v1.setAttribute('stroke-width', '2.4');
  v1.setAttribute('stroke-linecap', 'round');

  const v2 = document.createElementNS(ns, 'path');
  v2.setAttribute('d', 'M4 22 L12 6');
  v2.setAttribute('stroke', '#f7b731');
  v2.setAttribute('stroke-width', '2.4');
  v2.setAttribute('stroke-linecap', 'round');

  svg.appendChild(grid);
  svg.appendChild(v1);
  svg.appendChild(v2);
  return svg;
}

export function mountApp(root: HTMLElement, chapters: ChapterModule[]): void {
  root.innerHTML = '';

  let theme: ThemeMode = loadStoredTheme();
  document.documentElement.dataset.theme = theme;

  const shell = document.createElement('div');
  shell.className = 'app-shell';

  // --- Single-Row Compact Top Navigation Bar (52px desktop) ---
  const topbar = document.createElement('header');
  topbar.className = 'topbar';

  const brand = document.createElement('a');
  brand.className = 'topbar-brand';
  brand.href = chapters[0] ? `#${chapters[0].id}` : '#';
  brand.appendChild(createBrandLogo());

  const brandTitle = document.createElement('span');
  brandTitle.className = 'brand-title';
  brandTitle.textContent = 'Linear Algebra Lab';
  brand.appendChild(brandTitle);

  const nav = document.createElement('nav');
  nav.className = 'chapter-nav';
  nav.setAttribute('aria-label', 'Chapters');

  const navButtons = new Map<string, HTMLButtonElement>();
  for (const ch of chapters) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'chapter-pill';
    pill.dataset.chapterId = ch.id;
    pill.title = `${ch.number}. ${ch.title} (${ch.titleEn})`;

    const numSpan = document.createElement('span');
    numSpan.className = 'chapter-pill-num';
    numSpan.textContent = String(ch.number);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'chapter-pill-name';
    nameSpan.textContent = ch.shortTitle ?? ch.title;

    pill.appendChild(numSpan);
    pill.appendChild(nameSpan);
    navButtons.set(ch.id, pill);
    nav.appendChild(pill);
  }

  const actions = document.createElement('div');
  actions.className = 'topbar-actions';

  const themeBtn = document.createElement('button');
  themeBtn.type = 'button';
  themeBtn.className = 'action-btn action-btn-theme';
  themeBtn.setAttribute('data-testid', 'theme-toggle');

  const syncThemeBtnLabel = (): void => {
    const isDark = theme === 'dark';
    themeBtn.textContent = isDark ? '☀ 白板' : '🌙 深色';
    themeBtn.setAttribute(
      'aria-label',
      isDark ? 'Switch to Light Whiteboard theme' : 'Switch to Dark 3B1B theme'
    );
  };
  syncThemeBtnLabel();

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'action-btn action-btn-export';
  exportBtn.setAttribute('data-testid', 'export-png');
  exportBtn.textContent = '导出 PNG';
  exportBtn.title = 'Export current canvas as high-DPI PNG';

  actions.appendChild(themeBtn);
  actions.appendChild(exportBtn);

  topbar.appendChild(brand);
  topbar.appendChild(nav);
  topbar.appendChild(actions);

  // --- Main Theater Split-Pane Workspace ---
  const workspace = document.createElement('main');
  workspace.className = 'workspace';

  // Left Primary Stage Column (65%+ width)
  const stageCol = document.createElement('section');
  stageCol.className = 'stage-column';

  const titlebar = document.createElement('div');
  titlebar.className = 'stage-titlebar';

  const headerBadge = document.createElement('span');
  headerBadge.className = 'chapter-badge';

  const headerTitle = document.createElement('h1');
  headerTitle.className = 'chapter-title';

  const headerSubtitle = document.createElement('p');
  headerSubtitle.className = 'chapter-subtitle';

  titlebar.appendChild(headerBadge);
  titlebar.appendChild(headerTitle);
  titlebar.appendChild(headerSubtitle);

  const canvasCard = document.createElement('div');
  canvasCard.className = 'canvas-card';

  const canvasHost = document.createElement('div');
  canvasHost.className = 'canvas-host';
  canvasHost.setAttribute('data-testid', 'canvas-host');

  const canvasHint = document.createElement('div');
  canvasHint.className = 'canvas-hint-chip';
  canvasHint.textContent = '拖拽彩色圆点调参 · 空白处拖动旋转 · 滚轮缩放 · Shift 竖直/吸附';

  canvasCard.appendChild(canvasHost);
  canvasCard.appendChild(canvasHint);

  // Stage Dock: Play Demo button + Classic Presets (always above the fold on desktop)
  const stageDock = document.createElement('div');
  stageDock.className = 'stage-dock';
  stageDock.setAttribute('data-testid', 'stage-dock');

  const playDemoBtn = document.createElement('button');
  playDemoBtn.type = 'button';
  playDemoBtn.className = 'play-demo-btn';
  playDemoBtn.setAttribute('data-testid', 'play-demo');
  playDemoBtn.textContent = '▶ 播放直觉动画';

  const dockDivider = document.createElement('span');
  dockDivider.className = 'dock-divider';
  dockDivider.setAttribute('aria-hidden', 'true');

  const presetList = document.createElement('div');
  presetList.className = 'preset-list';

  stageDock.appendChild(playDemoBtn);
  stageDock.appendChild(dockDivider);
  stageDock.appendChild(presetList);

  const presetDesc = document.createElement('p');
  presetDesc.className = 'preset-bar-desc';

  stageCol.appendChild(titlebar);
  stageCol.appendChild(canvasCard);
  stageCol.appendChild(stageDock);
  stageCol.appendChild(presetDesc);

  // Right Inspector Sidebar (Clean 3-Tab Switcher)
  const sidebar = document.createElement('aside');
  sidebar.className = 'inspector-sidebar';

  const inspectorCard = document.createElement('div');
  inspectorCard.className = 'inspector-card';

  const tabBar = document.createElement('div');
  tabBar.className = 'inspector-tabs';
  tabBar.setAttribute('role', 'tablist');
  tabBar.setAttribute('aria-label', 'Inspector panels');

  const tabDefs: Array<{ id: InspectorTabId; label: string }> = [
    { id: 'intuition', label: '直觉与推导' },
    { id: 'controls', label: '参数精调' },
    { id: 'challenges', label: '微挑战' },
  ];

  const tabButtons = new Map<InspectorTabId, HTMLButtonElement>();
  const tabCountBadge = document.createElement('span');
  tabCountBadge.className = 'inspector-tab-badge';

  for (const def of tabDefs) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'inspector-tab-btn';
    btn.role = 'tab';
    btn.dataset.inspectorTab = def.id;
    btn.textContent = def.label;
    if (def.id === 'challenges') {
      btn.appendChild(tabCountBadge);
    }
    tabButtons.set(def.id, btn);
    tabBar.appendChild(btn);
  }

  const tabBody = document.createElement('div');
  tabBody.className = 'inspector-tab-body';

  // Tab 1: Intuition & Live KaTeX Derivation (DEFAULT ACTIVE)
  const intuitionPane = document.createElement('div');
  intuitionPane.className = 'inspector-pane';
  intuitionPane.setAttribute('data-inspector-pane', 'intuition');

  const intuitionHero = document.createElement('section');
  intuitionHero.className = 'intuition-hero';

  const intuitionHeadline = document.createElement('h2');
  intuitionHeadline.className = 'intuition-headline';

  const intuitionFormula = document.createElement('div');
  intuitionFormula.className = 'intuition-formula';

  const intuitionSummary = document.createElement('p');
  intuitionSummary.className = 'intuition-summary';

  intuitionHero.appendChild(intuitionHeadline);
  intuitionHero.appendChild(intuitionFormula);
  intuitionHero.appendChild(intuitionSummary);

  const mathSection = document.createElement('section');
  mathSection.className = 'math-section';
  const mathLabel = document.createElement('div');
  mathLabel.className = 'inspector-section-label';
  mathLabel.textContent = '实时演算 KaTeX';
  const mathHost = document.createElement('div');
  mathHost.className = 'math-host';
  mathHost.setAttribute('data-testid', 'math-host');
  mathSection.appendChild(mathLabel);
  mathSection.appendChild(mathHost);

  const keyPointsSection = document.createElement('section');
  keyPointsSection.className = 'keypoints-section';
  const keyPointsLabel = document.createElement('div');
  keyPointsLabel.className = 'inspector-section-label';
  keyPointsLabel.textContent = '核心定理与考点速查';
  const keyPointsList = document.createElement('div');
  keyPointsList.className = 'keypoints-list';
  keyPointsSection.appendChild(keyPointsLabel);
  keyPointsSection.appendChild(keyPointsList);

  intuitionPane.appendChild(intuitionHero);
  intuitionPane.appendChild(mathSection);
  intuitionPane.appendChild(keyPointsSection);

  // Tab 2: Controls
  const controlsPane = document.createElement('div');
  controlsPane.className = 'inspector-pane';
  controlsPane.setAttribute('data-inspector-pane', 'controls');
  controlsPane.hidden = true;

  const controlsHost = document.createElement('div');
  controlsHost.className = 'controls-host';
  controlsHost.setAttribute('data-testid', 'controls-host');
  controlsPane.appendChild(controlsHost);

  // Tab 3: Micro-Challenges
  const challengesPane = document.createElement('div');
  challengesPane.className = 'inspector-pane';
  challengesPane.setAttribute('data-inspector-pane', 'challenges');
  challengesPane.setAttribute('data-testid', 'challenges-panel');
  challengesPane.hidden = true;

  const challengesHeader = document.createElement('div');
  challengesHeader.className = 'challenges-pane-header';
  const challengesHintTitle = document.createElement('span');
  challengesHintTitle.className = 'inspector-section-label';
  challengesHintTitle.textContent = '动手调参数过关';
  const challengeExitBtn = document.createElement('button');
  challengeExitBtn.type = 'button';
  challengeExitBtn.className = 'challenge-exit-btn';
  challengeExitBtn.textContent = '退出挑战';
  challengeExitBtn.hidden = true;
  challengesHeader.appendChild(challengesHintTitle);
  challengesHeader.appendChild(challengeExitBtn);

  const challengeTabs = document.createElement('div');
  challengeTabs.className = 'challenge-tabs';

  const challengeBody = document.createElement('div');
  challengeBody.className = 'challenge-body';

  const challengePrompt = document.createElement('p');
  challengePrompt.className = 'challenge-prompt';

  const challengeHintDetails = document.createElement('details');
  challengeHintDetails.className = 'challenge-hint';
  const challengeHintSummary = document.createElement('summary');
  challengeHintSummary.textContent = '查看提示 Hint';
  const challengeHintText = document.createElement('p');
  challengeHintText.className = 'challenge-hint-text';
  challengeHintDetails.appendChild(challengeHintSummary);
  challengeHintDetails.appendChild(challengeHintText);

  const challengeFeedbackRow = document.createElement('div');
  challengeFeedbackRow.className = 'challenge-feedback-row';

  const challengeBadge = document.createElement('span');
  challengeBadge.className = 'challenge-badge';

  const challengeFeedbackText = document.createElement('span');
  challengeFeedbackText.className = 'challenge-feedback-text';

  challengeFeedbackRow.appendChild(challengeBadge);
  challengeFeedbackRow.appendChild(challengeFeedbackText);

  const challengeProgressWrap = document.createElement('div');
  challengeProgressWrap.className = 'challenge-progress-wrap';
  const challengeProgressBar = document.createElement('div');
  challengeProgressBar.className = 'challenge-progress-bar';
  challengeProgressWrap.appendChild(challengeProgressBar);

  challengeBody.appendChild(challengePrompt);
  challengeBody.appendChild(challengeHintDetails);
  challengeBody.appendChild(challengeProgressWrap);
  challengeBody.appendChild(challengeFeedbackRow);

  challengesPane.appendChild(challengesHeader);
  challengesPane.appendChild(challengeTabs);
  challengesPane.appendChild(challengeBody);

  tabBody.appendChild(intuitionPane);
  tabBody.appendChild(controlsPane);
  tabBody.appendChild(challengesPane);

  inspectorCard.appendChild(tabBar);
  inspectorCard.appendChild(tabBody);
  sidebar.appendChild(inspectorCard);

  workspace.appendChild(stageCol);
  workspace.appendChild(sidebar);

  shell.appendChild(topbar);
  shell.appendChild(workspace);
  root.appendChild(shell);

  // --- State & Lifecycle ---
  const uiHelpers = createChapterUIHelpers();
  let activeModule: ChapterModule | null = null;
  let activeInstance: ChapterInstance | null = null;
  let mountToken = 0;

  let activeChallengeId: string | null = null;
  const challengeButtons = new Map<string, HTMLButtonElement>();
  const presetButtons = new Map<string, HTMLButtonElement>();

  const setInspectorTab = (tabId: InspectorTabId): void => {
    for (const [id, btn] of tabButtons) {
      const act = id === tabId;
      btn.classList.toggle('is-active', act);
      btn.setAttribute('aria-selected', act ? 'true' : 'false');
    }
    intuitionPane.hidden = tabId !== 'intuition';
    controlsPane.hidden = tabId !== 'controls';
    challengesPane.hidden = tabId !== 'challenges';
  };

  for (const def of tabDefs) {
    tabButtons.get(def.id)?.addEventListener('click', () => {
      setInspectorTab(def.id);
    });
  }
  setInspectorTab('intuition');

  const renderIntuitionCard = (mod: ChapterModule): void => {
    const info = mod.intuition;
    if (!info) {
      intuitionHero.hidden = true;
      keyPointsSection.hidden = true;
      return;
    }
    intuitionHero.hidden = false;
    intuitionHeadline.textContent = info.headline;
    if (info.formula) {
      intuitionFormula.hidden = false;
      intuitionFormula.innerHTML = mathToHtml(info.formula, true);
    } else {
      intuitionFormula.hidden = true;
      intuitionFormula.innerHTML = '';
    }
    intuitionSummary.textContent = info.summary;

    keyPointsList.innerHTML = '';
    if (info.keyPoints.length > 0) {
      keyPointsSection.hidden = false;
      for (const kp of info.keyPoints) {
        const card = document.createElement('div');
        card.className = 'keypoint-item';
        const strong = document.createElement('strong');
        strong.textContent = kp.title;
        const p = document.createElement('p');
        p.textContent = kp.body;
        card.appendChild(strong);
        card.appendChild(p);
        keyPointsList.appendChild(card);
      }
    } else {
      keyPointsSection.hidden = true;
    }
  };

  const renderChallengeStatus = (
    mod: ChapterModule,
    challengeId: string | null,
    validation: ChallengeValidation | null
  ): void => {
    activeChallengeId = challengeId;
    for (const [id, btn] of challengeButtons) {
      const isAct = id === challengeId;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    }

    const activeChallenge = mod.challenges.find((c) => c.id === challengeId) ?? null;
    if (!activeChallenge) {
      challengeExitBtn.hidden = true;
      challengeBody.classList.add('is-idle');
      challengePrompt.textContent =
        '选择上方任意微挑战开始实验，去画布拖动或切到「参数精调」达成目标。';
      challengeHintDetails.hidden = true;
      challengeHintDetails.open = false;
      challengeProgressWrap.hidden = true;
      challengeFeedbackRow.hidden = true;
      challengeBadge.className = 'challenge-badge';
      challengeBadge.textContent = '';
      challengeFeedbackText.textContent = '';
      challengeProgressBar.style.width = '0%';
      tabCountBadge.textContent = String(mod.challenges.length);
      tabCountBadge.classList.remove('is-passed');
      return;
    }

    challengeExitBtn.hidden = false;
    challengeBody.classList.remove('is-idle');
    challengePrompt.textContent = activeChallenge.prompt;
    challengeHintDetails.hidden = false;
    challengeHintText.textContent = activeChallenge.hint;

    if (!validation) {
      challengeProgressWrap.hidden = true;
      challengeFeedbackRow.hidden = true;
      return;
    }

    const pct = Math.max(
      0,
      Math.min(
        100,
        Math.round((validation.progress ?? (validation.passed ? 1 : 0)) * 100)
      )
    );
    challengeProgressWrap.hidden = false;
    challengeProgressBar.style.width = `${pct}%`;
    challengeProgressBar.classList.toggle('is-passed', validation.passed);

    challengeFeedbackRow.hidden = false;
    challengeBadge.className = `challenge-badge ${
      validation.passed ? 'is-passed' : 'is-pending'
    }`;
    challengeBadge.textContent = validation.passed ? '已达成' : '进行中';
    challengeFeedbackText.textContent = validation.feedback;
    tabCountBadge.textContent = validation.passed ? '✓' : '●';
    tabCountBadge.classList.toggle('is-passed', validation.passed);
  };

  const mountChapter = (mod: ChapterModule): void => {
    if (activeModule?.id === mod.id && activeInstance) {
      return;
    }

    mountToken += 1;
    const token = mountToken;

    if (activeInstance) {
      activeInstance.destroy();
      activeInstance = null;
    }

    activeModule = mod;
    canvasHost.innerHTML = '';
    controlsHost.innerHTML = '';
    mathHost.innerHTML = '';

    // Update topbar nav pills
    for (const [id, pill] of navButtons) {
      const isAct = id === mod.id;
      pill.classList.toggle('is-active', isAct);
      if (isAct) {
        pill.setAttribute('aria-current', 'page');
      } else {
        pill.removeAttribute('aria-current');
      }
    }

    // Update slim stage titlebar
    headerBadge.textContent = `Ch ${mod.number}`;
    headerTitle.textContent = mod.title;
    headerSubtitle.textContent = mod.subtitle;

    // Render intuition hero & theorem quick-reference
    renderIntuitionCard(mod);

    // Build preset bar in Stage Dock
    presetList.innerHTML = '';
    presetButtons.clear();
    presetDesc.textContent = mod.presets[0]?.description ?? '';
    for (const [idx, preset] of mod.presets.entries()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `preset-btn${idx === 0 ? ' is-active' : ''}`;
      btn.dataset.presetId = preset.id;
      btn.title = preset.description;
      btn.textContent = preset.label;
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.addEventListener('click', () => {
        for (const [pid, pbtn] of presetButtons) {
          const active = pid === preset.id;
          pbtn.classList.toggle('is-active', active);
          pbtn.setAttribute('aria-pressed', active ? 'true' : 'false');
        }
        presetDesc.textContent = preset.description;
        activeInstance?.applyPreset(preset.id);
      });
      presetButtons.set(preset.id, btn);
      presetList.appendChild(btn);
    }

    // Build challenge tabs
    challengeTabs.innerHTML = '';
    challengeButtons.clear();
    for (const ch of mod.challenges) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'challenge-tab-btn';
      btn.dataset.challengeId = ch.id;
      btn.textContent = ch.title;
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', () => {
        if (!activeInstance) return;
        if (activeChallengeId === ch.id) {
          activeInstance.startChallenge(null);
        } else {
          challengeHintDetails.open = false;
          activeInstance.startChallenge(ch.id);
        }
      });
      challengeButtons.set(ch.id, btn);
      challengeTabs.appendChild(btn);
    }

    renderChallengeStatus(mod, null, null);
    setInspectorTab('intuition');

    // Mount chapter instance
    activeInstance = mod.mount({
      canvasHost,
      controlsHost,
      mathHost,
      theme,
      ui: uiHelpers,
      onChallengeUpdate(status) {
        if (token !== mountToken) return;
        renderChallengeStatus(mod, status.activeChallengeId, status.validation);
      },
    });

    playDemoBtn.hidden = typeof activeInstance.playDemo !== 'function';
  };

  playDemoBtn.addEventListener('click', () => {
    activeInstance?.playDemo?.();
  });

  challengeExitBtn.addEventListener('click', () => {
    activeInstance?.startChallenge(null);
  });

  for (const ch of chapters) {
    const pill = navButtons.get(ch.id);
    if (!pill) continue;
    pill.addEventListener('click', () => {
      const targetHash = `#${ch.id}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
      mountChapter(ch);
    });
  }

  themeBtn.addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
    syncThemeBtnLabel();
    activeInstance?.setTheme(theme);
  });

  exportBtn.addEventListener('click', () => {
    if (!activeModule || !activeInstance) return;
    activeInstance.exportPNG(`linear-algebra-${activeModule.id}.png`);
  });

  const resolveHashChapter = (): ChapterModule | undefined => {
    const id = window.location.hash.replace(/^#/, '').trim();
    return chapters.find((c) => c.id === id) ?? chapters[0];
  };

  window.addEventListener('hashchange', () => {
    const target = resolveHashChapter();
    if (target) {
      mountChapter(target);
    }
  });

  window.addEventListener('resize', () => {
    activeInstance?.resize();
  });

  const initial = resolveHashChapter();
  if (initial) {
    if (!window.location.hash) {
      try {
        window.history.replaceState(null, '', `#${initial.id}`);
      } catch {
        // Ignore in restricted history contexts
      }
    }
    mountChapter(initial);
  }
}
