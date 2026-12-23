(function () {
  'use strict';

  var F = window.CountdownFormat;
  var api = window.countdown;

  var CIRCUMFERENCE = 2 * Math.PI * 54;

  var STATUS_TEXT = { idle: '未开始', running: '进行中', paused: '已暂停', ringing: '提醒中' };
  var PRIMARY_TEXT = { idle: '开始', running: '暂停', paused: '继续', ringing: '知道了' };

  var rootEl = document.getElementById('window');
  var closeBtn = document.getElementById('closeBtn');
  var ringProgress = document.getElementById('ringProgress');
  var timeText = document.getElementById('timeText');
  var statusText = document.getElementById('statusText');
  var presetButtons = Array.prototype.slice.call(document.querySelectorAll('.preset-btn'));
  var hoursInput = document.getElementById('hoursInput');
  var minutesInput = document.getElementById('minutesInput');
  var secondsInput = document.getElementById('secondsInput');
  var timeInputs = [hoursInput, minutesInput, secondsInput];
  var hintEl = document.getElementById('hintText');
  var primaryBtn = document.getElementById('primaryBtn');
  var resetBtn = document.getElementById('resetBtn');

  var lastSyncedDuration = null;
  var lastStatus = null;
  var currentStatus = 'idle';
  var alarmToken = 0;
  var alarmAudio = null;
  var alarmUrl = null;

  function swallow(promise) {
    if (promise && typeof promise.catch === 'function') {
      promise.catch(function () {});
    }
  }

  function toNumber(value) {
    return Number(value) || 0;
  }

  function writeInputs(ms) {
    var parts = F.toParts(ms);
    hoursInput.value = F.pad2(parts.hours);
    minutesInput.value = F.pad2(parts.minutes);
    secondsInput.value = F.pad2(parts.seconds);
    lastSyncedDuration = ms;
  }

  function base64ToBytes(base64) {
    var binary = atob(base64);
    var bytes = new Uint8Array(binary.length);
    for (var i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function reportAlarmFailed() {
    swallow(api.reportAlarmFailed());
  }

  function startAlarm() {
    var token = alarmToken + 1;
    alarmToken = token;
    Promise.resolve()
      .then(function () {
        return api.getAlarm();
      })
      .then(function (data) {
        // 等待期间状态可能已离开 ringing，此时不得再起播
        if (token !== alarmToken) {
          return;
        }
        if (!data || !data.base64) {
          reportAlarmFailed();
          return;
        }
        var bytes = base64ToBytes(data.base64);
        var blob = new Blob([bytes], { type: data.mime || 'audio/wav' });
        alarmUrl = URL.createObjectURL(blob);
        alarmAudio = new Audio(alarmUrl);
        alarmAudio.loop = true;
        alarmAudio.addEventListener('error', function () {
          if (token === alarmToken) {
            reportAlarmFailed();
          }
        });
        var playing = alarmAudio.play();
        if (playing && typeof playing.catch === 'function') {
          playing.catch(function () {
            // 主动停止（重置/知道了）引起的中断不算播放失败
            if (token === alarmToken) {
              reportAlarmFailed();
            }
          });
        }
      })
      .catch(function () {
        if (token === alarmToken) {
          reportAlarmFailed();
        }
      });
  }

  function stopAlarm() {
    alarmToken = alarmToken + 1;
    if (alarmAudio) {
      alarmAudio.pause();
      alarmAudio.currentTime = 0;
      alarmAudio = null;
    }
    if (alarmUrl) {
      URL.revokeObjectURL(alarmUrl);
      alarmUrl = null;
    }
  }

  function render(state) {
    if (!state) {
      return;
    }
    var status = STATUS_TEXT[state.status] ? state.status : 'idle';
    var durationMs = Math.max(0, toNumber(state.durationMs));
    var remainingMs = Math.max(0, toNumber(state.remainingMs));

    if (status === 'ringing' && lastStatus !== 'ringing') {
      startAlarm();
    } else if (status !== 'ringing' && lastStatus === 'ringing') {
      stopAlarm();
    }
    lastStatus = status;
    currentStatus = status;

    var idle = status === 'idle';
    rootEl.classList.toggle('is-ringing', status === 'ringing');

    var timeStr;
    if (idle) {
      timeStr = F.formatRemaining(durationMs);
    } else if (status === 'ringing') {
      timeStr = '时间到';
    } else {
      timeStr = F.formatRemaining(remainingMs);
    }
    timeText.textContent = timeStr;
    timeText.classList.toggle('is-long', timeStr.length > 5);
    statusText.textContent = STATUS_TEXT[status];

    primaryBtn.textContent = PRIMARY_TEXT[status];
    primaryBtn.disabled = idle && durationMs === 0;
    resetBtn.disabled = idle;

    var progress = 1;
    if (durationMs > 0 && status !== 'ringing') {
      progress = Math.min(1, Math.max(0, remainingMs / durationMs));
    }
    ringProgress.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - progress));

    hintEl.classList.toggle('is-visible', idle && durationMs === 0);

    for (var i = 0; i < timeInputs.length; i++) {
      timeInputs[i].disabled = !idle;
    }
    for (var j = 0; j < presetButtons.length; j++) {
      presetButtons[j].disabled = !idle;
    }

    if (idle && lastSyncedDuration !== durationMs) {
      writeInputs(durationMs);
    }
  }

  function primaryAction() {
    if (primaryBtn.disabled) {
      return;
    }
    if (currentStatus === 'running') {
      swallow(api.pause());
    } else if (currentStatus === 'paused') {
      swallow(api.resume());
    } else if (currentStatus === 'ringing') {
      swallow(api.acknowledge());
    } else {
      swallow(api.start());
    }
  }

  function handleTimeInput() {
    var filtered = this.value.replace(/\D+/g, '');
    if (filtered !== this.value) {
      this.value = filtered;
    }
    var ms = F.fromParts(hoursInput.value, minutesInput.value, secondsInput.value);
    var typedMs = (toNumber(hoursInput.value) * 3600 + toNumber(minutesInput.value) * 60 + toNumber(secondsInput.value)) * 1000;
    lastSyncedDuration = ms;
    if (typedMs > F.MAX_MS) {
      writeInputs(ms);
    }
    swallow(api.setDuration(ms));
  }

  function init() {
    ringProgress.style.strokeDasharray = String(CIRCUMFERENCE);

    closeBtn.addEventListener('click', function () {
      swallow(api.hide());
    });

    primaryBtn.addEventListener('click', primaryAction);

    resetBtn.addEventListener('click', function () {
      swallow(api.reset());
    });

    presetButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var minutes = toNumber(btn.getAttribute('data-minutes'));
        hoursInput.value = '00';
        minutesInput.value = F.pad2(minutes);
        secondsInput.value = '00';
        var ms = F.fromParts(0, minutes, 0);
        lastSyncedDuration = ms;
        swallow(api.setDuration(ms));
      });
    });

    timeInputs.forEach(function (input) {
      input.addEventListener('input', handleTimeInput);
      input.addEventListener('focus', function () {
        this.select();
      });
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        swallow(api.hide());
        return;
      }
      if (event.key === 'Enter') {
        if (event.isComposing) {
          return;
        }
        event.preventDefault();
        primaryAction();
      }
    });

    api.onState(render);
    Promise.resolve(api.getState()).then(render, function () {});
  }

  if (api && F) {
    init();
  } else {
    hintEl.textContent = '初始化失败，请重启应用';
    hintEl.classList.add('is-visible');
  }
})();
