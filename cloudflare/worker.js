import { getQuotes } from "./quotes.js";
import { mobileFeed, mobileAnalyze } from "./mobile.js";
import { LOGIN_ORIGIN, isOpen, whoIs } from "./auth.js";

const QUOTE_CACHE_SECONDS = 60;
const POLICY_CACHE_SECONDS = 300;

const SECURITY_HEADERS = {
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
  "Strict-Transport-Security": "max-age=31536000",
};

function applyHeaders(headers, extra = {}) {
  const output = new Headers(headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) output.set(key, value);
  for (const [key, value] of Object.entries(extra)) output.set(key, value);
  output.delete("set-cookie");
  return output;
}

function jsonResponse(payload, status = 200, cacheControl = "no-store") {
  return new Response(JSON.stringify(payload), {
    status,
    headers: applyHeaders(
      { "Content-Type": "application/json; charset=utf-8" },
      { "Cache-Control": cacheControl },
    ),
  });
}

export function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let value = "";
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (character === '"') {
      if (quoted && text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (character === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((character === "\n" || character === "\r") && !quoted) {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(value);
      value = "";
      if (row.some((cell) => cell.length)) rows.push(row);
      row = [];
    } else {
      value += character;
    }
  }

  if (value.length || row.length) {
    row.push(value);
    if (row.some((cell) => cell.length)) rows.push(row);
  }
  if (!rows.length) return [];

  const headers = rows[0].map((header) => header.replace(/^\uFEFF/, "").trim());
  return rows.slice(1).map((cells) => Object.fromEntries(headers.map((header, index) => [header, cells[index] || ""])));
}

export function buildHealthPayload(poolRows) {
  const rows = poolRows.filter((row) => row.ticker);
  const markets = {};
  for (const row of rows) {
    const market = row.market || "美股";
    markets[market] = (markets[market] || 0) + 1;
  }
  return {
    ok: true,
    runtime: "cloudflare-workers",
    symbols: rows.length,
    markets,
    cacheSeconds: QUOTE_CACHE_SECONDS,
    policyEndpoint: "/api/policy",
  };
}

async function loadPool(request, env) {
  const assetUrl = new URL("/stock-pool.csv", request.url);
  const response = await env.ASSETS.fetch(new Request(assetUrl));
  if (!response.ok) throw new Error(`stock-pool.csv unavailable (${response.status})`);
  return parseCsvRows(await response.text());
}

async function loadDiscoverySignals(request, env) {
  const assetUrl = new URL("/discovery-signals.csv", request.url);
  const response = await env.ASSETS.fetch(new Request(assetUrl));
  if (!response.ok) throw new Error(`discovery-signals.csv unavailable (${response.status})`);
  return parseCsvRows(await response.text());
}

function mobileReferenceTickers(searchParams) {
  return new Set(
    String(searchParams.get("reference_ids") || "")
      .split(",")
      .map((value) => value.trim())
      .filter((value) => value.startsWith("ticker:"))
      .map((value) => value.slice("ticker:".length).trim().toUpperCase())
      .filter((value) => value && value.length <= 24),
  );
}

function mobileLimit(value) {
  const parsed = Number.parseInt(value || "6", 10);
  return Number.isFinite(parsed) ? Math.max(1, Math.min(parsed, 20)) : 6;
}

export function buildMobileBriefing(signalRows, poolRows, searchParams, now = new Date()) {
  const references = mobileReferenceTickers(searchParams);
  const companyNames = new Map(poolRows.filter((row) => row.ticker).map((row) => [row.ticker.trim().toUpperCase(), row.company || row.ticker]));
  const parseTickers = (value) => String(value || "").split(";").map((ticker) => ticker.trim().toUpperCase()).filter(Boolean);
  const rows = signalRows
    .filter((row) => row.signal_id && row.title)
    .filter((row) => !references.size || parseTickers(row.mapped_tickers).some((ticker) => references.has(ticker)))
    .sort((left, right) => String(right.created_at || right.date).localeCompare(String(left.created_at || left.date)))
    .slice(0, mobileLimit(searchParams.get("limit")));
  const latest = rows.map((row) => row.created_at || row.date).filter(Boolean).sort().at(-1) || null;
  return {
    schemaVersion: "1.0",
    generatedAt: now.toISOString(),
    dataFreshness: { state: !rows.length ? "unavailable" : !latest || now.getTime() - Date.parse(latest) > 900000 ? "stale" : "fresh", sourceUpdatedAt: latest, staleAfterSeconds: 900 },
    data: {
      matchMode: references.size ? "reference_tickers" : "latest_public_signals",
      requestedReferences: [...references].sort().map((ticker) => `ticker:${ticker}`),
      items: rows.map((row) => {
        const mapped = parseTickers(row.mapped_tickers);
        const related = references.size ? mapped.filter((ticker) => references.has(ticker)) : mapped;
        return {
          id: `signal:${row.signal_id}`,
          kind: "discovery_signal",
          title: row.title,
          summary: row.summary || "该信号尚未形成可展示摘要。",
          occurredAt: row.date || row.created_at || null,
          relevance: "possible",
          referenceObjects: related.slice(0, 12).map((ticker) => ({ id: `ticker:${ticker}`, type: "ticker", displayName: companyNames.get(ticker) || ticker })),
          source: { title: row.source_name || "未知来源", url: row.source_url || null, publishedAt: row.date || null },
          disclaimer: "这是公共研究线索，需由用户确认后才能加入个人研究，不构成投资建议。",
        };
      }),
    },
  };
}

// 任务每小时排一次，但 GitHub 实际一天只跑四次左右，隔 6 小时是常态
const POLICY_STALE_MS = 12 * 3600000;

export function selectPolicySnapshot(candidates, now = Date.now()) {
  const valid = candidates.filter(payload => payload?.index && Array.isArray(payload.drivers)
    && payload.drivers.length === 6 && Number.isFinite(Date.parse(payload.asOf)));
  valid.sort((a, b) => Date.parse(b.asOf) - Date.parse(a.asOf));
  if (!valid.length) throw new Error('No valid policy snapshot');
  const payload = valid[0];
  const stale = now - Date.parse(payload.asOf) > POLICY_STALE_MS;
  return { ...payload, sourceStatus: payload.status, status: 'scheduled_snapshot', stale,
    warning: stale ? '政策快照超过 12 小时未更新' : payload.warning || null,
    method: { ...payload.method, marketRefresh: '定时快照，每天更新几次；更新时间以数据源为准' } };
}

async function loadPolicySnapshot(request, env) {
  const responses = await Promise.allSettled([
    fetch('https://raw.githubusercontent.com/yaoleifly/ai-stock-pool/main/tpi-latest.json', {
      signal: AbortSignal.timeout(8000), cf: { cacheTtl: POLICY_CACHE_SECONDS, cacheEverything: true },
    }),
    env.ASSETS.fetch(new Request(new URL('/tpi-latest.json', request.url))),
  ]);
  const payloads = await Promise.allSettled(responses
    .filter(result => result.status === 'fulfilled' && result.value.ok)
    .map(result => result.value.json()));
  return selectPolicySnapshot(payloads.filter(result => result.status === 'fulfilled').map(result => result.value));
}

async function quoteFallback(request, env, reason) {
  const rows = await loadPool(request, env);
  const health = buildHealthPayload(rows);
  return jsonResponse({
    asOf: new Date().toISOString(),
    source: "static fallback",
    refreshSeconds: QUOTE_CACHE_SECONDS,
    requested: health.symbols,
    received: 0,
    markets: health.markets,
    missing: rows.map((row) => row.ticker).filter(Boolean).sort(),
    quotes: {},
    stale: true,
    warning: reason,
  });
}

async function handleApi(request, env) {
  const { pathname } = new URL(request.url);
  if (pathname === "/api/health") {
    try {
      return jsonResponse(buildHealthPayload(await loadPool(request, env)));
    } catch (error) {
      return jsonResponse({ ok: false, error: String(error) }, 500);
    }
  }
  if (pathname === "/api/quotes") {
    try {
      return jsonResponse(await getQuotes(await loadPool(request, env), request));
    } catch (error) {
      return quoteFallback(request, env, String(error));
    }
  }
  if (pathname === "/api/policy") {
    try {
      return jsonResponse(await loadPolicySnapshot(request, env));
    } catch {
      return jsonResponse({ status: 'error', error: '政策压力数据暂时不可用' }, 502);
    }
  }
  if (pathname === "/api/mobile/feed") {
    try { return jsonResponse(await mobileFeed(), 200, 'private, max-age=600'); }
    catch { return jsonResponse({ error: 'Feed unavailable', items: [] }, 503); }
  }
  if (pathname === "/api/mobile/briefing") {
    try {
      const [signals, poolRows] = await Promise.all([loadDiscoverySignals(request, env), loadPool(request, env)]);
      return jsonResponse(buildMobileBriefing(signals, poolRows, new URL(request.url).searchParams), 200, "private, max-age=900");
    } catch (error) {
      return jsonResponse({ schemaVersion: "1.0", error: { code: "DATA_UNAVAILABLE", message: "主动发现数据暂时不可用", retryable: true } }, 503);
    }
  }
  return jsonResponse({ error: "Not found" }, 404);
}

// 首页加一个每次都不同的 CSP nonce：Cloudflare 的 Bot Fight Mode 会往 HTML 里注入一段内联脚本，
// 它读到响应头里的 nonce 就会给那段脚本带上，这样不用放开 'unsafe-inline'。
const FALLBACK_CSP = "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com https://universe.monk.party; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://cloudflareinsights.com https://universe.monk.party; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; upgrade-insecure-requests";
export function withScriptNonce(response) {
  if (!(response.headers.get("content-type") || "").includes("text/html")) return response;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = btoa(String.fromCharCode(...bytes));
  const output = new Response(response.body, response);
  const csp = output.headers.get("content-security-policy") || FALLBACK_CSP;
  output.headers.set("content-security-policy", csp.replace(/script-src ([^;]*)/, (_, sources) => `script-src ${sources.trim()} 'nonce-${nonce}'`));
  output.headers.set("cache-control", "no-cache");
  return output;
}

// 2026-12-13 起股票池也挂在 monk.party/invest/pool/（Cloudflare 路由 monk.party/invest/pool* 指到这个 Worker）。
// 这里把前缀去掉再交给静态资源和 /api；页面里的资源和接口都写成相对路径，所以两个地址都能用。
// 只在 monk.party 上提供服务：登录 cookie 只有那里有。旧域名 stocks.mastersgo.cc、*.workers.dev 都转过去，
// 不然从那些地址能绕开登录。本地预览用 npx wrangler dev --host monk.party，或者加 --var REQUIRE_LOGIN:0。
const CANONICAL_ORIGIN = LOGIN_ORIGIN;
const HOME_HOST = new URL(LOGIN_ORIGIN).hostname;
const BASE_PATH = "/invest/pool";
export function stripBasePath(request, env = {}) {
  const url = new URL(request.url);
  if (url.hostname !== HOME_HOST && env.REQUIRE_LOGIN !== "0") {
    const cleanPath = url.pathname === BASE_PATH || url.pathname.startsWith(BASE_PATH + "/")
      ? url.pathname
      : `${BASE_PATH}${url.pathname === "/" ? "/" : url.pathname}`;
    const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;
    return { redirect: `${CANONICAL_ORIGIN}${cleanPath}${url.search}`, status };
  }
  if (url.pathname === BASE_PATH) return { redirect: `${url.origin}${BASE_PATH}/${url.search}`, status: 301 };
  if (!url.pathname.startsWith(BASE_PATH + "/")) return { request };
  url.pathname = url.pathname.slice(BASE_PATH.length);
  return { request: new Request(url, request) };
}

// 登录后才能看的内容只许这个人的浏览器缓存
function asPrivate(response) {
  const output = new Response(response.body, response);
  const cache = output.headers.get("cache-control") || "";
  output.headers.set("cache-control", cache.includes("immutable") ? cache.replace("public", "private") : "private, no-cache");
  return output;
}

// 没登录：首页给介绍和登录入口，其它一律 401
async function gate(url, env, who) {
  if (url.pathname !== "/" && url.pathname !== "/index.html") {
    return who === "unknown"
      ? jsonResponse({ error: "登录状态暂时查不到，请稍后再试" }, 503)
      : jsonResponse({ error: "登录 Monk 账号后才能用", login: `${LOGIN_ORIGIN}/me/?next=${BASE_PATH}/` }, 401);
  }
  const page = withScriptNonce(await env.ASSETS.fetch(new Request(new URL("/gate", url))));
  const output = new Response(page.body, { status: who === "unknown" ? 503 : page.status, headers: page.headers });
  output.headers.set("cache-control", "private, no-store");
  return output;
}

export default {
  async fetch(original, env) {
    const based = stripBasePath(original, env);
    if (based.redirect) return Response.redirect(based.redirect, based.status || 301);
    const request = based.request;
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: applyHeaders({}) });

    const open = isOpen(url.pathname);
    if (!open && env.REQUIRE_LOGIN !== "0") {
      const who = await whoIs(request);
      if (who !== "user") return gate(url, env, who);
    }
    if (url.pathname === '/api/mobile/analyze' && request.method === 'POST') {
      try { return await mobileAnalyze(request, env); } catch { return jsonResponse({error:{code:'AI_UNAVAILABLE',message:'AI 分析暂时不可用，请稍后重试。'}},502); }
    }
    if (!url.pathname.startsWith("/api/")) {
      // 首页经过 Worker 还要加 nonce：GET 和 HEAD 都照常交给静态资源
      const asset = await env.ASSETS.fetch(request);
      if (open) return asset;
      return asPrivate(url.pathname === "/" || url.pathname === "/index.html" ? withScriptNonce(asset) : asset);
    }
    if (request.method !== "GET") return jsonResponse({ error: "Method not allowed" }, 405);
    return handleApi(request, env);
  },
};
