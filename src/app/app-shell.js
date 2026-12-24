// Native iOS 26 Liquid Glass shell + touch-tracking dock + desktop settings modal.
// v538: removed unused Framework7 runtime (-279KB JS / -209KB CSS); v542: renamed from f7-shell.js.
import { logSwallowed } from './util.js';
import { setMobileSettings } from './settings-view.js';

let shellReady = false;

/** Sync `.ios` / `.dark` root classes with `html[data-theme]`. */
export function syncAppTheme() {
  try {
    const root = document.documentElement;
    if (!root) return;
    root.classList.add('ios');
    const isDark = root.dataset.theme === 'dark';
    root.classList.toggle('dark', isDark);
  } catch (e) {
    logSwallowed('syncAppTheme', e);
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

  window.__syncLiquidTabThumb = (btn) => {
    positionThumb(btn || null, false);
  };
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

/** Bind scroll state class directly on #mobHamburger & desktop settings modal. */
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

  function syncDesktopHealthPlacement() {
    const health = document.querySelector('.sb-section.sb-sync-summary');
    if (!health) return;
    if (window.innerWidth >= 801) {
      const syncSec = document.getElementById('settingsSync');
      if (syncSec && health.parentElement !== syncSec) {
        syncSec.appendChild(health);
      }
    } else {
      const sb = document.querySelector('.sidebar');
      const entry = document.getElementById('sbSettingsEntry');
      if (sb && health.parentElement !== sb) {
        if (entry && entry.parentElement === sb) sb.insertBefore(health, entry);
        else sb.appendChild(health);
      }
    }
  }

  function openDesktopSettingsModal() {
    const sec = document.querySelector('.sb-section.sb-settings');
    if (!sec) return;
    syncDesktopHealthPlacement();
    let ov = document.getElementById('sbSettingsOverlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'sb-overlay';
      ov.id = 'sbSettingsOverlay';
      document.body.appendChild(ov);
    }
    const closeModal = () => {
      sec.classList.remove('open');
      ov.classList.remove('show');
      const sb = document.querySelector('.sidebar');
      if (sb && sec.parentElement !== sb && window.innerWidth >= 801) sb.appendChild(sec);
    };
    if (!ov.dataset.deskBound) {
      ov.dataset.deskBound = '1';
      ov.addEventListener('click', () => {
        if (window.innerWidth >= 801) closeModal();
      });
    }
    const isOpen = sec.classList.contains('open');
    if (isOpen) {
      closeModal();
      return;
    }
    if (sec.parentElement !== document.body) document.body.appendChild(sec);
    sec.classList.add('open');
    ov.classList.add('show');
    if (!sec.querySelector('.settings-panel.is-current') && typeof window.openAdvancedSettings === 'function') {
      window.openAdvancedSettings('account');
    }
    const headTitle = sec.querySelector('.sb-panel-head span');
    if (headTitle) headTitle.textContent = '系统设置';
  }

  const deskSettings = document.getElementById('desktopSettingsBtn');
  if (deskSettings) {
    deskSettings.addEventListener('click', () => {
      if (window.innerWidth >= 801) {
        openDesktopSettingsModal();
        return;
      }
      const sb = document.querySelector('.sidebar');
      setMobileSettings(!(sb && sb.classList.contains('open')));
    });
  }

  const sbDeskSettings = document.getElementById('sbDesktopSettingsBtn');
  if (sbDeskSettings) {
    sbDeskSettings.addEventListener('click', openDesktopSettingsModal);
  }

  const sbDeskClose = document.getElementById('sbDesktopSettingsClose');
  if (sbDeskClose) {
    sbDeskClose.addEventListener('click', () => {
      const sec = document.querySelector('.sb-section.sb-settings');
      const ov = document.getElementById('sbSettingsOverlay');
      if (sec) sec.classList.remove('open');
      if (ov) ov.classList.remove('show');
      const sb = document.querySelector('.sidebar');
      if (sec && sb && sec.parentElement !== sb && window.innerWidth >= 801) sb.appendChild(sec);
    });
  }

  syncDesktopHealthPlacement();
  window.addEventListener('resize', syncDesktopHealthPlacement, { passive: true });

  syncDesktopCurrencyLabel();
}

/** Boot native iOS 26 Liquid Glass shell safely. */
export function initAppShell() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  if (shellReady) return true;
  shellReady = true;

  syncAppTheme();

  try {
    new MutationObserver(syncAppTheme).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
  } catch (e) {
    logSwallowed('syncAppThemeObserver', e);
  }

  bindLiquidTabBar();
  bindShellEnhancements();
  return true;
}
