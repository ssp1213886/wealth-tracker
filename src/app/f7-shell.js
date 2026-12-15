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

  function positionThumb(targetBtn, instant) {
    const active = targetBtn || bar.querySelector('.bb-btn.active') || buttons()[0];
    if (!active) return;
    const barRect = bar.getBoundingClientRect();
    const btnRect = active.getBoundingClientRect();
    if (!barRect.width || !btnRect.width) return;
    const left = btnRect.left - barRect.left - 6;
    if (instant) thumb.style.transition = 'none';
    thumb.style.width = Math.round(btnRect.width) + 'px';
    thumb.style.transform = 'translate3d(' + Math.round(left) + 'px, 0, 0)';
    if (instant) {
      void thumb.offsetWidth;
      thumb.style.transition = '';
    }
  }

  let dragging = false;
  let hoveredBtn = null;

  function buttonAtX(clientX) {
    return buttons().find((btn) => {
      const r = btn.getBoundingClientRect();
      return clientX >= r.left - 4 && clientX <= r.right + 4;
    }) || null;
  }

  bar.addEventListener('pointerdown', (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('.bb-btn') : null;
    if (!btn) return;
    dragging = true;
    hoveredBtn = btn;
    thumb.classList.add('is-pressing');
    positionThumb(btn, false);
  }, { passive: true });

  bar.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const hit = buttonAtX(e.clientX);
    if (hit && hit !== hoveredBtn) {
      hoveredBtn = hit;
      positionThumb(hit, false);
    }
  }, { passive: true });

  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    thumb.classList.remove('is-pressing');
    const target = hoveredBtn;
    hoveredBtn = null;
    if (target && !target.classList.contains('active')) {
      target.click();
    } else {
      positionThumb(null, false);
    }
  };

  window.addEventListener('pointerup', endDrag, { passive: true });
  window.addEventListener('pointercancel', endDrag, { passive: true });

  const mo = new MutationObserver(() => positionThumb(null, false));
  buttons().forEach((b) => mo.observe(b, { attributes: true, attributeFilter: ['class'] }));
  window.addEventListener('resize', () => positionThumb(null, true), { passive: true });

  requestAnimationFrame(() => positionThumb(null, true));
}

/** Bind scroll state class for iOS translucent header feel & desktop settings drawer button. */
function bindShellEnhancements() {
  const onScroll = () => {
    document.documentElement.classList.toggle('wt-scrolled', window.scrollY > 18);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const deskSettings = document.getElementById('desktopSettingsBtn');
  if (deskSettings) {
    deskSettings.addEventListener('click', () => {
      const sb = document.querySelector('.sidebar');
      setMobileSettings(!(sb && sb.classList.contains('open')));
    });
  }

  // Keep desktop #sidebarToggle aligned when toggled on wide screens
  const sbToggle = document.getElementById('sidebarToggle');
  if (sbToggle) {
    sbToggle.addEventListener('click', () => {
      const sb = document.querySelector('.sidebar');
      if (sb) setMobileSettings(!sb.classList.contains('open'));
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
        activeState: true,
        iosTouchRipple: false,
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
