import { createHash } from "node:crypto";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const output = resolve(root, "dist");
const files = [
  "index.html",
  "gate.html",
  "app.js",
  "pool.css",
  "og.png",
  "robots.txt",
  "sitemap.xml",
  "llms.txt",
  "brand.svg",
  "research-bridge.js",
  "trade-position.js",
  "pool-pending.js",
  "stock-pool.csv",
  "discovery-candidates.csv",
  "discovery-signals.csv",
  "arxiv-papers.csv",
  "discovery-history.csv",
  "discovery-status.json",
  "pool-pending.json",
  "tpi-latest.json",
  "institutional-crowding-history.json",
];

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

for (const file of files) {
  await cp(resolve(root, file), resolve(output, file));
}

await cp(resolve(root, "reports"), resolve(output, "reports"), { recursive: true });
// 第三方库放在自己站上（不在运行时依赖 unpkg 等公共 CDN）；文件名带版本号，升级时换文件名
await cp(resolve(root, "vendor"), resolve(output, "vendor"), { recursive: true });
// Monk v3 主题 / 星球 / 动效层（同步自 monk-server/web/assets/ui）
await cp(resolve(root, "ui"), resolve(output, "ui"), { recursive: true });

// app.js / pool.css / ui/* 加内容指纹：文件一改网址就变，所以可以让浏览器长期缓存
const sha = (buf, enc = "hex") => createHash("sha256").update(buf).digest(enc);
const fingerprintAssets = [
  "app.js",
  "pool.css",
  "ui/theme.css",
  "ui/monk-cosmos.css",
  "ui/monk-motion.css",
  "ui/monk-motion.js",
  "ui/monk-sky.js",
];
const assetVersions = new Map();
for (const asset of fingerprintAssets) {
  assetVersions.set(asset, sha(await readFile(resolve(output, asset))).slice(0, 10));
}
const applyFingerprints = (source) => {
  let result = source;
  for (const [asset, version] of assetVersions.entries()) {
    result = result.replace(
      new RegExp(`(["'])${asset.replace(/[.-]/g, "\\$&")}(\\?v=[^"']*)?\\1`, "g"),
      (_, q) => `${q}${asset}?v=${version}${q}`,
    );
  }
  return result;
};

const html = applyFingerprints(await readFile(resolve(output, "index.html"), "utf8"));
await writeFile(resolve(output, "index.html"), html);

// 登录页：填上股票池里现在有多少只，并指纹化本地 ui/* 资源
const { buildHealthPayload, parseCsvRows } = await import("../cloudflare/worker.js");
const { markets } = buildHealthPayload(parseCsvRows(await readFile(resolve(root, "stock-pool.csv"), "utf8")));
const gate = applyFingerprints(
  (await readFile(resolve(output, "gate.html"), "utf8"))
    .replace("{{US}} 只", `${markets["美股"] || 0} 只`)
    .replace("{{A}} 只", `${markets["A股"] || 0} 只`),
);
await writeFile(resolve(output, "gate.html"), gate);

// 安全响应头（静态文件；/api/* 由 Worker 自己加）
const inlineHashes = [...(html + gate).matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
  .filter((m) => !/\bsrc\s*=/.test(m[1] || "") && !/type\s*=\s*["']?application\/(ld\+)?json/i.test(m[1] || "") && m[2].trim())
  .map((m) => `'sha256-${sha(m[2], "base64")}'`)
  .filter((hash, i, all) => all.indexOf(hash) === i);
const csp = [
  "default-src 'self'",
  // universe.monk.party：monk 宇宙统一切换菜单（/switcher.js）和它读的 /api/universe
  `script-src 'self' https://static.cloudflareinsights.com https://universe.monk.party ${inlineHashes.join(" ")}`.trim(),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://cloudflareinsights.com https://universe.monk.party",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  "upgrade-insecure-requests",
].join("; ");
const LONG = "public, max-age=31536000, immutable";
const headers = `# 由 scripts/build-static.mjs 生成
/*
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Content-Security-Policy: ${csp}
/vendor/*
  Cache-Control: ${LONG}
/app.js
  Cache-Control: ${LONG}
/pool.css
  Cache-Control: ${LONG}
/ui/*
  Cache-Control: ${LONG}
/og.png
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/brand.svg
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
`;
await writeFile(resolve(output, "_headers"), headers);

console.log(`Built Cloudflare static bundle: ${files.length} files + reports/ + vendor/, _headers written`);
