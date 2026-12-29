import {
  createDomTranslator,
  getChapterCopy,
  loadStoredLocale,
  saveLocale,
  UI_COPY,
} from '../core/i18n';
import { createProgressStore } from '../core/progress';
import {
  buildShareHash,
  buildShareUrl,
  parseLocationHash,
  parseShareFromLocation,
} from '../core/share';
import type {
  ChallengeValidation,
  ChapterInstance,
  ChapterModule,
  LocaleMode,
  ThemeMode,
} from '../core/types';
import {
  detectWebMRecordingSupport,
  recordCanvasToWebM,
  type CanvasRecordingSession,
} from '../engine/recorder';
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

function syncMetaThemeColor(theme: ThemeMode): void {
  try {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'light' ? '#ffffff' : '#0d1117');
    }
  } catch {
    // Ignore in restricted DOM environments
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

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof navigator.clipboard.writeText === 'function'
    ) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to legacy textarea copy
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', 'true');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function mountApp(root: HTMLElement, chapters: ChapterModule[]): void {
  root.innerHTML = '';

  const chapterIds = chapters.map((c) => c.id);
  const progressStore = createProgressStore(chapters);
  const domTranslator = createDomTranslator();

  let theme: ThemeMode = loadStoredTheme();
  let locale: LocaleMode = loadStoredLocale();
  document.documentElement.dataset.theme = theme;
  document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
  syncMetaThemeColor(theme);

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
  brand.appendChild(brandTitle);

  const nav = document.createElement('nav');
  nav.className = 'chapter-nav';

  const navButtons = new Map<string, HTMLButtonElement>();
  const navNames = new Map<string, HTMLSpanElement>();
  const navDoneDots = new Map<string, HTMLSpanElement>();

  for (const ch of chapters) {
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = 'chapter-pill';
    pill.dataset.chapterId = ch.id;

    const numSpan = document.createElement('span');
    numSpan.className = 'chapter-pill-num';
    numSpan.textContent = String(ch.number);

    const nameSpan = document.createElement('span');
    nameSpan.className = 'chapter-pill-name';

    const doneSpan = document.createElement('span');
    doneSpan.className = 'chapter-pill-done';
    doneSpan.setAttribute('aria-hidden', 'true');

    pill.appendChild(numSpan);
    pill.appendChild(nameSpan);
    pill.appendChild(doneSpan);

    navButtons.set(ch.id, pill);
    navNames.set(ch.id, nameSpan);
    navDoneDots.set(ch.id, doneSpan);
    nav.appendChild(pill);
  }

  const actions = document.createElement('div');
  actions.className = 'topbar-actions';

  const progressBtn = document.createElement('button');
  progressBtn.type = 'button';
  progressBtn.className = 'action-btn action-btn-progress';
  progressBtn.setAttribute('data-testid', 'progress-badge');
  progressBtn.setAttribute('aria-haspopup', 'dialog');
  progressBtn.setAttribute('aria-expanded', 'false');

  const localeBtn = document.createElement('button');
  localeBtn.type = 'button';
  localeBtn.className = 'action-btn action-btn-locale';
  localeBtn.setAttribute('data-testid', 'locale-toggle');

  const localeZhSpan = document.createElement('span');
  localeZhSpan.className = 'locale-opt';
  localeZhSpan.textContent = '中';
  const localeSepSpan = document.createElement('span');
  localeSepSpan.className = 'locale-sep';
  localeSepSpan.textContent = '/';
  const localeEnSpan = document.createElement('span');
  localeEnSpan.className = 'locale-opt';
  localeEnSpan.textContent = 'EN';
  localeBtn.appendChild(localeZhSpan);
  localeBtn.appendChild(localeSepSpan);
  localeBtn.appendChild(localeEnSpan);

  const themeBtn = document.createElement('button');
  themeBtn.type = 'button';
  themeBtn.className = 'action-btn action-btn-theme';
  themeBtn.setAttribute('data-testid', 'theme-toggle');

  const copyLinkBtn = document.createElement('button');
  copyLinkBtn.type = 'button';
  copyLinkBtn.className = 'action-btn action-btn-share';
  copyLinkBtn.setAttribute('data-testid', 'copy-share-link');

  const exportBtn = document.createElement('button');
  exportBtn.type = 'button';
  exportBtn.className = 'action-btn action-btn-export';
  exportBtn.setAttribute('data-testid', 'export-png');

  const webmBtn = document.createElement('button');
  webmBtn.type = 'button';
  webmBtn.className = 'action-btn action-btn-webm';
  webmBtn.setAttribute('data-testid', 'export-webm');
  webmBtn.hidden = true;

  actions.appendChild(progressBtn);
  actions.appendChild(localeBtn);
  actions.appendChild(themeBtn);
  actions.appendChild(copyLinkBtn);
  actions.appendChild(exportBtn);
  actions.appendChild(webmBtn);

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

  canvasCard.appendChild(canvasHost);
  canvasCard.appendChild(canvasHint);

  // Stage Dock: Play Demo button + Classic Presets
  const stageDock = document.createElement('div');
  stageDock.className = 'stage-dock';
  stageDock.setAttribute('data-testid', 'stage-dock');

  const playDemoBtn = document.createElement('button');
  playDemoBtn.type = 'button';
  playDemoBtn.className = 'play-demo-btn';
  playDemoBtn.setAttribute('data-testid', 'play-demo');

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

  const tabButtons = new Map<InspectorTabId, HTMLButtonElement>();
  const tabLabels = new Map<InspectorTabId, HTMLSpanElement>();
  const tabCountBadge = document.createElement('span');
  tabCountBadge.className = 'inspector-tab-badge';

  const tabIds: InspectorTabId[] = ['intuition', 'controls', 'challenges'];
  for (const id of tabIds) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'inspector-tab-btn';
    btn.role = 'tab';
    btn.dataset.inspectorTab = id;

    const labelSpan = document.createElement('span');
    btn.appendChild(labelSpan);
    if (id === 'challenges') {
      btn.appendChild(tabCountBadge);
    }

    tabButtons.set(id, btn);
    tabLabels.set(id, labelSpan);
    tabBar.appendChild(btn);
  }

  const tabBody = document.createElement('div');
  tabBody.className = 'inspector-tab-body';

  // Tab 1: Intuition & Live KaTeX Derivation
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
  const mathHost = document.createElement('div');
  mathHost.className = 'math-host';
  mathHost.setAttribute('data-testid', 'math-host');
  mathSection.appendChild(mathLabel);
  mathSection.appendChild(mathHost);

  const keyPointsSection = document.createElement('section');
  keyPointsSection.className = 'keypoints-section';
  const keyPointsLabel = document.createElement('div');
  keyPointsLabel.className = 'inspector-section-label';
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
  const challengeExitBtn = document.createElement('button');
  challengeExitBtn.type = 'button';
  challengeExitBtn.className = 'challenge-exit-btn';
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

  // --- Progress Overview Modal / Drawer ---
  const modalBackdrop = document.createElement('div');
  modalBackdrop.className = 'progress-modal-backdrop';
  modalBackdrop.setAttribute('data-testid', 'progress-modal');
  modalBackdrop.setAttribute('role', 'dialog');
  modalBackdrop.setAttribute('aria-modal', 'true');
  modalBackdrop.hidden = true;

  const modalDialog = document.createElement('div');
  modalDialog.className = 'progress-modal-dialog';

  const modalHeader = document.createElement('div');
  modalHeader.className = 'progress-modal-header';

  const modalTitleWrap = document.createElement('div');
  modalTitleWrap.className = 'progress-modal-title-wrap';
  const modalTitle = document.createElement('h2');
  modalTitle.className = 'progress-modal-title';
  const modalSubtitle = document.createElement('p');
  modalSubtitle.className = 'progress-modal-subtitle';
  modalTitleWrap.appendChild(modalTitle);
  modalTitleWrap.appendChild(modalSubtitle);

  const modalCloseBtn = document.createElement('button');
  modalCloseBtn.type = 'button';
  modalCloseBtn.className = 'action-btn progress-modal-close';
  modalCloseBtn.setAttribute('data-testid', 'progress-close');

  modalHeader.appendChild(modalTitleWrap);
  modalHeader.appendChild(modalCloseBtn);

  const modalOverallBarWrap = document.createElement('div');
  modalOverallBarWrap.className = 'progress-overall-bar-wrap';
  const modalOverallBar = document.createElement('div');
  modalOverallBar.className = 'progress-overall-bar';
  modalOverallBarWrap.appendChild(modalOverallBar);

  const modalList = document.createElement('div');
  modalList.className = 'progress-modal-list';

  const modalFooter = document.createElement('div');
  modalFooter.className = 'progress-modal-footer';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'action-btn progress-reset-btn';
  resetBtn.setAttribute('data-testid', 'progress-reset-btn');

  const resetConfirmBox = document.createElement('div');
  resetConfirmBox.className = 'progress-reset-confirm';
  resetConfirmBox.hidden = true;

  const resetConfirmText = document.createElement('span');
  resetConfirmText.className = 'progress-reset-confirm-text';

  const resetConfirmActions = document.createElement('div');
  resetConfirmActions.className = 'progress-reset-confirm-actions';

  const resetCancelBtn = document.createElement('button');
  resetCancelBtn.type = 'button';
  resetCancelBtn.className = 'action-btn';
  resetCancelBtn.setAttribute('data-testid', 'progress-reset-cancel');

  const resetYesBtn = document.createElement('button');
  resetYesBtn.type = 'button';
  resetYesBtn.className = 'action-btn progress-reset-confirm-yes';
  resetYesBtn.setAttribute('data-testid', 'progress-reset-confirm');

  resetConfirmActions.appendChild(resetCancelBtn);
  resetConfirmActions.appendChild(resetYesBtn);
  resetConfirmBox.appendChild(resetConfirmText);
  resetConfirmBox.appendChild(resetConfirmActions);

  modalFooter.appendChild(resetBtn);
  modalFooter.appendChild(resetConfirmBox);

  modalDialog.appendChild(modalHeader);
  modalDialog.appendChild(modalOverallBarWrap);
  modalDialog.appendChild(modalList);
  modalDialog.appendChild(modalFooter);
  modalBackdrop.appendChild(modalDialog);

  // --- Toast Notification ---
  const toastEl = document.createElement('div');
  toastEl.className = 'app-toast';
  toastEl.setAttribute('data-testid', 'toast');
  toastEl.setAttribute('role', 'status');
  toastEl.setAttribute('aria-live', 'polite');
  toastEl.hidden = true;

  shell.appendChild(topbar);
  shell.appendChild(workspace);
  root.appendChild(shell);
  root.appendChild(modalBackdrop);
  root.appendChild(toastEl);

  // --- State & Lifecycle ---
  const uiHelpers = createChapterUIHelpers();
  let activeModule: ChapterModule | null = null;
  let activeInstance: ChapterInstance | null = null;
  let mountToken = 0;

  let activePresetId: string | null = null;
  let activeChallengeId: string | null = null;
  let lastValidation: ChallengeValidation | null = null;

  const challengeButtons = new Map<string, HTMLButtonElement>();
  const presetButtons = new Map<string, HTMLButtonElement>();

  let recordingSession: CanvasRecordingSession | null = null;
  let recordingRemainingSec = 4;
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let isTranslatingDom = false;

  const showToast = (message: string, tone: 'info' | 'success' | 'error' = 'info'): void => {
    if (toastTimer !== null) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastEl.textContent = message;
    toastEl.className = `app-toast is-visible is-${tone}`;
    toastEl.hidden = false;
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('is-visible');
      toastEl.hidden = true;
      toastTimer = null;
    }, 2600);
  };

  const applyTranslationsToDynamicHosts = (): void => {
    if (isTranslatingDom) return;
    isTranslatingDom = true;
    try {
      domTranslator.apply(controlsHost, locale);
      domTranslator.applyToAria(controlsHost, locale);
      domTranslator.apply(mathHost, locale);
      domTranslator.applyToAria(mathHost, locale);
    } finally {
      isTranslatingDom = false;
    }
  };

  // Observe dynamic updates in controlsHost & mathHost so EN stays synced across interactions
  if (typeof MutationObserver === 'function') {
    const observer = new MutationObserver(() => {
      if (locale === 'en' && !isTranslatingDom) {
        applyTranslationsToDynamicHosts();
      }
    });
    observer.observe(controlsHost, { childList: true, subtree: true });
    observer.observe(mathHost, { childList: true, subtree: true });
  }

  const syncThemeBtnLabel = (): void => {
    const copy = UI_COPY[locale];
    const isDark = theme === 'dark';
    themeBtn.textContent = isDark ? copy.themeToLight : copy.themeToDark;
    themeBtn.setAttribute(
      'aria-label',
      isDark ? copy.themeToLightAria : copy.themeToDarkAria
    );
  };

  const syncWebmBtnState = (): void => {
    const copy = UI_COPY[locale];
    const canvas = canvasHost.querySelector('canvas');
    const support = detectWebMRecordingSupport({ canvas });
    if (!support.supported) {
      webmBtn.hidden = true;
      webmBtn.classList.remove('is-recording');
      return;
    }
    webmBtn.hidden = false;
    const isRec = recordingSession?.isRecording() ?? false;
    webmBtn.classList.toggle('is-recording', isRec);
    webmBtn.setAttribute('aria-pressed', isRec ? 'true' : 'false');
    if (isRec) {
      webmBtn.textContent = `■ ${copy.exportWebmStopFmt(Math.max(1, recordingRemainingSec))}`;
      webmBtn.title = copy.exportWebmStopFmt(Math.max(1, recordingRemainingSec));
    } else {
      webmBtn.textContent = copy.exportWebm;
      webmBtn.title = copy.exportWebmTitle;
    }
  };

  const syncProgressIndicators = (): void => {
    const copy = UI_COPY[locale];
    const total = progressStore.getTotalProgress();
    progressBtn.textContent = `${total.completed} / ${total.total}`;
    progressBtn.title = copy.progressBadgeTitle;
    progressBtn.classList.toggle('is-complete', total.total > 0 && total.completed >= total.total);

    for (const ch of chapters) {
      const summary = progressStore.getChapterProgress(ch.id);
      const pill = navButtons.get(ch.id);
      const doneDot = navDoneDots.get(ch.id);
      const chCopy = getChapterCopy(ch, locale);
      if (pill) {
        pill.classList.toggle('is-complete', summary.allDone);
        pill.classList.toggle('is-partial', summary.completed > 0 && !summary.allDone);
        pill.title = `${ch.number}. ${chCopy.title} (${summary.completed}/${summary.total})`;
        if (summary.allDone) {
          pill.setAttribute('aria-label', `${ch.number}. ${chCopy.title} — ${copy.chapterDoneAria}`);
        } else {
          pill.setAttribute('aria-label', `${ch.number}. ${chCopy.title}`);
        }
      }
      if (doneDot) {
        doneDot.textContent = summary.allDone ? '✓' : '';
      }
    }

    if (activeModule) {
      const modSummary = progressStore.getChapterProgress(activeModule.id);
      for (const mc of activeModule.challenges) {
        const btn = challengeButtons.get(mc.id);
        if (!btn) continue;
        const done = progressStore.isCompleted(activeModule.id, mc.id);
        btn.classList.toggle('is-completed', done);
        const tag = btn.querySelector('.challenge-done-tag');
        if (tag) {
          tag.textContent = done ? `✓ ${copy.challengeCompletedTag}` : '';
          (tag as HTMLElement).hidden = !done;
        }
      }
      if (!activeChallengeId) {
        tabCountBadge.textContent = modSummary.allDone
          ? '✓'
          : `${modSummary.completed}/${modSummary.total}`;
        tabCountBadge.classList.toggle('is-passed', modSummary.allDone);
      }
    }
  };

  const renderProgressModal = (): void => {
    const copy = UI_COPY[locale];
    const total = progressStore.getTotalProgress();
    const pct = total.total > 0 ? Math.round((total.completed / total.total) * 100) : 0;

    modalTitle.textContent = copy.progressModalTitle;
    modalSubtitle.textContent = copy.progressModalSubtitleFmt(total.completed, total.total);
    modalCloseBtn.textContent = copy.progressClose;
    modalOverallBar.style.width = `${pct}%`;
    modalOverallBar.classList.toggle('is-complete', total.total > 0 && total.completed >= total.total);

    resetBtn.textContent = copy.progressReset;
    resetBtn.disabled = total.completed === 0;
    resetConfirmText.textContent = copy.progressResetConfirmPrompt;
    resetYesBtn.textContent = copy.progressResetConfirmYes;
    resetCancelBtn.textContent = copy.progressResetCancel;

    modalList.innerHTML = '';
    for (const ch of chapters) {
      const summary = progressStore.getChapterProgress(ch.id);
      const chCopy = getChapterCopy(ch, locale);
      const row = document.createElement('div');
      row.className = `progress-chapter-row${summary.allDone ? ' is-complete' : ''}`;
      row.dataset.progressChapter = ch.id;

      const rowMain = document.createElement('div');
      rowMain.className = 'progress-chapter-main';

      const info = document.createElement('div');
      info.className = 'progress-chapter-info';

      const titleLine = document.createElement('div');
      titleLine.className = 'progress-chapter-title';
      titleLine.textContent = `${ch.number}. ${chCopy.title}`;

      const countBadge = document.createElement('span');
      countBadge.className = `progress-chapter-count${summary.allDone ? ' is-complete' : ''}`;
      countBadge.textContent = summary.allDone
        ? `✓ ${summary.completed}/${summary.total}`
        : `${summary.completed}/${summary.total}`;

      info.appendChild(titleLine);
      info.appendChild(countBadge);

      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = 'action-btn progress-jump-btn';
      jumpBtn.textContent = copy.progressJump;
      jumpBtn.addEventListener('click', () => {
        closeProgressModal();
        const targetHash = `#${ch.id}`;
        if (window.location.hash !== targetHash) {
          window.location.hash = targetHash;
        }
        mountChapter(ch);
        setInspectorTab('challenges');
      });

      rowMain.appendChild(info);
      rowMain.appendChild(jumpBtn);

      const chBarWrap = document.createElement('div');
      chBarWrap.className = 'progress-chapter-bar-wrap';
      const chBar = document.createElement('div');
      chBar.className = `progress-chapter-bar${summary.allDone ? ' is-complete' : ''}`;
      chBar.style.width = `${summary.total > 0 ? Math.round((summary.completed / summary.total) * 100) : 0}%`;
      chBarWrap.appendChild(chBar);

      const dotsRow = document.createElement('div');
      dotsRow.className = 'progress-challenge-dots';
      for (const mc of chCopy.challenges ? ch.challenges : []) {
        const mcCopy = chCopy.challenges[mc.id];
        const done = progressStore.isCompleted(ch.id, mc.id);
        const chip = document.createElement('span');
        chip.className = `progress-challenge-chip${done ? ' is-done' : ''}`;
        chip.textContent = `${done ? '✓ ' : ''}${mcCopy?.title ?? mc.title}`;
        dotsRow.appendChild(chip);
      }

      row.appendChild(rowMain);
      row.appendChild(chBarWrap);
      row.appendChild(dotsRow);
      modalList.appendChild(row);
    }
  };

  const openProgressModal = (): void => {
    resetBtn.hidden = false;
    resetConfirmBox.hidden = true;
    renderProgressModal();
    modalBackdrop.hidden = false;
    progressBtn.setAttribute('aria-expanded', 'true');
  };

  const closeProgressModal = (): void => {
    modalBackdrop.hidden = true;
    resetBtn.hidden = false;
    resetConfirmBox.hidden = true;
    progressBtn.setAttribute('aria-expanded', 'false');
  };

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

  for (const id of tabIds) {
    tabButtons.get(id)?.addEventListener('click', () => {
      setInspectorTab(id);
    });
  }
  setInspectorTab('intuition');

  const renderIntuitionCard = (mod: ChapterModule): void => {
    const chCopy = getChapterCopy(mod, locale);
    const info = chCopy.intuition;
    const formula = mod.intuition?.formula;
    if (!info) {
      intuitionHero.hidden = true;
      keyPointsSection.hidden = true;
      return;
    }
    intuitionHero.hidden = false;
    intuitionHeadline.textContent = info.headline;
    if (formula) {
      intuitionFormula.hidden = false;
      intuitionFormula.innerHTML = mathToHtml(formula, true);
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
    const copy = UI_COPY[locale];
    const chCopy = getChapterCopy(mod, locale);

    activeChallengeId = challengeId;
    lastValidation = validation;

    for (const [id, btn] of challengeButtons) {
      const isAct = id === challengeId;
      btn.classList.toggle('is-active', isAct);
      btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
    }

    const activeChallenge =
      challengeId && chCopy.challenges[challengeId]
        ? chCopy.challenges[challengeId]
        : null;

    if (!activeChallenge) {
      challengeExitBtn.hidden = true;
      challengeBody.classList.add('is-idle');
      challengePrompt.textContent = copy.challengeIdlePrompt;
      challengeHintDetails.hidden = true;
      challengeHintDetails.open = false;
      challengeProgressWrap.hidden = true;
      challengeFeedbackRow.hidden = true;
      challengeBadge.className = 'challenge-badge';
      challengeBadge.textContent = '';
      challengeFeedbackText.textContent = '';
      challengeProgressBar.style.width = '0%';
      syncProgressIndicators();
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
      syncProgressIndicators();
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
    challengeBadge.textContent = validation.passed
      ? copy.challengeBadgePassed
      : copy.challengeBadgePending;
    challengeFeedbackText.textContent = validation.feedback;
    domTranslator.apply(challengeFeedbackText, locale);

    if (validation.passed && challengeId) {
      const newlyCompleted = progressStore.markCompleted(mod.id, challengeId);
      if (newlyCompleted) {
        showToast(copy.toastChallengePassedFmt(activeChallenge.title), 'success');
      }
      if (!modalBackdrop.hidden) {
        renderProgressModal();
      }
    }

    tabCountBadge.textContent = validation.passed ? '✓' : '●';
    tabCountBadge.classList.toggle('is-passed', validation.passed);
    syncProgressIndicators();
  };

  const renderChapterStaticCopy = (mod: ChapterModule): void => {
    const copy = UI_COPY[locale];
    const chCopy = getChapterCopy(mod, locale);

    headerBadge.textContent = copy.chBadgeFmt(mod.number);
    headerTitle.textContent = chCopy.title;
    headerSubtitle.textContent = chCopy.subtitle;
    renderIntuitionCard(mod);

    // Refresh presets text while preserving active selection
    const activePreset =
      (activePresetId ? chCopy.presets[activePresetId] : undefined) ??
      (mod.presets[0] ? chCopy.presets[mod.presets[0].id] : undefined);
    presetDesc.textContent = activePreset?.description ?? '';
    for (const preset of mod.presets) {
      const pCopy = chCopy.presets[preset.id];
      const btn = presetButtons.get(preset.id);
      if (btn && pCopy) {
        btn.textContent = pCopy.label;
        btn.title = pCopy.description;
      }
    }

    // Refresh challenge buttons text
    for (const mc of mod.challenges) {
      const mcCopy = chCopy.challenges[mc.id];
      const btn = challengeButtons.get(mc.id);
      if (!btn || !mcCopy) continue;
      const titleSpan = btn.querySelector('.challenge-tab-title');
      if (titleSpan) titleSpan.textContent = mcCopy.title;
    }

    renderChallengeStatus(mod, activeChallengeId, lastValidation);
  };

  const applyLocaleCopy = (): void => {
    const copy = UI_COPY[locale];
    document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';

    brandTitle.textContent = copy.brandTitle;
    nav.setAttribute('aria-label', copy.chapterNavAria);

    localeZhSpan.classList.toggle('is-active', locale === 'zh');
    localeEnSpan.classList.toggle('is-active', locale === 'en');
    localeBtn.title = copy.localeToggleTitle;
    localeBtn.setAttribute('aria-label', copy.localeToggleTitle);

    copyLinkBtn.textContent = copy.copyLink;
    copyLinkBtn.title = copy.copyLinkTitle;
    exportBtn.textContent = copy.exportPng;
    exportBtn.title = copy.exportPngTitle;

    syncThemeBtnLabel();
    syncWebmBtnState();

    canvasHint.textContent = copy.canvasHint;
    playDemoBtn.textContent = copy.playDemo;
    tabBar.setAttribute('aria-label', copy.inspectorAria);
    tabLabels.get('intuition')!.textContent = copy.tabIntuition;
    tabLabels.get('controls')!.textContent = copy.tabControls;
    tabLabels.get('challenges')!.textContent = copy.tabChallenges;

    mathLabel.textContent = copy.mathSectionLabel;
    keyPointsLabel.textContent = copy.keyPointsSectionLabel;
    challengesHintTitle.textContent = copy.challengesHintTitle;
    challengeExitBtn.textContent = copy.challengeExit;
    challengeHintSummary.textContent = copy.challengeHintSummary;

    for (const ch of chapters) {
      const chCopy = getChapterCopy(ch, locale);
      const nameSpan = navNames.get(ch.id);
      if (nameSpan) {
        nameSpan.textContent = chCopy.shortTitle;
      }
    }

    if (activeModule) {
      renderChapterStaticCopy(activeModule);
      activeInstance?.setLocale?.(locale);
    }

    applyTranslationsToDynamicHosts();
    syncProgressIndicators();

    if (!modalBackdrop.hidden) {
      renderProgressModal();
    }
  };

  const cancelActiveRecording = (showNotice = false): void => {
    if (!recordingSession) return;
    const wasActive = recordingSession.isRecording();
    recordingSession.cancel();
    recordingSession = null;
    syncWebmBtnState();
    if (wasActive && showNotice) {
      showToast(UI_COPY[locale].toastWebmCancelled, 'info');
    }
  };

  const mountChapter = (
    mod: ChapterModule,
    initialShareState: Record<string, unknown> | null = null
  ): void => {
    if (activeModule?.id === mod.id && activeInstance) {
      if (initialShareState) {
        activeInstance.applyShareState?.(initialShareState);
        applyTranslationsToDynamicHosts();
        syncWebmBtnState();
      }
      return;
    }

    cancelActiveRecording(true);

    mountToken += 1;
    const token = mountToken;

    if (activeInstance) {
      activeInstance.destroy();
      activeInstance = null;
    }

    activeModule = mod;
    activeChallengeId = null;
    lastValidation = null;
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

    const chCopy = getChapterCopy(mod, locale);
    activePresetId = mod.presets[0]?.id ?? null;

    // Build preset bar in Stage Dock
    presetList.innerHTML = '';
    presetButtons.clear();
    for (const [idx, preset] of mod.presets.entries()) {
      const pCopy = chCopy.presets[preset.id] ?? preset;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `preset-btn${idx === 0 ? ' is-active' : ''}`;
      btn.dataset.presetId = preset.id;
      btn.title = pCopy.description;
      btn.textContent = pCopy.label;
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.addEventListener('click', () => {
        activePresetId = preset.id;
        for (const [pid, pbtn] of presetButtons) {
          const active = pid === preset.id;
          pbtn.classList.toggle('is-active', active);
          pbtn.setAttribute('aria-pressed', active ? 'true' : 'false');
        }
        const curCopy = getChapterCopy(mod, locale);
        presetDesc.textContent = curCopy.presets[preset.id]?.description ?? preset.description;
        activeInstance?.applyPreset(preset.id);
        applyTranslationsToDynamicHosts();
        syncWebmBtnState();
      });
      presetButtons.set(preset.id, btn);
      presetList.appendChild(btn);
    }

    // Build challenge tabs
    challengeTabs.innerHTML = '';
    challengeButtons.clear();
    for (const mc of mod.challenges) {
      const mcCopy = chCopy.challenges[mc.id] ?? mc;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'challenge-tab-btn';
      btn.dataset.challengeId = mc.id;
      btn.setAttribute('aria-pressed', 'false');

      const titleSpan = document.createElement('span');
      titleSpan.className = 'challenge-tab-title';
      titleSpan.textContent = mcCopy.title;

      const doneTag = document.createElement('span');
      doneTag.className = 'challenge-done-tag';
      doneTag.hidden = true;

      btn.appendChild(titleSpan);
      btn.appendChild(doneTag);

      btn.addEventListener('click', () => {
        if (!activeInstance) return;
        if (activeChallengeId === mc.id) {
          activeInstance.startChallenge(null);
        } else {
          challengeHintDetails.open = false;
          activeInstance.startChallenge(mc.id);
        }
        applyTranslationsToDynamicHosts();
      });
      challengeButtons.set(mc.id, btn);
      challengeTabs.appendChild(btn);
    }

    setInspectorTab('intuition');

    // Mount chapter instance
    activeInstance = mod.mount({
      canvasHost,
      controlsHost,
      mathHost,
      theme,
      locale,
      ui: uiHelpers,
      onChallengeUpdate(status) {
        if (token !== mountToken) return;
        renderChallengeStatus(mod, status.activeChallengeId, status.validation);
      },
    });

    if (initialShareState) {
      activeInstance.applyShareState?.(initialShareState);
    }

    renderChapterStaticCopy(mod);
    applyTranslationsToDynamicHosts();
    syncProgressIndicators();
    syncWebmBtnState();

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

  progressBtn.addEventListener('click', () => {
    if (modalBackdrop.hidden) {
      openProgressModal();
    } else {
      closeProgressModal();
    }
  });

  modalCloseBtn.addEventListener('click', () => {
    closeProgressModal();
  });

  modalBackdrop.addEventListener('click', (e) => {
    if (e.target === modalBackdrop) {
      closeProgressModal();
    }
  });

  resetBtn.addEventListener('click', () => {
    resetBtn.hidden = true;
    resetConfirmBox.hidden = false;
  });

  resetCancelBtn.addEventListener('click', () => {
    resetConfirmBox.hidden = true;
    resetBtn.hidden = false;
  });

  resetYesBtn.addEventListener('click', () => {
    progressStore.resetAll();
    resetConfirmBox.hidden = true;
    resetBtn.hidden = false;
    syncProgressIndicators();
    renderProgressModal();
    showToast(UI_COPY[locale].toastProgressReset, 'info');
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modalBackdrop.hidden) {
      closeProgressModal();
    }
  });

  localeBtn.addEventListener('click', () => {
    locale = locale === 'zh' ? 'en' : 'zh';
    saveLocale(locale);
    applyLocaleCopy();
  });

  themeBtn.addEventListener('click', () => {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    syncMetaThemeColor(theme);
    saveTheme(theme);
    syncThemeBtnLabel();
    activeInstance?.setTheme(theme);
  });

  copyLinkBtn.addEventListener('click', async () => {
    if (!activeModule || !activeInstance) return;
    const shareState = activeInstance.getShareState?.() ?? null;
    const nextHash = buildShareHash(activeModule.id, shareState);
    try {
      window.history.replaceState(null, '', nextHash);
    } catch {
      // Ignore in restricted history contexts
    }
    const url = buildShareUrl(window.location.href, activeModule.id, shareState);
    const copied = await copyTextToClipboard(url);
    showToast(
      copied ? UI_COPY[locale].toastLinkCopied : UI_COPY[locale].toastLinkFallback,
      copied ? 'success' : 'info'
    );
  });

  exportBtn.addEventListener('click', () => {
    if (!activeModule || !activeInstance) return;
    activeInstance.exportPNG(`linear-algebra-${activeModule.id}.png`);
  });

  webmBtn.addEventListener('click', () => {
    if (!activeModule || !activeInstance) return;
    if (recordingSession?.isRecording()) {
      recordingSession.stop();
      return;
    }

    const canvas = canvasHost.querySelector('canvas');
    const support = detectWebMRecordingSupport({ canvas });
    if (!support.supported || !canvas) {
      syncWebmBtnState();
      showToast(UI_COPY[locale].toastWebmUnsupported, 'error');
      return;
    }

    recordingRemainingSec = 4;
    activeInstance.playDemo?.();

    const session = recordCanvasToWebM({
      canvas,
      filename: `linear-algebra-${activeModule.id}.webm`,
      durationMs: 4000,
      fps: 30,
      onTick(remainingMs) {
        recordingRemainingSec = Math.max(1, Math.ceil(remainingMs / 1000));
        syncWebmBtnState();
      },
      onComplete(info) {
        recordingSession = null;
        syncWebmBtnState();
        showToast(
          info.stoppedEarly
            ? UI_COPY[locale].toastWebmStopped
            : UI_COPY[locale].toastWebmDone,
          'success'
        );
      },
      onError() {
        recordingSession = null;
        syncWebmBtnState();
        showToast(UI_COPY[locale].toastWebmError, 'error');
      },
    });

    recordingSession = session;
    syncWebmBtnState();
    showToast(UI_COPY[locale].toastWebmStarted, 'info');
  });

  window.addEventListener('hashchange', () => {
    const parsed = parseLocationHash(window.location.hash, chapterIds);
    const target =
      chapters.find((c) => c.id === parsed.chapterId) ?? chapters[0];
    if (target) {
      mountChapter(target, parsed.state);
    }
  });

  window.addEventListener('resize', () => {
    activeInstance?.resize();
  });

  // Initial copy + mount with optional deep link state
  applyLocaleCopy();

  const initialParsed = parseShareFromLocation(
    window.location.search,
    window.location.hash,
    chapterIds
  );
  const initial =
    chapters.find((c) => c.id === initialParsed.chapterId) ?? chapters[0];

  if (initial) {
    if (!window.location.hash) {
      try {
        window.history.replaceState(
          null,
          '',
          buildShareHash(initial.id, initialParsed.state)
        );
      } catch {
        // Ignore in restricted history contexts
      }
    }
    mountChapter(initial, initialParsed.state);
  }
}
