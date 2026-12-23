'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { clampDuration } = require('./shared/format.js');

const DEFAULTS = { durationMs: 5 * 60 * 1000, autoLaunch: false };

// 字段非法（缺失、非数值、负数）视为配置损坏，回落默认时长而不是 0
function normalizeDuration(value) {
  const valid = typeof value === 'number' && Number.isFinite(value) && value >= 0;
  return valid ? clampDuration(value) : DEFAULTS.durationMs;
}

function normalizeAutoLaunch(value) {
  return typeof value === 'boolean' ? value : DEFAULTS.autoLaunch;
}

function createStore(filePath) {
  let cached = null;

  function normalize(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    return {
      durationMs: normalizeDuration(source.durationMs),
      autoLaunch: normalizeAutoLaunch(source.autoLaunch)
    };
  }

  function load() {
    let next = { ...DEFAULTS };
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        next = normalize(parsed);
      }
    } catch {
      // 文件不存在或内容损坏时静默回落默认值
    }
    cached = next;
    return { ...cached };
  }

  function save(partial) {
    const current = cached || load();
    const patch = partial && typeof partial === 'object' ? partial : {};
    const next = { ...current };

    if ('durationMs' in patch) {
      next.durationMs = normalizeDuration(patch.durationMs);
    }
    if ('autoLaunch' in patch) {
      next.autoLaunch = normalizeAutoLaunch(patch.autoLaunch);
    }

    cached = next;
    try {
      const tempPath = `${filePath}.tmp`;
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      // 先写临时文件再 rename，避免写入中断留下半截配置
      fs.writeFileSync(tempPath, JSON.stringify(next), 'utf8');
      fs.renameSync(tempPath, filePath);
    } catch {
      // 配置写入失败不影响计时主流程
    }
  }

  return { load, save };
}

module.exports = { createStore };
