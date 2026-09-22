// adapters/douyin-live.js
// Site adapter for Douyin live rooms. Douyin serves the same room from two
// URLs — live.douyin.com/<roomId> and www.douyin.com/root/live/<roomId> — and
// both render the identical player, so this adapter claims both. See
// common/douyin-url.js for why the second form exists.

(function () {
  const ID = 'douyinLive';
  const TOGGLE_KEY = 'enableDouyinLive';
  const PLATFORM_MSG_KEY = 'platformDouyinLive';
  const { runWithRetry, t, defer } = window.__resolutionRetry;

  // Bumped by teardown(). In-flight retries and deferred clicks compare the
  // session they were started in against this, so nothing keeps poking the
  // page after content.js hands the route to a different adapter.
  let session = 0;

  function matches(loc) {
    return window.__douyinUrl.isDouyinLive(loc);
  }

  function collectMenuItems(container) {
    // The tier menu lives inside the trigger container at
    // [data-e2e="quality-selector"]. Its direct children are the tier <div>s
    // in DOM order (highest first per Douyin's layout). Class names like
    // .J1oLRAwo / .Igg37jeS are obfuscated and change across builds — we
    // anchor on the stable data-e2e attribute instead.
    const selector = container.querySelector('[data-e2e="quality-selector"]');
    if (!selector) return [];
    const matched = [];
    for (const item of selector.children) {
      const text = (item.textContent || '').trim();
      if (!text) continue;
      if (text.includes('智能') || text.includes('自动')) continue;
      matched.push({ el: item, text });
    }
    return matched;
  }

  function selectHighestLiveTier(mine) {
    const container = document.querySelector('.QualitySwitchNewPlugin');
    if (!container) {
      console.log(t('douyinLiveNotReady'));
      return false;
    }

    // [data-e2e="quality"] shows the currently active tier label.
    const currentEl = container.querySelector('[data-e2e="quality"]');
    const current = (currentEl?.textContent || '').trim();

    // Open the dropdown so the click target is interactable.
    container.dispatchEvent(new MouseEvent('mouseover', { view: window, bubbles: true }));
    container.dispatchEvent(new MouseEvent('mouseenter', { view: window, bubbles: true }));

    defer(() => {
      if (mine !== session) return;
      const items = collectMenuItems(container);
      // First item in DOM order = highest tier on Douyin's UI.
      const target = items[0];
      if (!target) {
        console.log(t('noSuitableQualityDouyin'));
      } else if (target.text === current) {
        // Already at the top — do nothing.
      } else {
        target.el.click();
        console.log(t('switchedToQualityDouyinLive') + ':', target.text);
      }
      container.dispatchEvent(new MouseEvent('mouseleave', { view: window, bubbles: true }));
    }, 400);

    return true;
  }

  function waitAndSelect() {
    const mine = session;
    runWithRetry(() => {
      const container = document.querySelector('.QualitySwitchNewPlugin');
      if (!container) return false;
      // Wait until the dropdown's children have been rendered into the DOM.
      const selector = container.querySelector('[data-e2e="quality-selector"]');
      if (!selector || selector.children.length === 0) return false;
      defer(() => { if (mine === session) selectHighestLiveTier(mine); }, 500);
      return true;
    }, {
      intervalMs: 1000,
      maxRetries: 10,
      isActive: () => mine === session,
      onRetry: (n, max, ms) => console.log(
        t('playerNotReadyRetry', [String(ms), String(n), String(max)])
      ),
      onTimeout: () => console.log(t('douyinLiveNotReady'))
    });
  }

  function init(config) {
    console.log(t('douyinPluginLoaded'));
    waitAndSelect();
  }

  // Same adapter, new room (content.js re-picks on every route change and only
  // calls this when the adapter itself didn't change). The player re-mounts,
  // so give it time before looking for the tier menu again.
  function onRouteChange() {
    const mine = session;
    defer(() => { if (mine === session) waitAndSelect(); }, 2500);
  }

  function teardown() {
    session++;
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
