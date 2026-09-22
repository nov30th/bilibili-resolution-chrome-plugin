// common/douyin-url.js
// Single source of truth for "which Douyin surface does this URL point at?".
// Loaded as a content script (before the adapters) and by popup.html, so the
// popup's platform detection can never drift from the adapters' matchers.

(function (root) {
  // www.douyin.com/root/live/<roomId> — a live room rendered inside the main
  // SPA. Opening this URL directly 302-redirects to live.douyin.com/<roomId>,
  // but clicking a live card in the home feed is a same-document route change,
  // so no redirect happens and the page stays on www.douyin.com.
  const LIVE_ROOM_PATH = /^\/root\/live\/[^/]/;

  function isDouyinLive(loc) {
    if (loc.host === 'live.douyin.com') return loc.pathname.length > 1;
    if (loc.host === 'www.douyin.com') return LIVE_ROOM_PATH.test(loc.pathname);
    return false;
  }

  function isDouyinVideo(loc) {
    return loc.host === 'www.douyin.com' && !isDouyinLive(loc);
  }

  root.__douyinUrl = { isDouyinLive, isDouyinVideo };
})(typeof window !== 'undefined' ? window : globalThis);
