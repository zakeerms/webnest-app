export const PULL_REFRESH_MESSAGE_TYPE = 'webnest:pull-refresh';

/** How far (CSS px) a finger must drag down from the top of the page to reload it. */
export const PULL_REFRESH_DISTANCE = 150;

/**
 * Android's WebView has no pull-to-refresh, so the page reports the gesture itself: a
 * single-finger drag down that starts with the page, and everything under the finger,
 * already scrolled to the top. It stays out of the way of sites that handle the drag
 * themselves: maps and canvases (touch-action: none, or a touchmove they cancel) and
 * sites that switch browser pull-to-refresh off with overscroll-behavior.
 */
export const PULL_TO_REFRESH_SCRIPT = `
  (function() {
    if (window.__webnestPullRefresh) { return; }
    window.__webnestPullRefresh = true;

    var startY = null;
    var armed = false;

    function styleOf(el) {
      try { return window.getComputedStyle(el); } catch (e) { return null; }
    }

    function siteHandlesOverscroll() {
      var nodes = [document.documentElement, document.body];
      for (var i = 0; i < nodes.length; i++) {
        var style = nodes[i] ? styleOf(nodes[i]) : null;
        var value = style ? (style.overscrollBehaviorY || '') : '';
        if (value === 'contain' || value === 'none') { return true; }
      }
      return false;
    }

    function canStart(target) {
      var doc = document.documentElement;
      if ((window.scrollY || (doc && doc.scrollTop) || 0) > 0) { return false; }
      for (var el = target; el && el.nodeType === 1; el = el.parentNode) {
        if (el.scrollTop > 0) { return false; }
        var style = styleOf(el);
        if (style && style.touchAction === 'none') { return false; }
      }
      return !siteHandlesOverscroll();
    }

    function reset() { startY = null; armed = false; }

    window.addEventListener('touchstart', function(event) {
      reset();
      if (event.touches.length === 1 && canStart(event.target)) {
        startY = event.touches[0].clientY;
      }
    }, { passive: true });

    window.addEventListener('touchmove', function(event) {
      if (startY === null) { return; }
      if (event.touches.length !== 1 || event.defaultPrevented || !canStart(event.target)) {
        reset();
        return;
      }
      armed = event.touches[0].clientY - startY > ${PULL_REFRESH_DISTANCE};
    }, { passive: true });

    window.addEventListener('touchend', function() {
      if (armed && window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: '${PULL_REFRESH_MESSAGE_TYPE}' }));
      }
      reset();
    }, { passive: true });

    window.addEventListener('touchcancel', reset, { passive: true });
  })();
  true;
`;
