(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CountdownFormat = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // 上限 99:59:59
  var MAX_MS = ((99 * 60 + 59) * 60 + 59) * 1000;

  function pad2(value) {
    return String(value).padStart(2, '0');
  }

  function clampDuration(ms) {
    var value = Number(ms);
    if (!isFinite(value) || value <= 0) {
      return 0;
    }
    return Math.min(Math.floor(value), MAX_MS);
  }

  // 向上取整到秒：剩余 5000ms 显示 00:05，归零瞬间显示 00:00
  function toParts(ms) {
    var total = Math.max(0, Math.ceil(Number(ms) / 1000) || 0);
    return {
      hours: Math.floor(total / 3600),
      minutes: Math.floor((total % 3600) / 60),
      seconds: total % 60
    };
  }

  function formatRemaining(ms) {
    var parts = toParts(ms);
    var tail = pad2(parts.minutes) + ':' + pad2(parts.seconds);
    return parts.hours > 0 ? pad2(parts.hours) + ':' + tail : tail;
  }

  function fromParts(hours, minutes, seconds) {
    var h = Math.max(0, Math.floor(Number(hours) || 0));
    var m = Math.max(0, Math.floor(Number(minutes) || 0));
    var s = Math.max(0, Math.floor(Number(seconds) || 0));
    return clampDuration((h * 3600 + m * 60 + s) * 1000);
  }

  return {
    MAX_MS: MAX_MS,
    pad2: pad2,
    clampDuration: clampDuration,
    toParts: toParts,
    fromParts: fromParts,
    formatRemaining: formatRemaining
  };
});
