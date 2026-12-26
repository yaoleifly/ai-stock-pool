// 「交易位置」只看每天重算的日线状态（monk-server 的 /invest/pool-state），不再读 stock-pool.csv 里 6 月手写的 market_state。
// 两个行情来源对不上、有异常跳变、过期或缺数据时直接说明，不给判断。
const DAY = 86_400_000;

// 两个时间点之间隔了几个完整的工作日（周五到周一是 0）
export function weekdaysBetween(from, to) {
  const start = Math.floor(from / DAY);
  const end = Math.floor(to / DAY);
  let count = 0;
  for (let day = start + 1; day < end && count < 30; day += 1) {
    const weekday = new Date(day * DAY).getUTCDay();
    if (weekday !== 0 && weekday !== 6) count += 1;
  }
  return count;
}

export function normalizePoolState(payload) {
  const items = payload?.success && payload.items && typeof payload.items === "object" ? payload.items : null;
  const updatedAt = Number(payload?.updatedAt);
  return items && updatedAt > 0 ? { items, updatedAt } : null;
}

export function isExpired(poolState, now = Date.now()) {
  return weekdaysBetween(poolState.updatedAt, now) > 1;
}

const HOLD = {
  mismatch: "数据待核对，两个来源的收盘价对不上",
  jump: "数据待核对，日线有异常跳变",
  short: "上市时间太短，不判断",
  missing: "缺少日线，不判断",
};

function intraday(quote) {
  if (!quote || !Number.isFinite(quote.changePercent)) return "缺少行情，不判断";
  if (quote.changePercent > 4) return "今天涨得多，日线状态暂时拿不到";
  if (quote.changePercent < -4) return "今天跌得多，日线状态暂时拿不到";
  return "日线状态暂时拿不到";
}

export function tradePosition(poolState, ticker, quote, now = Date.now()) {
  const entry = poolState?.items?.[ticker];
  if (!entry) return intraday(quote);
  const date = String(entry.asOf || "").slice(5);
  if (HOLD[entry.check]) return HOLD[entry.check];
  if (entry.stale || isExpired(poolState, now)) return `数据过期，停在 ${date || "未知日期"}`;
  if (!Number.isFinite(entry.fromHigh)) return HOLD.missing;
  const drop = Math.abs(Math.round(entry.fromHigh));
  const position = entry.fromHigh >= -5
    ? "接近一年高点，注意追高"
    : entry.above60
      ? `比一年高点低 ${drop}%，仍在 60 日线上方`
      : `在 60 日线下方，比一年高点低 ${drop}%`;
  return `${position}（${date}${entry.check === "single" ? "，只有一个来源" : ""}）`;
}

// 数据健康卡片用：每种核对结果各有几只
export function checkSummary(poolState, now = Date.now()) {
  if (!poolState) return { text: "日线核对：暂时拿不到", ok: false };
  const entries = Object.values(poolState.items);
  const count = (...checks) => entries.filter((entry) => checks.includes(entry.check)).length;
  const bad = count("mismatch", "jump");
  const missing = count("missing", "short");
  const single = count("single");
  const expired = isExpired(poolState, now);
  const parts = [`日线两个来源一致 ${count("ok")}/${entries.length} 只`];
  if (single) parts.push(`只有一个来源 ${single}`);
  if (bad) parts.push(`待核对 ${bad}`);
  if (missing) parts.push(`缺日线 ${missing}`);
  if (expired) parts.push("已过期");
  return { text: parts.join("，"), ok: !bad && !missing && !expired };
}
