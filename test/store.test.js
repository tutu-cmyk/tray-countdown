'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { createStore } = require('../src/store.js');
const { MAX_MS } = require('../src/shared/format.js');

const DEFAULT_DURATION = 5 * 60 * 1000;

function withTempDir(run) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tray-countdown-store-'));
  try {
    run(dir);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('配置文件不存在时返回默认值且不抛异常', () => {
  withTempDir((dir) => {
    const store = createStore(path.join(dir, 'config.json'));
    assert.deepEqual(store.load(), { durationMs: DEFAULT_DURATION, autoLaunch: false });
  });
});

test('读写往返：save 后 load 能取回同样内容', () => {
  withTempDir((dir) => {
    const filePath = path.join(dir, 'config.json');
    const store = createStore(filePath);

    store.save({ durationMs: 90000 });
    assert.deepEqual(store.load(), { durationMs: 90000, autoLaunch: false });

    store.save({ autoLaunch: true });
    assert.deepEqual(store.load(), { durationMs: 90000, autoLaunch: true });

    store.save({ durationMs: 3600000, autoLaunch: false });
    assert.deepEqual(store.load(), { durationMs: 3600000, autoLaunch: false });

    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    assert.deepEqual(raw, { durationMs: 3600000, autoLaunch: false });
  });
});

test('save 只合并传入字段，未传入的字段保持原值', () => {
  withTempDir((dir) => {
    const filePath = path.join(dir, 'config.json');
    const store = createStore(filePath);

    store.save({ durationMs: 120000, autoLaunch: true });
    store.save({ durationMs: 45000 });
    assert.deepEqual(store.load(), { durationMs: 45000, autoLaunch: true });

    store.save({ autoLaunch: false });
    assert.deepEqual(store.load(), { durationMs: 45000, autoLaunch: false });
  });
});

test('save 忽略未知字段，且不残留临时文件', () => {
  withTempDir((dir) => {
    const filePath = path.join(dir, 'config.json');
    const store = createStore(filePath);

    store.save({ durationMs: 60000, unknownField: 'x' });
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    assert.deepEqual(raw, { durationMs: 60000, autoLaunch: false });
    assert.deepEqual(fs.readdirSync(dir), ['config.json']);
  });
});

test('JSON 损坏时回落默认值', () => {
  withTempDir((dir) => {
    const filePath = path.join(dir, 'config.json');
    fs.writeFileSync(filePath, '{ durationMs: 60000', 'utf8');

    const store = createStore(filePath);
    assert.deepEqual(store.load(), { durationMs: DEFAULT_DURATION, autoLaunch: false });
  });
});

test('文件内容为数组或 null 时回落默认值', () => {
  withTempDir((dir) => {
    const filePath = path.join(dir, 'config.json');
    const store = createStore(filePath);

    fs.writeFileSync(filePath, '[]', 'utf8');
    assert.deepEqual(store.load(), { durationMs: DEFAULT_DURATION, autoLaunch: false });

    fs.writeFileSync(filePath, 'null', 'utf8');
    assert.deepEqual(store.load(), { durationMs: DEFAULT_DURATION, autoLaunch: false });
  });
});

test('字段非法时逐项回落默认值', () => {
  withTempDir((dir) => {
    const filePath = path.join(dir, 'config.json');
    const store = createStore(filePath);

    fs.writeFileSync(filePath, JSON.stringify({ durationMs: 'abc', autoLaunch: 'yes' }), 'utf8');
    assert.deepEqual(store.load(), { durationMs: DEFAULT_DURATION, autoLaunch: false });

    fs.writeFileSync(filePath, JSON.stringify({ durationMs: -1, autoLaunch: 1 }), 'utf8');
    assert.deepEqual(store.load(), { durationMs: DEFAULT_DURATION, autoLaunch: false });

    fs.writeFileSync(filePath, JSON.stringify({ durationMs: null }), 'utf8');
    assert.deepEqual(store.load(), { durationMs: DEFAULT_DURATION, autoLaunch: false });

    fs.writeFileSync(filePath, JSON.stringify({ autoLaunch: true }), 'utf8');
    assert.deepEqual(store.load(), { durationMs: DEFAULT_DURATION, autoLaunch: true });
  });
});

test('durationMs 在读写时都被 clamp 到合法范围', () => {
  withTempDir((dir) => {
    const filePath = path.join(dir, 'config.json');
    const store = createStore(filePath);

    store.save({ durationMs: MAX_MS + 123456 });
    assert.equal(store.load().durationMs, MAX_MS);

    store.save({ durationMs: 0 });
    assert.equal(store.load().durationMs, 0);

    fs.writeFileSync(filePath, JSON.stringify({ durationMs: MAX_MS * 3 }), 'utf8');
    assert.equal(createStore(filePath).load().durationMs, MAX_MS);
  });
});

test('目录不存在时 save 会自动创建目录', () => {
  withTempDir((dir) => {
    const filePath = path.join(dir, 'nested', 'config.json');
    const store = createStore(filePath);
    store.save({ durationMs: 30000 });
    assert.deepEqual(store.load(), { durationMs: 30000, autoLaunch: false });
  });
});

test('写文件失败时静默忽略，不抛异常', () => {
  withTempDir((dir) => {
    const blocker = path.join(dir, 'blocker');
    fs.writeFileSync(blocker, 'not a directory', 'utf8');
    const store = createStore(path.join(blocker, 'config.json'));

    assert.doesNotThrow(() => store.save({ durationMs: 30000 }));
    assert.deepEqual(store.load(), { durationMs: DEFAULT_DURATION, autoLaunch: false });
  });
});

test('未先调用 load 直接 save 也能正常工作', () => {
  withTempDir((dir) => {
    const filePath = path.join(dir, 'config.json');
    const store = createStore(filePath);
    store.save({ autoLaunch: true });
    assert.deepEqual(store.load(), { durationMs: DEFAULT_DURATION, autoLaunch: true });
  });
});
