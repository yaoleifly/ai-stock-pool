// 研究入口：2026-12-13 起股市挖掘机搬到 monk.party/invest（服务器上的 Monk API，所有人免费），
// 这里把标的和待验证问题拼成一段题目，用 ?q= 预填进挖掘机，用户确认后才开挖。
// 工作台基址统一指向 monk.party/invest，用于打开历史保存的报告链接（reportUrl）。
const PREVIEW_WORKBENCH = 'https://super-digger-linked-preview.mastergo.workers.dev';
const WORKBENCH = 'https://monk.party/invest';
export const DIGGER = 'https://monk.party/invest/';
export function workbenchOrigin(preview) { return preview ? PREVIEW_WORKBENCH : WORKBENCH; }
export function researchTopic(stock, includeQuestion = true) {
  const name = String(stock.company || '').slice(0,160), ticker = String(stock.ticker || '').slice(0,24);
  const theme = String(stock.category || '').slice(0,160);
  const q = includeQuestion ? String(stock.key_focus || '核对增长动力、订单与主要风险').slice(0,1500) : '核对增长动力、订单与主要风险';
  return `${name}${ticker && ticker !== name ? `（${ticker}）` : ''}${theme ? `，产业主题：${theme}` : ''}。要验证的问题：${q}`;
}
export function makeResearchUrl(stock, preview, includeQuestion = true) {
  return `${DIGGER}?q=${encodeURIComponent(researchTopic(stock, includeQuestion))}`;
}
export function parseResearchReturn(hash) {
  try {
    if (!hash.startsWith('#research=') || hash.length > 1500) return null;
    const data = JSON.parse(decodeURIComponent(hash.slice(10)));
    if (!data || typeof data.ticker !== 'string' || !/^[A-Za-z0-9.^=-]{1,24}$/.test(data.ticker)) return null;
    if (data.reportId !== undefined && (!Number.isSafeInteger(data.reportId) || data.reportId <= 0 || typeof data.preview !== 'boolean')) return null;
    return { ticker: data.ticker, ...(data.reportId ? { reportId: data.reportId, preview: data.preview } : {}) };
  } catch { return null; }
}
export function reportUrl(entry) { return `${workbenchOrigin(entry.preview)}/#/?report=${entry.reportId}`; }
export function readLinks(storage) {
  try {
    const data = JSON.parse(storage.getItem('mastersgo-report-links-v1') || '[]');
    return Array.isArray(data) ? data.filter(x => x && parseResearchReturn('#research=' + encodeURIComponent(JSON.stringify(x)))?.reportId).slice(0,100) : [];
  } catch { return []; }
}
export function saveLink(storage, entry) {
  const next = [entry, ...readLinks(storage).filter(x => x.reportId !== entry.reportId || x.preview !== entry.preview)].slice(0,100);
  try { storage.setItem('mastersgo-report-links-v1', JSON.stringify(next)); return true; } catch { return false; }
}
