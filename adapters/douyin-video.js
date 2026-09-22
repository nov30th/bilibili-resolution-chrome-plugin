// adapters/douyin-video.js
// Site adapter for Douyin video pages (www.douyin.com).
// Lenient mode: applies to every xgplayer instance found on the page, but
// stands down on /root/live/<roomId> — those are live rooms rendered inside
// the same SPA and belong to adapters/douyin-live.js.

(function () {
  const ID = 'douyinVideo';
  const TOGGLE_KEY = 'enableDouyinVideo';
  const PLATFORM_MSG_KEY = 'platformDouyinVideo';
  const { runWithRetry, t, defer, guard } = window.__resolutionRetry;

  // Bumped by teardown() — see the same note in adapters/douyin-live.js.
  let session = 0;
  let playerObserver = null;

  function matches(loc) {
    return window.__douyinUrl.isDouyinVideo(loc);
  }

  function selectForOne(settingEl) {
    // Douyin's xgplayer renders quality items in priority order — highest
    // tier first, "智能" (auto) last. So we just take the first .item that
    // isn't an auto entry.
    const items = settingEl.querySelectorAll('.item');
    if (!items.length) return false;

    let target = null;
    for (const item of items) {
      const text = (item.textContent || '').trim();
      if (!text || text.includes('智能') || text.includes('自动')) continue;
      target = item;
      break;
    }
    if (!target) return false;
    // Already at this tier — do nothing.
    if (target.classList.contains('selected')) return false;

    const mine = session;
    settingEl.dispatchEvent(new MouseEvent('mouseover', { view: window, bubbles: true }));
    settingEl.dispatchEvent(new MouseEvent('mouseenter', { view: window, bubbles: true }));
    defer(() => {
      if (mine !== session) return;
      target.click();
      console.log(
        t('switchedToQualityDouyinVideo') + ':',
        (target.textContent || '').trim()
      );
      settingEl.dispatchEvent(new MouseEvent('mouseleave', { view: window, bubbles: true }));
    }, 150);
    return true;
  }

  function selectAll() {
    const settings = document.querySelectorAll('.xgplayer-playclarity-setting');
    if (!settings.length) {
      console.log(t('douyinPlayerNotReady'));
      return false;
    }
    let anyChanged = false;
    settings.forEach((s) => {
      if (selectForOne(s)) anyChanged = true;
    });
    if (!anyChanged) {
      console.log(t('noSuitableQualityDouyin'));
    }
    return true; // we tried — stop the retry loop
  }

  function waitAndSelect() {
    const mine = session;
    runWithRetry(() => {
      if (!document.querySelector('.xgplayer-playclarity-setting')) return false;
      // Settle to let the menu populate.
      defer(() => { if (mine === session) selectAll(); }, 500);
      return true;
    }, {
      intervalMs: 1000,
      maxRetries: 10,
      isActive: () => mine === session,
      onRetry: (n, max, ms) => console.log(
        t('playerNotReadyRetry', [String(ms), String(n), String(max)])
      ),
      onTimeout: () => console.log(t('douyinPlayerNotReady'))
    });
  }

  function init(config) {
    console.log(t('douyinPluginLoaded'));
    waitAndSelect();

    // New cards/players added (feed scrolling, modal open) → re-apply.
    const mine = session;
    playerObserver = new MutationObserver(guard((mutations) => {
      for (const m of mutations) {
        if (m.type !== 'childList') continue;
        for (const node of m.addedNodes) {
          if (node.nodeType !== Node.ELEMENT_NODE) continue;
          const hasPlayer = node.matches?.('.xgplayer-playclarity-setting')
            || node.querySelector?.('.xgplayer-playclarity-setting');
          if (hasPlayer) {
            defer(() => { if (mine === session) selectAll(); }, 1500);
            return;
          }
        }
      }
    }));
    playerObserver.observe(document.body, { childList: true, subtree: true });
  }

  // Same adapter, new video (modal_id swap, feed route change). content.js
  // only calls this when the route stayed on a video surface.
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
    selectHighest
  });
})();
