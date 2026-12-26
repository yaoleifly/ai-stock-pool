import test from "node:test";
import assert from "node:assert/strict";
import { pendingHtml, pendingView } from "./pool-pending.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const href = (u) => (/^https:/.test(u) ? u : "");
const file = { runs: 3, items: [
  { ticker: "AMD", company: "AMD <b>", market: "美股", chain_layer: "上游", category: "半导体", runs: 4, score: 52, stories: [{ title: "<img>", url: "https://e.com/1" }, { title: "坏链接", url: "javascript:alert(1)" }] },
  { ticker: "HPE", company: "HPE", market: "美股", runs: 3, score: 40 },
  { ticker: "NVDA", company: "NVIDIA", market: "美股" },
] };

test("已在池里、点过的不再列出来", () => {
  const view = pendingView(file, { admin: true, added: [{ ticker: "HPE" }, { ticker: "NVDA" }], rejected: ["AMD", "OLD"] }, ["NVDA"]);
  assert.deepEqual([view.waiting, view.added.map((r) => r.ticker), view.rejected], [[], ["HPE"], ["AMD"]]);
});

test("普通用户看得到提名，没有按钮；没有提名就什么都不显示", () => {
  const html = pendingHtml(pendingView(file, { admin: false, added: [], rejected: ["HPE"] }, ["NVDA"]), { esc, href });
  assert.match(html, /AMD/);
  assert.doesNotMatch(html, /<button|HPE|不要/);
  assert.equal(pendingHtml(pendingView({}, null, []), { esc, href }), "");
});

test("管理员有按钮；文字转义，坏链接不放", () => {
  const html = pendingHtml(pendingView(file, { admin: true }, ["NVDA"]), { esc, href });
  assert.match(html, /data-pending="AMD" data-do="add"/);
  assert.doesNotMatch(html, /<img>|<b>|javascript:/);
  assert.match(pendingHtml(pendingView({ items: [] }, { admin: true }, []), { esc, href }), /现在没有/);
});
