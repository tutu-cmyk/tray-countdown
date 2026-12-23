'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { CountdownTimer } = require('../src/timer.js');
const { MAX_MS } = require('../src/shared/format.js');

test('初始状态为 idle，snapshot 返回完整结构', () => {
  const timer = new CountdownTimer({ durationMs: 5000 });
  assert.equal(timer.status, 'idle');
  assert.equal(timer.durationMs, 5000);
  assert.equal(timer.remainingMs(0), 5000);
  assert.deepEqual(timer.snapshot(0), { status: 'idle', durationMs: 5000, remainingMs: 5000 });
});

test('默认构造时长为 0', () => {
  const timer = new CountdownTimer();
  assert.equal(timer.status, 'idle');
  assert.equal(timer.durationMs, 0);
});

test('durationMs 为 0 时 start 不生效', () => {
  const timer = new CountdownTimer({ durationMs: 0 });
  assert.equal(timer.start(1000), false);
  assert.equal(timer.status, 'idle');
  assert.equal(timer.remainingMs(1000), 0);
});

test('完整状态迁移链路：idle → running → paused → running → ringing → idle', () => {
  const timer = new CountdownTimer({ durationMs: 60000 });

  assert.equal(timer.start(1000), true);
  assert.equal(timer.status, 'running');

  assert.equal(timer.pause(11000), true);
  assert.equal(timer.status, 'paused');
  assert.equal(timer.remainingMs(999999), 50000);

  assert.equal(timer.resume(30000), true);
  assert.equal(timer.status, 'running');
  assert.equal(timer.remainingMs(30000), 50000);

  assert.equal(timer.tick(79999), false);
  assert.equal(timer.status, 'running');

  assert.equal(timer.tick(80000), true);
  assert.equal(timer.status, 'ringing');
  assert.equal(timer.remainingMs(80000), 0);

  assert.equal(timer.acknowledge(), true);
  assert.equal(timer.status, 'idle');
  assert.equal(timer.durationMs, 60000);
  assert.equal(timer.remainingMs(80000), 60000);
});

test('remainingMs 按绝对结束时间戳计算，不受调用时刻顺序影响', () => {
  const start = 1700000000000;
  const timer = new CountdownTimer({ durationMs: 10 * 60 * 1000 });
  timer.start(start);

  assert.equal(timer.remainingMs(start), 600000);
  assert.equal(timer.remainingMs(start + 120000), 480000);
  assert.equal(timer.remainingMs(start + 599999), 1);
  assert.equal(timer.remainingMs(start + 600000), 0);
  assert.equal(timer.remainingMs(start + 6000000), 0);
  assert.equal(timer.remainingMs(start - 5000), 605000);
});

test('tick 到点转入 ringing 且只触发一次', () => {
  const timer = new CountdownTimer({ durationMs: 1000 });
  timer.start(0);
  assert.equal(timer.tick(999), false);
  assert.equal(timer.tick(1000), true);
  assert.equal(timer.status, 'ringing');
  assert.equal(timer.tick(5000), false);
  assert.equal(timer.status, 'ringing');
});

test('非 running 状态下非法迁移全部返回 false 且状态不变', () => {
  const timer = new CountdownTimer({ durationMs: 10000 });

  assert.equal(timer.pause(0), false);
  assert.equal(timer.resume(0), false);
  assert.equal(timer.acknowledge(), false);
  assert.equal(timer.reset(), false);
  assert.equal(timer.tick(999999), false);
  assert.equal(timer.status, 'idle');

  timer.start(0);
  assert.equal(timer.start(0), false);
  assert.equal(timer.resume(0), false);
  assert.equal(timer.acknowledge(), false);
  assert.equal(timer.status, 'running');

  timer.pause(1000);
  assert.equal(timer.start(1000), false);
  assert.equal(timer.pause(2000), false);
  assert.equal(timer.tick(999999), false);
  assert.equal(timer.status, 'paused');

  timer.resume(2000);
  assert.equal(timer.start(2000), false);
  assert.equal(timer.tick(200000), true);
  assert.equal(timer.status, 'ringing');
  assert.equal(timer.start(200000), false);
  assert.equal(timer.pause(200000), false);
  assert.equal(timer.resume(200000), false);
  assert.equal(timer.status, 'ringing');
});

test('reset 从 running / paused / ringing 回到 idle 且保留时长', () => {
  const running = new CountdownTimer({ durationMs: 30000 });
  running.start(0);
  assert.equal(running.reset(), true);
  assert.equal(running.status, 'idle');
  assert.equal(running.durationMs, 30000);
  assert.equal(running.remainingMs(1000), 30000);

  const paused = new CountdownTimer({ durationMs: 30000 });
  paused.start(0);
  paused.pause(5000);
  assert.equal(paused.reset(), true);
  assert.equal(paused.status, 'idle');
  assert.equal(paused.durationMs, 30000);
  assert.equal(paused.remainingMs(1000), 30000);

  const ringing = new CountdownTimer({ durationMs: 30000 });
  ringing.start(0);
  ringing.tick(30000);
  assert.equal(ringing.reset(), true);
  assert.equal(ringing.status, 'idle');
  assert.equal(ringing.durationMs, 30000);
});

test('pause 冻结剩余时间，resume 后按冻结值重新计算结束时间', () => {
  const timer = new CountdownTimer({ durationMs: 60000 });
  timer.start(0);
  assert.equal(timer.pause(20000), true);
  assert.equal(timer.remainingMs(20000), 40000);
  assert.equal(timer.remainingMs(99999999), 40000);
  assert.equal(timer.resume(100000), true);
  assert.equal(timer.remainingMs(100000), 40000);
  assert.equal(timer.remainingMs(120000), 20000);
  assert.equal(timer.tick(139999), false);
  assert.equal(timer.tick(140000), true);
  assert.equal(timer.status, 'ringing');
});

test('pause 时已过点则冻结为 0', () => {
  const timer = new CountdownTimer({ durationMs: 5000 });
  timer.start(0);
  assert.equal(timer.pause(9000), true);
  assert.equal(timer.remainingMs(9000), 0);
});

test('setDuration 仅 idle 生效', () => {
  const timer = new CountdownTimer({ durationMs: 1000 });
  assert.equal(timer.setDuration(30000), true);
  assert.equal(timer.durationMs, 30000);

  timer.start(0);
  assert.equal(timer.setDuration(60000), false);
  assert.equal(timer.durationMs, 30000);

  timer.pause(1000);
  assert.equal(timer.setDuration(60000), false);
  assert.equal(timer.durationMs, 30000);

  timer.resume(1000);
  timer.tick(999999);
  assert.equal(timer.setDuration(60000), false);
  assert.equal(timer.durationMs, 30000);

  timer.reset();
  assert.equal(timer.setDuration(5000), true);
  assert.equal(timer.durationMs, 5000);
});

test('setDuration 归一化非法值，并 clamp 到 99:59:59 上限', () => {
  const timer = new CountdownTimer();

  assert.equal(timer.setDuration(-100), true);
  assert.equal(timer.durationMs, 0);

  assert.equal(timer.setDuration(Number.NaN), true);
  assert.equal(timer.durationMs, 0);

  assert.equal(timer.setDuration('abc'), true);
  assert.equal(timer.durationMs, 0);

  assert.equal(timer.setDuration(1000.9), true);
  assert.equal(timer.durationMs, 1000);

  assert.equal(timer.setDuration(MAX_MS + 5000), true);
  assert.equal(timer.durationMs, MAX_MS);
  assert.equal(timer.durationMs, ((99 * 60 + 59) * 60 + 59) * 1000);

  timer.start(0);
  assert.equal(timer.remainingMs(0), MAX_MS);
});

test('构造时的时长同样被 clamp', () => {
  assert.equal(new CountdownTimer({ durationMs: MAX_MS + 1 }).durationMs, MAX_MS);
  assert.equal(new CountdownTimer({ durationMs: -5 }).durationMs, 0);
});

test('snapshot 在各状态下返回一致的剩余时间', () => {
  const timer = new CountdownTimer({ durationMs: 20000 });

  assert.deepEqual(timer.snapshot(0), { status: 'idle', durationMs: 20000, remainingMs: 20000 });

  timer.start(1000);
  assert.deepEqual(timer.snapshot(11000), {
    status: 'running',
    durationMs: 20000,
    remainingMs: 10000
  });

  timer.pause(11000);
  assert.deepEqual(timer.snapshot(999999), {
    status: 'paused',
    durationMs: 20000,
    remainingMs: 10000
  });

  timer.resume(500000);
  timer.tick(999999);
  assert.deepEqual(timer.snapshot(999999), {
    status: 'ringing',
    durationMs: 20000,
    remainingMs: 0
  });
});
