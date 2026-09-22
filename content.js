// content.js
// Generic entry point for all site adapters.
// Adapters register themselves on window.__resolutionAdapters via the
// adapters/<site>.js files that the manifest's content_scripts entry loads
// alongside this file. This file is platform-agnostic.
//
// More than one adapter can be loaded for the same host: Douyin serves live
// rooms from both `live.douyin.com/<id>` and `www.douyin.com/root/live/<id>`,
// and the SPA routes between the feed and a live room without a document
// navigation. MV3 matches content_scripts at document load only, so the set of
// injected files can't change mid-session — instead we inject every adapter a
// host may need and pick the right one here, re-picking on every route change.

(function () {
  const registry = window.__resolutionAdapters || [];
  if (!registry.length) {
    console.warn('[resolution] no adapter registered for this page');
    return;
  }

  const { t, alive, guard } = window.__resolutionRetry;

  // First adapter (in load order) that claims the current URL, or null when
  // none does — e.g. `live.douyin.com/` root, which has no player.
  function pick() {
    for (const adapter of registry) {
      try {
        if (adapter.matches(location)) return adapter;
      } catch (_) { /* a broken matcher must not shadow the others */ }
    }
    return null;
  }

  let active = null; // adapter currently initialised for this page
  let isRunning = false; // ...and it passed its per-platform toggle check

  function stop() {
    if (active && typeof active.teardown === 'function') {
      try { active.teardown(); } catch (_) { /* ignore */ }
    }
    active = null;
    isRunning = false;
  }

  function startFor(adapter) {
    active = adapter;
    isRunning = false;
    console.log(t('pluginLoaded'), '[' + adapter.id + ']');
    try {
      chrome.storage.sync.get(null, (result) => {
        if (chrome.runtime.lastError) return;
        // The route may have changed again while we were reading storage.
        if (active !== adapter) return;
        const platformEnabled = result[adapter.toggleKey] !== false; // default true
        if (!platformEnabled) {
          console.log('[resolution] adapter disabled by user:', adapter.id);
          return;
        }
        isRunning = true;
        adapter.init({
          enableVipQuality: !!result.enableVipQuality,
          autoRetry: true,
          maxRetries: 10,
          retryInterval: 1000
        });
      });
    } catch (_) {
      // Extension context invalidated before we could read storage.
    }
  }

  // Returns true iff the active adapter changed (and the new one was started).
  function syncAdapter() {
    const next = pick();
    if (next === active) return false;
    stop();
    if (next) startFor(next);
    return true;
  }

  syncAdapter();

  let lastUrl = location.href;
  const onUrlMaybeChanged = guard(() => {
    if (location.href === lastUrl) return;
    lastUrl = location.href;
    console.log(t('videoSwitchDetected'));
    // Adapter swapped — its own init() re-runs the selection, nothing to do.
    if (syncAdapter()) return;
    if (!isRunning || !active) return;
    if (typeof active.onRouteChange === 'function') active.onRouteChange();
    else active.selectHighest();
  });

  // Route change detection, three overlapping signals because none alone is
  // reliable in a content script's isolated world (patching history.pushState
  // there doesn't intercept the page's own calls):
  //   1. <title> mutations — every SPA route change on these sites retitles
  //   2. popstate — back/forward
  //   3. a 1s poll — backstop for routes that keep the same <title>
  const titleEl = document.querySelector('head title');
  if (titleEl) {
    new MutationObserver(onUrlMaybeChanged)
      .observe(titleEl, { childList: true, characterData: true, subtree: true });
  }
  window.addEventListener('popstate', onUrlMaybeChanged);
  const poll = setInterval(() => {
    if (!alive()) { clearInterval(poll); return; }
    onUrlMaybeChanged();
  }, 1000);

  try {
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'selectQuality') {
        if (isRunning && active) {
          active.selectHighest();
          sendResponse({ status: 'started' });
        } else {
          sendResponse({ status: 'disabled' });
        }
      }
      return true;
    });

    chrome.storage.onChanged.addListener((changes, namespace) => {
      if (namespace !== 'sync') return;
      // VIP toggle only affects Bilibili adapter — let it react via onConfigChange.
      if (changes.enableVipQuality && isRunning && active
        && typeof active.onConfigChange === 'function') {
        active.onConfigChange({ enableVipQuality: changes.enableVipQuality.newValue });
      }
      // Platform toggle changes take effect on next page load — we don't
      // hot-detach observers because that risks leaving partial listeners.
    });
  } catch (_) {
    // Extension context invalidated — listeners can't be registered.
  }
})();
