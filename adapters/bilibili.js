// adapters/bilibili.js
// Site adapter for Bilibili video pages.
// Registers itself into window.__resolutionAdapters; content.js picks whichever
// registered adapter claims the current URL and re-picks on route changes.

(function () {
  const ID = 'bilibili';
  const TOGGLE_KEY = 'enableBilibili';
  const PLATFORM_MSG_KEY = 'platformBilibili';
  const { runWithRetry, t, defer, guard } = window.__resolutionRetry;

  // Bumped by teardown() so in-flight retries and deferred clicks stop once
  // the page is handed to another adapter.
  let session = 0;
  let playerObserver = null;

  function matches(loc) {
    return loc.host === 'www.bilibili.com'
      && loc.pathname.startsWith('/video/');
  }

  function selectHighestQuality(config) {
    const qualityBtn = document.querySelector('.bpx-player-ctrl-quality');
    if (!qualityBtn) {
      console.log(t('qualityBtnNotFound'));
      return false;
    }
    const qualityMenu = document.querySelector('.bpx-player-ctrl-quality-menu');
    if (!qualityMenu) {
      console.log(t('qualityMenuNotFound'));
      return false;
    }
    const menuItems = qualityMenu.querySelectorAll('.bpx-player-ctrl-quality-menu-item');
    if (menuItems.length === 0) {
      console.log(t('qualityOptionsNotFound'));
      return false;
    }

    const activeItem = qualityMenu.querySelector('.bpx-state-active');
    const currentValue = activeItem ? parseInt(activeItem.getAttribute('data-value')) : 0;

    let targetItem = null;
    let highestValue = -1;
    for (const item of menuItems) {
      const value = parseInt(item.getAttribute('data-value'));
      const hasVipBadge = item.querySelector('.bpx-player-ctrl-quality-badge-bigvip');
      if (value === 0) continue;
      if (!config.enableVipQuality && hasVipBadge) continue;
      if (value > highestValue) {
        highestValue = value;
        targetItem = item;
      }
    }

    if (!targetItem) {
      console.log(t('noSuitableQuality'));
      return false;
    }

    if (highestValue === currentValue) {
      const txt = targetItem.querySelector('.bpx-player-ctrl-quality-text');
      console.log(t('alreadyHighestQuality') + ':', txt?.innerText);
      return true;
    }

    const mine = session;
    qualityBtn.dispatchEvent(new MouseEvent('mouseenter', { view: window, bubbles: true, cancelable: true }));
    defer(() => {
      if (mine !== session) return;
      targetItem.click();
      const txt = targetItem.querySelector('.bpx-player-ctrl-quality-text');
      console.log(t('switchedToQuality') + ':', txt?.innerText);
      qualityBtn.dispatchEvent(new MouseEvent('mouseleave', { view: window, bubbles: true, cancelable: true }));
    }, 100);
    return true;
  }

  let currentConfig = null;

  function waitAndSelect() {
    const mine = session;
    runWithRetry(() => {
      const player = document.querySelector('.bpx-player-container');
      const qualityBtn = document.querySelector('.bpx-player-ctrl-quality');
      const qualityMenu = document.querySelector('.bpx-player-ctrl-quality-menu');
      if (!(player && qualityBtn && qualityMenu)) return false;
      // Player present — do a short settle, then attempt selection.
      defer(() => { if (mine === session) selectHighestQuality(currentConfig); }, 1000);
      return true;
    }, {
      intervalMs: 1000,
      maxRetries: 10,
      isActive: () => mine === session,
      onRetry: (n, max, ms) => console.log(
        t('playerNotReadyRetry', [String(ms), String(n), String(max)])
      ),
      onTimeout: () => console.log(t('playerLoadTimeout'))
    });
  }

  function init(config) {
    currentConfig = config;
    console.log(t('configLoaded') + ':', config);

    waitAndSelect();

    const mine = session;
    playerObserver = new MutationObserver(guard((mutations) => {
      for (const m of mutations) {
        if (m.type !== 'childList') continue;
        for (const node of m.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          if (node.classList && (
            node.classList.contains('bpx-player-container')
            || (node.querySelector && node.querySelector('.bpx-player-container'))
          )) {
            console.log(t('playerDetected'));
            defer(() => { if (mine === session) waitAndSelect(); }, 1000);
            return;
          }
        }
      }
    }));
    playerObserver.observe(document.body, { childList: true, subtree: true });
  }

  // Same adapter, new video (/video/BVxxx → /video/BVyyy).
  function onRouteChange() {
    const mine = session;
    defer(() => { if (mine === session) waitAndSelect(); }, 2000);
  }

  function teardown() {
    session++;
    if (playerObserver) {
      playerObserver.disconnect();
      playerObserver = null;
    }
  }

  function onConfigChange(newConfig) {
    currentConfig = { ...currentConfig, ...newConfig };
    console.log(t('configUpdated') + ':', currentConfig);
    waitAndSelect();
  }

  function selectHighest() {
    waitAndSelect();
  }

  (window.__resolutionAdapters = window.__resolutionAdapters || []).push({
    id: ID,
    toggleKey: TOGGLE_KEY,
    platformMessageKey: PLATFORM_MSG_KEY,
    matches,
    init,
    teardown,
    onRouteChange,
    selectHighest,
    onConfigChange
  });
})();
