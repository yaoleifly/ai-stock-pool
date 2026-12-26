// 2026-12-25 起股票池要登录 Monk 账号才能用。账号在 monk.party 那边（monk-server 的 /me/api），
// 这里只拿访客的会话 cookie 去问一句「是谁」，自己不存账号，也不解析 cookie 内容。
export const LOGIN_ORIGIN = "https://monk.party";
const WHOAMI = `${LOGIN_ORIGIN}/me/api/whoami`;
const KEEP_MS = 60_000; // 同一个会话一分钟内不重复问；退出登录最多晚一分钟生效
const KEEP_MAX = 2000;
const seen = new Map();

export function sessionToken(request) {
  const match = (request.headers.get("cookie") || "").match(/(?:^|;\s*)monk_session=([A-Za-z0-9_-]{20,100})(?:;|$)/);
  return match ? match[1] : null;
}

/** 返回 "user" / "guest" / "unknown"（账号服务没答上来；调用方一律按不放行处理）。 */
export async function whoIs(request, now = Date.now()) {
  const token = sessionToken(request);
  if (!token) return "guest";
  if ((seen.get(token) || 0) > now) return "user";
  const headers = { cookie: `monk_session=${token}`, accept: "application/json" };
  const ip = request.headers.get("cf-connecting-ip");
  if (ip) headers["x-real-ip"] = ip;
  try {
    const response = await fetch(WHOAMI, { headers, redirect: "manual", signal: AbortSignal.timeout(6000) });
    if (!response.ok) return "unknown";
    const payload = await response.json();
    if (payload?.success !== true) return "unknown";
    if (!payload.user) { seen.delete(token); return "guest"; }
  } catch {
    return "unknown";
  }
  if (seen.size >= KEEP_MAX) seen.clear();
  seen.set(token, now + KEEP_MS);
  return "user";
}

// 不登录也能拿到的：登录页要用的样式、字体、图标，给搜索引擎的几个文件，和只有数量的 /api/health。
// 没列在这里的一律要登录，新加的数据文件默认就是关着的。
const OPEN_FILES = new Set([
  "/styles.css", "/monk-skin.css", "/monk-dark.css", "/monk-dark-fix.css", "/monk-pixel.css",
  "/brand.svg", "/og.png", "/robots.txt", "/sitemap.xml", "/llms.txt", "/api/health",
]);
export function isOpen(pathname) {
  return OPEN_FILES.has(pathname) || /^\/(ui|vendor)\/[A-Za-z0-9._/-]+$/.test(pathname);
}
