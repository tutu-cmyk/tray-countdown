'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { MAX_MS, formatRemaining, clampDuration, fromParts, toParts, pad2 } = require('../src/shared/format.js');

test('clampDuration 归一化负数 / NaN / 非数值', () => {
  assert.equal(clampDuration(-1), 0);
  assert.equal(clampDuration(Number.NaN), 0);
  assert.equal(clampDuration('abc'), 0);
  assert.equal(clampDuration(undefined), 0);
  assert.equal(clampDuration(null), 0);
  assert.equal(clampDuration(Infinity), 0);
  assert.equal(clampDuration(-Infinity), 0);
});

test('clampDuration 取整并截断到 99:59:59 上限', () => {
  assert.equal(clampDuration(0), 0);
  assert.equal(clampDuration(1000.9), 1000);
  assert.equal(MAX_MS, ((99 * 60 + 59) * 60 + 59) * 1000);
  assert.equal(clampDuration(MAX_MS), MAX_MS);
  assert.equal(clampDuration(MAX_MS + 1), MAX_MS);
  assert.equal(clampDuration(MAX_MS * 10), MAX_MS);
});

test('formatRemaining 不足 1 小时输出 MM:SS', () => {
  assert.equal(formatRemaining(0), '00:00');
  assert.equal(formatRemaining(1000), '00:01');
  assert.equal(formatRemaining(5000), '00:05');
  assert.equal(formatRemaining(59000), '00:59');
  assert.equal(formatRemaining(60000), '01:00');
  assert.equal(formatRemaining(599000), '09:59');
  assert.equal(formatRemaining(59999), '01:00');
  assert.equal(formatRemaining(3599000), '59:59');
});

test('formatRemaining 达到 1 小时输出 HH:MM:SS', () => {
  assert.equal(formatRemaining(3600000), '01:00:00');
  assert.equal(formatRemaining(3599999), '01:00:00');
  assert.equal(formatRemaining(3661000), '01:01:01');
  assert.equal(formatRemaining(MAX_MS), '99:59:59');
});

test('formatRemaining 向上取整到秒', () => {
  assert.equal(formatRemaining(1), '00:01');
  assert.equal(formatRemaining(999), '00:01');
  assert.equal(formatRemaining(1000), '00:01');
  assert.equal(formatRemaining(1001), '00:02');
  assert.equal(formatRemaining(3600001), '01:00:01');
});

test('formatRemaining 处理非法与非正数输入', () => {
  assert.equal(formatRemaining(-1000), '00:00');
  assert.equal(formatRemaining(Number.NaN), '00:00');
  assert.equal(formatRemaining(undefined), '00:00');
});

test('fromParts 按 时/分/秒 折算毫秒', () => {
  assert.equal(fromParts(0, 0, 0), 0);
  assert.equal(fromParts(0, 5, 0), 300000);
  assert.equal(fromParts(1, 2, 3), 3723000);
  assert.equal(fromParts(0, 0, 1), 1000);
  assert.equal(fromParts(99, 59, 59), MAX_MS);
});

test('fromParts 处理非法值与越界', () => {
  assert.equal(fromParts(-1, -1, -1), 0);
  assert.equal(fromParts('abc', 'x', 'y'), 0);
  assert.equal(fromParts(1.9, 2.9, 3.9), 3723000);
  assert.equal(fromParts(100, 0, 0), MAX_MS);
  assert.equal(fromParts(0, 6000, 0), MAX_MS);
});

test('toParts 与 pad2 输出各段数值', () => {
  assert.deepEqual(toParts(3661999), { hours: 1, minutes: 1, seconds: 2 });
  assert.deepEqual(toParts(0), { hours: 0, minutes: 0, seconds: 0 });
  assert.equal(pad2(7), '07');
  assert.equal(pad2(0), '00');
  assert.equal(pad2(59), '59');
});
