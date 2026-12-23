'use strict';

const fs = require('node:fs');
const path = require('node:path');

const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  Notification,
  ipcMain,
  screen,
  shell,
  powerMonitor,
  nativeImage
} = require('electron');

const { CountdownTimer } = require('./timer.js');
const { createStore } = require('./store.js');
const { formatRemaining, clampDuration } = require('./shared/format.js');

const APP_ID = 'com.traycountdown.app';
const ALARM_PATH = path.join(__dirname, '../assets/alarm.wav');
const TRAY_NORMAL_PATH = path.join(__dirname, '../assets/tray-normal.png');
const TRAY_ALERT_PATH = path.join(__dirname, '../assets/tray-alert.png');
const TOOLTIP_IDLE = '托盘倒计时';
const TOOLTIP_RINGING = '时间到！';
const MARGIN = 10;

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let store = null;
let config = { durationMs: 5 * 60 * 1000, autoLaunch: false };
let timer = null;

let tray = null;
let trayMenu = null;
let normalIcon = null;
let alertIcon = null;

let win = null;
let pageReady = false;

let tickTimer = null;
let flashTimer = null;
let beepTimer = null;
let flashOn = false;
let audioAvailable = true;

let lastPushedSecond = -1;
let suppressBlurUntil = 0;
let blurHiddenAt = 0;
let arrivalNotification = null;

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.on('window-all-closed', () => {});
  app.on('before-quit', () => {
    app.isQuitting = true;
    clearAllTimers();
    closeArrivalNotification();
  });
  app.whenReady().then(bootstrap);
}

function bootstrap() {
  app.setAppUserModelId(APP_ID);

  store = createStore(path.join(app.getPath('userData'), 'config.json'));
  config = store.load();
  timer = new CountdownTimer({ durationMs: config.durationMs });

  registerNotificationActivation();
  registerIpc();
  createTray();
  buildTrayMenu();
  createWindow();

  powerMonitor.on('resume', () => {
    // 系统休眠期间定时器可能被挂起，唤醒后立即按绝对时间戳校正
    if (timer.status === 'running') {
      checkElapsed();
    }
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 320,
    height: 400,
    show: false,
    frame: false,
    resizable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    transparent: true,
    backgroundColor: '#00000000',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  win.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      hideWindow();
    }
  });

  win.on('closed', () => {
    win = null;
    pageReady = false;
  });

  win.on('blur', () => {
    if (Date.now() < suppressBlurUntil) {
      return;
    }
    if (!win || win.isDestroyed() || !win.isVisible()) {
      return;
    }
    hideWindow();
    blurHiddenAt = Date.now();
  });

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());

  win.webContents.on('did-finish-load', () => {
    pageReady = true;
    pushState();
  });

  win.webContents.on('did-fail-load', () => {
    pageReady = false;
    audioAvailable = false;
    syncBeepTimer();
  });

  win.webContents.on('render-process-gone', () => {
    pageReady = false;
    audioAvailable = false;
    syncBeepTimer();
  });

  win.loadFile(path.join(__dirname, 'renderer/index.html'));
}

function positionWindow() {
  const bounds = win.getBounds();
  const width = bounds.width;
  const height = bounds.height;
  const trayBounds = tray && !tray.isDestroyed() ? tray.getBounds() : null;
  const hasTrayRect = Boolean(trayBounds && trayBounds.width > 0 && trayBounds.height > 0);
  const point = hasTrayRect
    ? {
        x: trayBounds.x + trayBounds.width / 2,
        y: trayBounds.y + trayBounds.height / 2
      }
    : null;
  const display = point ? screen.getDisplayNearestPoint(point) : screen.getPrimaryDisplay();
  const workArea = display.workArea;

  let x;
  let y;

  if (hasTrayRect) {
    x = trayBounds.x + trayBounds.width / 2 - width / 2;
    y = trayBounds.y - height - MARGIN;
    if (y < workArea.y + MARGIN) {
      // 任务栏贴在屏幕顶部时改为放到图标下方
      y = trayBounds.y + trayBounds.height + MARGIN;
    }
  } else {
    x = workArea.x + workArea.width - width - MARGIN;
    y = workArea.y + workArea.height - height - MARGIN;
  }

  win.setPosition(
    Math.round(clampNumber(x, workArea.x + MARGIN, workArea.x + workArea.width - width - MARGIN)),
    Math.round(clampNumber(y, workArea.y + MARGIN, workArea.y + workArea.height - height - MARGIN))
  );
}

function clampNumber(value, min, max) {
  if (max < min) {
    return min;
  }
  return Math.min(Math.max(value, min), max);
}

function showWindow() {
  if (!win || win.isDestroyed()) {
    return;
  }
  positionWindow();
  // 必须在 show 之前计时，否则 show/focus 过程中的瞬时失焦会立刻把窗口隐藏
  suppressBlurUntil = Date.now() + 250;
  blurHiddenAt = 0;
  win.show();
  win.focus();
}

function hideWindow() {
  if (!win || win.isDestroyed()) {
    return;
  }
  win.hide();
}

function onTrayClick() {
  if (win && !win.isDestroyed() && win.isVisible()) {
    hideWindow();
    return;
  }
  if (Date.now() - blurHiddenAt < 400) {
    // 这次点击本身先让窗口失焦隐藏，用户意图是关闭而非重新打开
    blurHiddenAt = 0;
    return;
  }
  showWindow();
}

function loadTrayImage(filePath) {
  try {
    const image = nativeImage.createFromPath(filePath);
    if (!image.isEmpty()) {
      return image;
    }
  } catch {
    // 图标文件缺失时用空图标兜底，绝不能崩溃
  }
  return nativeImage.createEmpty();
}

function createTray() {
  normalIcon = loadTrayImage(TRAY_NORMAL_PATH);
  alertIcon = loadTrayImage(TRAY_ALERT_PATH);

  try {
    tray = new Tray(normalIcon);
  } catch {
    // 托盘创建失败不影响计时与窗口逻辑
    tray = null;
    return;
  }

  tray.on('click', onTrayClick);
  tray.on('right-click', () => {
    if (trayMenu) {
      tray.popUpContextMenu(trayMenu);
    }
  });

  updateTooltip();
}

function setTrayImage(image) {
  if (!image || !tray || tray.isDestroyed()) {
    return;
  }
  tray.setImage(image);
}

function buildTrayMenu() {
  trayMenu = Menu.buildFromTemplate([
    { label: '打开', click: () => showWindow() },
    { type: 'separator' },
    {
      label: '开机自启',
      type: 'checkbox',
      checked: Boolean(config.autoLaunch),
      click: (item) => setAutoLaunch(item.checked)
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        app.isQuitting = true;
        app.quit();
      }
    }
  ]);
}

function setAutoLaunch(enabled) {
  const openAtLogin = Boolean(enabled);
  // portable 单文件运行时 execPath 指向临时解压目录，必须优先用 PORTABLE_EXECUTABLE_FILE
  const exePath = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
  try {
    app.setLoginItemSettings({ openAtLogin, path: exePath, args: [] });
  } catch {
    // 写入启动项失败时保留原勾选状态，避免界面与实际注册表不一致
    buildTrayMenu();
    return;
  }
  config.autoLaunch = openAtLogin;
  store.save({ autoLaunch: openAtLogin });
  buildTrayMenu();
}

function updateTooltip() {
  if (!timer || !tray || tray.isDestroyed()) {
    return;
  }
  let text;
  if (timer.status === 'ringing') {
    text = TOOLTIP_RINGING;
  } else if (timer.status === 'idle') {
    text = TOOLTIP_IDLE;
  } else {
    text = `剩余 ${formatRemaining(timer.remainingMs(Date.now()))}`;
  }
  tray.setToolTip(text);
}

function safeSnapshot() {
  try {
    if (timer) {
      return timer.snapshot(Date.now());
    }
  } catch {
    // 兜底：任何异常都必须给渲染进程一个合法状态对象
  }
  return { status: 'idle', durationMs: config.durationMs || 0, remainingMs: 0 };
}

function pushState() {
  const snapshot = safeSnapshot();
  lastPushedSecond = Math.ceil(snapshot.remainingMs / 1000);
  updateTooltip();
  if (pageReady && win && !win.isDestroyed() && !win.webContents.isDestroyed()) {
    win.webContents.send('countdown:state', snapshot);
  }
  return snapshot;
}

function startTicking() {
  if (tickTimer) {
    return;
  }
  tickTimer = setInterval(checkElapsed, 250);
}

function stopTicking() {
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
}

function syncTickTimer() {
  if (timer && timer.status === 'running') {
    startTicking();
  } else {
    stopTicking();
  }
}

function checkElapsed() {
  if (!timer) {
    return;
  }
  const now = Date.now();
  if (timer.tick(now)) {
    enterRinging();
    return;
  }
  const seconds = Math.ceil(timer.remainingMs(now) / 1000);
  if (seconds !== lastPushedSecond) {
    pushState();
  }
}

function startFlashing() {
  if (!tray || tray.isDestroyed() || flashTimer) {
    return;
  }
  flashOn = true;
  setTrayImage(alertIcon);
  flashTimer = setInterval(() => {
    flashOn = !flashOn;
    setTrayImage(flashOn ? alertIcon : normalIcon);
  }, 500);
}

function stopFlashing() {
  if (flashTimer) {
    clearInterval(flashTimer);
    flashTimer = null;
  }
  flashOn = false;
  setTrayImage(normalIcon);
}

function startBeep() {
  if (beepTimer) {
    return;
  }
  beepTimer = setInterval(() => {
    try {
      shell.beep();
    } catch {
      // 系统提示音不可用时静默忽略
    }
  }, 1000);
}

function stopBeep() {
  if (beepTimer) {
    clearInterval(beepTimer);
    beepTimer = null;
  }
}

function syncBeepTimer() {
  if (timer && timer.status === 'ringing' && !audioAvailable) {
    startBeep();
  } else {
    stopBeep();
  }
}

function clearAllTimers() {
  stopTicking();
  stopFlashing();
  stopBeep();
}

function registerNotificationActivation() {
  if (typeof Notification.handleActivation !== 'function') {
    return;
  }
  // handleActivation 能覆盖 Notification 实例已被回收的情况，启动时注册一次即可
  Notification.handleActivation((details) => {
    if (!details) {
      return;
    }
    if (details.type === 'action') {
      acknowledge();
    } else {
      showWindow();
    }
  });
}

function showArrivalNotification() {
  closeArrivalNotification();
  if (!Notification.isSupported()) {
    return;
  }
  try {
    const notification = new Notification({
      title: '时间到',
      body: '倒计时已结束',
      actions: [{ type: 'button', text: '知道了' }],
      timeoutType: 'never',
      urgency: 'critical'
    });
    arrivalNotification = notification;
    notification.on('failed', () => {
      arrivalNotification = null;
    });
    notification.on('click', () => showWindow());
    notification.on('action', () => acknowledge());
    notification.show();
  } catch {
    arrivalNotification = null;
  }
}

function closeArrivalNotification() {
  const notification = arrivalNotification;
  arrivalNotification = null;
  if (!notification) {
    return;
  }
  try {
    notification.close();
  } catch {
    // 通知可能已被系统回收
  }
}

function enterRinging() {
  stopTicking();
  // 每次提醒都重新评估音频可用性，避免一次瞬时失败永久降级为系统提示音
  audioAvailable = true;
  if (!pageReady || !win || win.isDestroyed() || win.webContents.isDestroyed()) {
    audioAvailable = false;
  }
  pushState();
  startFlashing();
  syncBeepTimer();
  showArrivalNotification();
}

function stopAlert() {
  stopFlashing();
  stopBeep();
  closeArrivalNotification();
}

function startCountdown() {
  if (!timer.start(Date.now())) {
    return;
  }
  syncTickTimer();
  pushState();
}

function pauseCountdown() {
  if (!timer.pause(Date.now())) {
    return;
  }
  stopTicking();
  pushState();
}

function resumeCountdown() {
  if (!timer.resume(Date.now())) {
    return;
  }
  syncTickTimer();
  pushState();
}

function resetCountdown() {
  const changed = timer.reset();
  stopTicking();
  stopAlert();
  if (changed) {
    pushState();
  }
}

function acknowledge() {
  const changed = timer.acknowledge();
  stopTicking();
  stopAlert();
  if (changed) {
    pushState();
  }
}

function setDuration(ms) {
  if (!timer.setDuration(clampDuration(ms))) {
    return;
  }
  config.durationMs = timer.durationMs;
  store.save({ durationMs: config.durationMs });
  pushState();
}

function reportAlarmFailed() {
  audioAvailable = false;
  syncBeepTimer();
}

function registerIpc() {
  const reply = (channel, action) => {
    ipcMain.handle(channel, (_event, ...args) => {
      try {
        action(...args);
      } catch {
        // 主进程异常也要返回最新状态，避免渲染进程的 Promise 一直挂着
      }
      return safeSnapshot();
    });
  };

  ipcMain.handle('countdown:get-state', () => safeSnapshot());
  reply('countdown:set-duration', (ms) => setDuration(ms));
  reply('countdown:start', () => startCountdown());
  reply('countdown:pause', () => pauseCountdown());
  reply('countdown:resume', () => resumeCountdown());
  reply('countdown:reset', () => resetCountdown());
  reply('countdown:acknowledge', () => acknowledge());
  reply('window:hide', () => hideWindow());
  reply('alarm:failed', () => reportAlarmFailed());

  ipcMain.handle('alarm:get', () => {
    try {
      const buffer = fs.readFileSync(ALARM_PATH);
      return { base64: buffer.toString('base64'), mime: 'audio/wav' };
    } catch {
      // 音频文件缺失时降级为系统提示音
      audioAvailable = false;
      syncBeepTimer();
      return null;
    }
  });
}
