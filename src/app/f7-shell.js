// Framework7 9.4.0 (iOS 26 Liquid Glass) runtime shell + touch-tracking dock bridge.
// Keeps existing business logic, DOM ID contracts, and E2E selectors 100% intact.
import Framework7 from 'framework7/lite';
import Sheet from 'framework7/components/sheet';
import Panel from 'framework7/components/panel';
import Dialog from 'framework7/components/dialog';
import Toast from 'framework7/components/toast';
import Popover from 'framework7/components/popover';
import Tabs from 'framework7/components/tabs';
import Toggle from 'framework7/components/toggle';
import Range from 'framework7/components/range';
import { logSwallowed } from './util.js';
import { setMobileSettings } from './settings-view.js';

let f7Instance = null;

/** Sync Framework7 `.ios` / `.dark` root classes with `html[data-theme]`. */
export function syncF7Theme() {
  try {
    const root = document.documentElement;
    if (!root) return;
    root.classList.add('ios');
    const isDark = root.dataset.theme === 'dark';
    root.classList.toggle('dark', isDark);
    if (f7Instance && typeof f7Instance.setDarkMode === 'function') {
      f7Instance.setDarkMode(isDark);
    }
  } catch (e) {
    logSwallowed('syncF7Theme', e);
  }
}

/** Sync desktop currency pill label with mobile currency button text. */
function syncDesktopCurrencyLabel() {
  const mob = document.getElementById('msCurrencyBtn');
  const desk = document.getElementById('desktopCurBtn');
  if (!mob || !desk) return;
  const copy = () => { desk.textContent = mob.textContent || 'USD'; };
  copy();
  new MutationObserver(copy).observe(mob, { childList: true, characterData: true, subtree: true });
}

/**
 * iOS 26 Floating Liquid Glass Capsule Tab Bar highlight:
 * - Renders a translucent glass pill behind the active `.bb-btn`.
 * - Tracks finger slides across `#bottomBar` with specular refraction scale on press.
 */
function bindLiquidTabBar() {
  const bar = document.getElementById('bottomBar');
  if (!bar || bar.dataset.liquidReady) return;
  bar.dataset.liquidReady = '1';

  const thumb = document.createElement('span');
  thumb.className = 'bb-glass-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  bar.insertBefore(thumb, bar.firstChild);

  const buttons = () => Array.from(bar.querySelectorAll('.bb-btn'));
  let cachedMetrics = new Map();
  let lastPositioned = null;

  function measureMetrics() {
    cachedMetrics = new Map();
    const barRect = bar.getBoundingClientRect();
    if (!barRect.width) return;
    buttons().forEach((btn) => {
      const r = btn.getBoundingClientRect();
      if (r.width) {
        cachedMetrics.set(btn, {
          left: Math.round(r.left - barRect.left - 6),
          width: Math.round(r.width),
          clientLeft: r.left,
          clientRight: r.right,
        });
      }
    });
  }

  function positionThumb(targetBtn, instant) {
    const active = targetBtn || bar.querySelector('.bb-btn.active') || buttons()[0];
    if (!active) return;
    if (!cachedMetrics.has(active)) measureMetrics();
    const m = cachedMetrics.get(active);
    if (!m) return;
    if (!instant && lastPositioned === active) return;
    lastPositioned = active;
    if (instant) thumb.style.transition = 'none';
    thumb.style.width = m.width + 'px';
    thumb.style.transform = 'translate3d(' + m.left + 'px, 0, 0)';
    if (instant) {
      void thumb.offsetWidth;
      thumb.style.transition = '';
    }
  }

  let dragging = false;
  let startBtn = null;
  let hoveredBtn = null;
  let draggedToOther = false;

  function buttonAtX(clientX) {
    if (!cachedMetrics.size) measureMetrics();
    for (const [btn, m] of cachedMetrics.entries()) {
      if (clientX >= m.clientLeft - 4 && clientX <= m.clientRight + 4) return btn;
    }
    return null;
  }

  bar.addEventListener('pointerdown', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('.bb-btn') : null;
    if (!btn) return;
    dragging = true;
    startBtn = btn;
    hoveredBtn = btn;
    draggedToOther = false;
    thumb.classList.add('is-pressing');
    positionThumb(btn, false);
  }, { passive: true });

  bar.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const hit = buttonAtX(e.clientX);
    if (hit && hit !== hoveredBtn) {
      hoveredBtn = hit;
      if (hit !== startBtn) draggedToOther = true;
      positionThumb(hit, false);
    }
  }, { passive: true });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    thumb.classList.remove('is-pressing');
    const target = hoveredBtn;
    const shouldClick = draggedToOther && target && !target.classList.contains('active');
    startBtn = null;
    hoveredBtn = null;
    draggedToOther = false;
    if (shouldClick) {
      target.click();
    } else if (!target || target.classList.contains('active')) {
      positionThumb(null, false);
    }
  };

  window.addEventListener('pointerup', endDrag, { passive: true });
  window.addEventListener('pointercancel', endDrag, { passive: true });

  const mo = new MutationObserver(() => {
    lastPositioned = null;
    positionThumb(null, false);
  });
  buttons().forEach((b) => mo.observe(b, { attributes: true, attributeFilter: ['class'] }));
  window.addEventListener('resize', () => {
    measureMetrics();
    lastPositioned = null;
    positionThumb(null, true);
  }, { passive: true });

  requestAnimationFrame(() => {
    measureMetrics();
    positionThumb(null, true);
  });
}

/** Bind scroll state class directly on #mobHamburger (zero <html> cascade recalc) & desktop settings drawer button. */
function bindShellEnhancements() {
  const ham = document.getElementById('mobHamburger');
  let isScrolled = false;
  const onScroll = () => {
    const next = window.scrollY > 18;
    if (next === isScrolled) return;
    isScrolled = next;
    if (ham) ham.classList.toggle('is-scrolled', next);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const deskSettings = document.getElementById('desktopSettingsBtn');
  if (deskSettings) {
    deskSettings.addEventListener('click', () => {
      const sb = document.querySelector('.sidebar');
      if (window.innerWidth >= 1024 && sb) {
        if (sb.classList.contains('collapsed')) {
          const t = document.getElementById('sidebarToggle');
          if (t) t.click();
        }
        const sec = sb.querySelector('.sb-section.sb-settings');
        if (sec && typeof sec.scrollIntoView === 'function') {
          sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        return;
      }
      setMobileSettings(!(sb && sb.classList.contains('open')));
    });
  }

  syncDesktopCurrencyLabel();
}

/** Boot Framework7 9.4.0 iOS 26 core + modular UI components safely. */
export function initF7Shell() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (f7Instance) return f7Instance;

  syncF7Theme();

  try {
    Framework7.use([Sheet, Panel, Dialog, Toast, Popover, Tabs, Toggle, Range]);
    f7Instance = new Framework7({
      el: document.documentElement,
      name: 'My Portfolio',
      theme: 'ios',
      darkMode: document.documentElement.dataset.theme === 'dark',
      touch: {
        activeState: false,
        tapHold: false,
        iosTouchRipple: false,
        mdTouchRipple: false,
        fastClicks: false,
        disableContextMenu: false,
      },
      sheet: {
        swipeToClose: true,
        backdrop: true,
      },
      panel: {
        swipe: false,
      },
    });
    window.__f7App = f7Instance;
  } catch (e) {
    logSwallowed('initF7Shell', e);
  }

  // Watch html[data-theme] so any theme mutation (even from E2E tests) syncs F7 dark class
  try {
    new MutationObserver(syncF7Theme).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
  } catch (e) {
    logSwallowed('syncF7ThemeObserver', e);
  }

  bindLiquidTabBar();
  bindShellEnhancements();
  return f7Instance;
}
