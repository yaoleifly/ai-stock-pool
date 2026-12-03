#!/usr/bin/env node
// 从亮色样式表自动推出 Monk 黑夜样式（2026-12-04）
// 用法：node scripts/gen-dark.mjs <输出.css> <输入1.css> [输入2.css ...] [--prefix "html.dark"]
// 做法：把每条带颜色的声明复制一份，选择器前加 html.dark，颜色按用途换成黑夜版：
//   背景（background / --bg 一类变量）：浅 → Monk 深色面板；本来就深的稍微提亮
//   文字（color / fill / stroke / --ink 一类变量）：深 → 浅；彩色文字提亮
//   线（border / outline / --line 一类变量）：浅灰线 → 深色里的细线
// 只输出颜色，不碰布局；生成结果再由人看截图微调（微调写在 monk-dark-fix.css 一类单独文件里）。
import { readFileSync, writeFileSync } from "node:fs";

const args = process.argv.slice(2);
const pi = args.indexOf("--prefix");
const PREFIX = pi >= 0 ? args.splice(pi, 2)[1] : "html.dark";
const [out, ...inputs] = args;
if (!out || !inputs.length) { console.error("usage: gen-dark.mjs out.css in.css ..."); process.exit(2); }

// ---------- 颜色 ----------
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
function rgb2oklch([r, g, b]) {
  [r, g, b] = [r, g, b].map((v) => toLin(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(A, B), Math.atan2(B, A)];
}
function oklch2rgb([L, C, H]) {
  const A = C * Math.cos(H), B = C * Math.sin(H);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const b = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return [r, g, b].map((v) => Math.round(clamp(toSrgb(clamp(v, 0, 1)), 0, 1) * 255));
}
function parseColor(t) {
  let m;
  if ((m = t.match(/^#([0-9a-f]{3,8})$/i))) {
    let h = m[1];
    if (h.length === 3 || h.length === 4) h = [...h].map((c) => c + c).join("");
    const n = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    return { rgb: n, a };
  }
  if ((m = t.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?|var\([^)]*\)))?\s*\)$/i))) {
    let a = 1, raw = m[4];
    if (raw && !raw.startsWith("var")) a = raw.endsWith("%") ? parseFloat(raw) / 100 : parseFloat(raw);
    return { rgb: [+m[1], +m[2], +m[3]], a, alphaRaw: raw && raw.startsWith("var") ? raw : null };
  }
  return null;
}
const fmt = ([r, g, b], a, alphaRaw) =>
  alphaRaw ? `rgb(${r} ${g} ${b} / ${alphaRaw})` : a >= 1 ? "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("") : `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`;

function darkOf(c, role) {
  let [L, C, H] = rgb2oklch(c.rgb);
  // 浅底上用来压一层的「半透明深色」（细线、悬停底色）：黑夜里换成半透明白，否则在深底上看不见
  if (c.a < 0.4 && L < 0.5 && role !== "text" && !c.alphaRaw) return fmt([255, 255, 255], Math.min(c.a * 1.1, 0.2));
  const chroma = C > 0.06;
  if (role === "bg") {
    if (L >= 0.85) { L = 0.13 + (L - 0.85) * 0.55; C = Math.min(C * 0.5, 0.035); }      // 白底、浅色块 → 深色面板（越白的面板在黑夜里越亮一点，层次不倒过来）
    else if (L >= 0.5) { if (chroma) L = clamp(L - 0.08, 0.5, 0.66); else { L = 0.27 + (0.85 - L) * 0.3; C = Math.min(C, 0.02); } } // 彩色按钮保持；中灰底 → 深灰
    else { L = clamp(L + 0.05, 0.2, 0.34); }                                             // 本来就深的块：略提亮，和黑夜背景拉开
  } else if (role === "line") {
    if (L >= 0.5) { L = chroma ? clamp(L - 0.1, 0.45, 0.65) : 0.27 + (1 - L) * 0.35; C = chroma ? C : Math.min(C, 0.02); }
    else L = clamp(L + 0.12, 0.32, 0.5);
  } else { // text
    if (L < 0.5) L = chroma ? clamp(L + 0.28, 0.7, 0.86) : clamp(0.97 - L * 0.4, 0.78, 0.96);
    else L = chroma ? clamp(L + 0.08, 0.68, 0.9) : clamp(L + 0.1, 0.7, 0.98);
    if (!chroma) C = Math.min(C, 0.025);
  }
  return fmt(oklch2rgb([L, C, H]), c.a, c.alphaRaw);
}

const COLOR_RE = /#[0-9a-fA-F]{3,8}\b|rgba?\([^()]*(?:\([^()]*\)[^()]*)?\)|\b(?:white|black)\b/gi;
const NAMED = { white: "#ffffff", black: "#000000" };
const TEXTY = /(^|[\s>+~.#-])(text|tspan|title|label|ticker|count|change|caption|name|value|num)\b/i;
function roleOf(prop, val, sel = "") {
  prop = prop.toLowerCase();
  if (prop === "fill") { const last = sel.split(",").map((x) => x.trim().split(/\s+/).pop()); return last.every((x) => TEXTY.test(" " + x)) ? "text" : "bg"; } // SVG：文字的 fill 是字色，形状的 fill 是底色
  if (prop === "stroke") return "line";
  if (prop.startsWith("--")) {
    if (/bg|background|surface|panel|card|soft|paper|canvas|base|fill-bg|tint/.test(prop)) return "bg";
    if (/line|border|rule|stroke|divider|grid/.test(prop)) return "line";
    if (/ink|text|fg|muted|title|label|color/.test(prop)) return "text";
    return null; // 不认识的变量：按颜色深浅猜
  }
  if (prop.startsWith("background") || prop === "box-shadow" || prop === "text-shadow") return "bg";
  if (prop.startsWith("border") || prop.startsWith("outline") || prop === "column-rule-color") return "line";
  if (["color", "caret-color", "text-decoration-color", "-webkit-text-fill-color", "accent-color"].includes(prop)) return "text";
  return undefined; // 不是颜色属性
}
function transformValue(prop, val, sel) {
  let role = roleOf(prop, val, sel);
  if (role === undefined) return null;
  let changed = false;
  const nv = val.replace(COLOR_RE, (tok) => {
    const c = parseColor(NAMED[tok.toLowerCase()] || tok.trim());
    if (!c) return tok;
    let r = role;
    if (r === null) { const [L, C] = rgb2oklch(c.rgb); r = C > 0.06 ? "text" : L >= 0.6 ? "bg" : "text"; }
    if ((prop === "box-shadow" || prop === "text-shadow") && rgb2oklch(c.rgb)[0] < 0.35) return tok; // 黑色阴影保留
    changed = true;
    return darkOf(c, r);
  });
  return changed ? nv : null;
}

// ---------- 很小的 CSS 解析（够用：规则、@media / @supports 嵌套；跳过 @font-face / @keyframes） ----------
function stripComments(s) { return s.replace(/\/\*[\s\S]*?\*\//g, ""); }
function parse(css) {
  const out = []; let i = 0;
  function block(start) { // 返回 { body, end }，start 指向 '{' 后面
    let depth = 1, j = start;
    while (j < css.length && depth) { if (css[j] === "{") depth++; else if (css[j] === "}") depth--; j++; }
    return { body: css.slice(start, j - 1), end: j };
  }
  while (i < css.length) {
    const ob = css.indexOf("{", i); if (ob < 0) break;
    const head = css.slice(i, ob).trim(); const { body, end } = block(ob + 1);
    out.push({ head, body }); i = end;
  }
  return out;
}
const prefixSel = (sel) => sel.split(",").map((s) => {
  s = s.trim(); if (!s) return s;
  if (/^:root\b/.test(s)) return s.replace(/^:root/, PREFIX);
  if (/^html\b/.test(s)) return s.replace(/^html(\.[\w-]+|\[[^\]]+\])*/, (m) => PREFIX + m.slice(4));
  return `:where(${PREFIX}) ${s}`; // :where() 不加权重：黑夜规则和原来的亮色规则一样「重」，原来更具体的规则（比如用变量上色的涨跌颜色）照样生效
}).join(",\n");
// 先按顺序收集所有「媒体条件 + 选择器 + 属性」的最后一个值（后面的文件覆盖前面的，比如皮肤文件把底色改成 transparent / 变量），再只给最终生效、带颜色的值出黑夜版
const decl = new Map(); // key -> { media, sel, prop, val, order }
let order = 0;
function collect(nodes, media = []) {
  for (const n of nodes) {
    if (/^@(font-face|-webkit-keyframes|keyframes|page)/.test(n.head)) continue;
    if (/^@(media|supports|layer|container)/.test(n.head)) { if (!/prefers-color-scheme/.test(n.head)) collect(parse(n.body), [...media, n.head]); continue; }
    if (n.head.startsWith("@")) continue;
    const sel = n.head.replace(/\s+/g, " ").trim();
    for (const d of n.body.split(";")) {
      const k = d.indexOf(":"); if (k < 0) continue;
      const prop = d.slice(0, k).trim().toLowerCase(), val = d.slice(k + 1).trim();
      if (!prop || !val) continue;
      const key = media.join("|") + "\u0000" + sel + "\u0000" + prop;
      const prev = decl.get(key);
      decl.set(key, { media, sel, prop, val, order: prev ? prev.order : order++ });
      // 简写属性盖掉细分属性（background 盖 background-color 等）
      for (const sub of ({ background: ["background-color", "background-image"], border: ["border-color"], outline: ["outline-color"] })[prop] || []) decl.delete(media.join("|") + "\u0000" + sel + "\u0000" + sub);
    }
  }
}
function emitAll() {
  const groups = new Map();
  for (const d of [...decl.values()].sort((a, b) => a.order - b.order)) {
    const nv = transformValue(d.prop, d.val, d.sel);
    if (!nv) continue;
    const g = d.media.join("\u0001") + "\u0000" + d.sel;
    if (!groups.has(g)) groups.set(g, { media: d.media, sel: d.sel, decls: [] });
    groups.get(g).decls.push(`${d.prop}: ${nv}`);
  }
  let o = "";
  for (const g of groups.values()) {
    let rule = `${prefixSel(g.sel)} { ${g.decls.join("; ")}; }`;
    for (const m of [...g.media].reverse()) rule = `${m} { ${rule} }`;
    o += rule + "\n";
  }
  return o;
}
let result = `/* 由 scripts/gen-dark.mjs 从 ${inputs.join("、")} 自动生成的黑夜配色（不要手改；微调写在单独的修正文件里） */\n${PREFIX} { color-scheme: dark; }\n`;
for (const f of inputs) collect(parse(stripComments(readFileSync(f, "utf8"))));
result += emitAll();
writeFileSync(out, result);
console.log(`gen-dark: ${out} ${(result.length / 1024).toFixed(1)}KB`);
