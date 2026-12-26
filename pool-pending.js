// 股票列表顶上的「待确认」：主动发现连续几次达标的池外股票（pool-pending.json，每日任务写）+ 管理员点过的决定（monk-server）。
// 普通用户只看得到提名和理由，入池 / 不要只有管理员能点，权限在服务器上判断。

export function pendingView(file, decisions, poolTickers) {
  const inPool = new Set(poolTickers);
  const items = Array.isArray(file?.items) ? file.items.filter((item) => item?.ticker && item.company) : [];
  const added = (Array.isArray(decisions?.added) ? decisions.added : []).filter((row) => row?.ticker && !inPool.has(row.ticker));
  const rejected = Array.isArray(decisions?.rejected) ? decisions.rejected : [];
  const done = new Set([...added.map((row) => row.ticker), ...rejected]);
  return {
    admin: decisions?.admin === true,
    runs: Number(file?.runs) || 3,
    waiting: items.filter((item) => !inPool.has(item.ticker) && !done.has(item.ticker)),
    added,
    // 只列还在名单上的，过期的提名不用再管
    rejected: items.filter((item) => rejected.includes(item.ticker) && !inPool.has(item.ticker)).map((item) => item.ticker),
  };
}

export function pendingHtml(view, { esc, href, busy = "", error = "" }) {
  const { admin, waiting, added, rejected } = view;
  if (!waiting.length && !added.length && !(admin && rejected.length)) {
    return admin ? `<section class="pend-box"><p class="pending-note">待确认：现在没有。池外的股票连续 ${view.runs} 次更新都被新闻点名，会自动出现在这里。</p></section>` : "";
  }
  const off = busy ? " disabled" : "";
  const button = (ticker, action, label, primary) => `<button type="button" class="btn${primary ? " primary" : ""}" data-pending="${esc(ticker)}" data-do="${action}" aria-label="${esc(ticker)} ${label}"${off}>${label}</button>`;
  const cards = waiting.map((item) => {
    const stories = (Array.isArray(item.stories) ? item.stories : []).slice(0, 3).map((story) => {
      const url = href(story?.url || "");
      const title = esc(story?.title || "");
      return `<li>${url ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${title}</a>` : title}</li>`;
    }).join("");
    const place = [item.market, item.chain_layer, item.category].filter(Boolean).map(esc).join(" · ");
    const runs = Number(item.runs) || 0;
    return `<article class="pending-item">
      <div class="pending-main">
        <h3><strong>${esc(item.ticker)}</strong>${esc(item.company)}</h3>
        <p>${place}${runs ? `，连续 ${runs} 次更新被新闻点名` : ""}，发现分数 ${Number(item.score) || 0}</p>
        <ul>${stories}</ul>
      </div>
      ${admin ? `<div class="pending-do">${button(item.ticker, "add", "入池", true)}${button(item.ticker, "reject", "不要")}</div>` : ""}
    </article>`;
  }).join("");
  const undo = (ticker) => (admin ? ` <button type="button" class="pending-undo" data-pending="${esc(ticker)}" data-do="undo" aria-label="撤回 ${esc(ticker)}"${off}>撤回</button>` : "");
  return `<section class="pend-box" aria-label="待确认">
    ${waiting.length ? `<header><h2>待确认</h2><p>主动发现提名的，还没入池。${admin ? "点「入池」后加进列表。" : "由 Monk 看过再决定。"}</p></header>${cards}` : ""}
    ${added.length ? `<p class="pending-note">刚入池：${added.map((row) => `${esc(row.ticker)}${undo(row.ticker)}`).join("，")}。行情和日线状态在下一次每日更新后补上。</p>` : ""}
    ${admin && rejected.length ? `<p class="pending-note">不要的：${rejected.map((ticker) => `${esc(ticker)}${undo(ticker)}`).join("，")}</p>` : ""}
    ${error ? `<p class="pending-error" role="alert">${esc(error)}</p>` : ""}
  </section>`;
}
