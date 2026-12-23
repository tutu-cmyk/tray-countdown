'use strict';

const { clampDuration } = require('./shared/format.js');

const IDLE = 'idle';
const RUNNING = 'running';
const PAUSED = 'paused';
const RINGING = 'ringing';

// 调用方漏传 now 时用当前时间兜底，避免 NaN 污染绝对结束时间戳
function toTimestamp(now) {
  const value = Number(now);
  return Number.isFinite(value) ? value : Date.now();
}

class CountdownTimer {
  #status = IDLE;
  #durationMs = 0;
  #endAt = 0;
  #frozenMs = 0;

  constructor({ durationMs = 0 } = {}) {
    this.#durationMs = clampDuration(durationMs);
  }

  get status() {
    return this.#status;
  }

  get durationMs() {
    return this.#durationMs;
  }

  setDuration(ms) {
    if (this.#status !== IDLE) {
      return false;
    }
    this.#durationMs = clampDuration(ms);
    return true;
  }

  start(now) {
    if (this.#status !== IDLE || this.#durationMs <= 0) {
      return false;
    }
    this.#endAt = toTimestamp(now) + this.#durationMs;
    this.#status = RUNNING;
    return true;
  }

  pause(now) {
    if (this.#status !== RUNNING) {
      return false;
    }
    this.#frozenMs = Math.max(0, this.#endAt - toTimestamp(now));
    this.#status = PAUSED;
    return true;
  }

  resume(now) {
    if (this.#status !== PAUSED) {
      return false;
    }
    this.#endAt = toTimestamp(now) + this.#frozenMs;
    this.#status = RUNNING;
    return true;
  }

  reset() {
    if (this.#status === IDLE) {
      return false;
    }
    this.#status = IDLE;
    this.#endAt = 0;
    this.#frozenMs = 0;
    return true;
  }

  acknowledge() {
    if (this.#status !== RINGING) {
      return false;
    }
    this.#status = IDLE;
    this.#endAt = 0;
    this.#frozenMs = 0;
    return true;
  }

  remainingMs(now) {
    if (this.#status === IDLE) {
      return this.#durationMs;
    }
    if (this.#status === RUNNING) {
      return Math.max(0, this.#endAt - toTimestamp(now));
    }
    if (this.#status === PAUSED) {
      return this.#frozenMs;
    }
    return 0;
  }

  tick(now) {
    if (this.#status !== RUNNING) {
      return false;
    }
    if (this.#endAt > toTimestamp(now)) {
      return false;
    }
    this.#status = RINGING;
    this.#frozenMs = 0;
    return true;
  }

  snapshot(now) {
    return {
      status: this.#status,
      durationMs: this.#durationMs,
      remainingMs: this.remainingMs(now)
    };
  }
}

module.exports = { CountdownTimer };
