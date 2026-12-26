import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkSummary, normalizePoolState, tradePosition, weekdaysBetween } from './trade-position.js';

const friday = Date.parse('2026-12-25T10:00:00Z');
const state = (entry, updatedAt = friday) => ({ updatedAt, items: { T: { asOf: '2026-12-25', check: 'ok', fromHigh: -20, above60: false, ...entry } } });

test('离高点不到 5% 是高位，不是回撤', () => {
  assert.match(tradePosition(state({ fromHigh: -0.3, above60: true }), 'T', null, friday), /接近一年高点，注意追高（12-25）/);
  assert.match(tradePosition(state({ fromHigh: -12.4, above60: true }), 'T', null, friday), /低 12%，仍在 60 日线上方/);
  assert.match(tradePosition(state({ fromHigh: -62 }), 'T', null, friday), /在 60 日线下方，比一年高点低 62%/);
});

test('没核对上、缺数据、过期都不给判断', () => {
  assert.match(tradePosition(state({ check: 'mismatch' }), 'T', null, friday), /待核对/);
  assert.match(tradePosition(state({ check: 'jump' }), 'T', null, friday), /待核对/);
  assert.match(tradePosition(state({ check: 'missing', fromHigh: null }), 'T', null, friday), /缺少日线/);
  assert.match(tradePosition(state({ stale: true }), 'T', null, friday), /数据过期，停在 12-25/);
  assert.match(tradePosition(state({}), 'T', null, Date.parse('2026-12-30T10:00:00Z')), /数据过期/);
  assert.match(tradePosition(state({ check: 'single' }), 'T', null, friday), /只有一个来源/);
});

test('接口拿不到时不退回手写标签', () => {
  assert.equal(tradePosition(null, 'T', { changePercent: 1 }, friday), '日线状态暂时拿不到');
  assert.equal(tradePosition(null, 'T', null, friday), '缺少行情，不判断');
  assert.equal(normalizePoolState({ success: false }), null);
  assert.equal(normalizePoolState({ success: true, items: {} }), null);
});

test('周末不算过期', () => {
  assert.equal(weekdaysBetween(friday, Date.parse('2026-12-28T10:00:00Z')), 0);
  assert.equal(weekdaysBetween(friday, Date.parse('2026-12-30T10:00:00Z')), 2);
});

test('健康卡片数得清', () => {
  const s = { updatedAt: friday, items: { a: { check: 'ok' }, b: { check: 'single' }, c: { check: 'jump' }, d: { check: 'missing' } } };
  const r = checkSummary(s, friday);
  assert.equal(r.ok, false);
  assert.match(r.text, /一致 1\/4 只，只有一个来源 1，待核对 1，缺日线 1/);
  assert.equal(checkSummary(null).ok, false);
});
