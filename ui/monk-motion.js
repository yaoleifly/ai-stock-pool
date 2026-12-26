/* Monk 动效层 monk-motion v3（2026-12-22）—— monk 宇宙所有页面共用。规范见 ui/README.md「动效」。
   一句话分工：自己动的东西按引力走（长而平的减速），手碰到的东西按像素走（方块、一格一格）。首屏的星球在 monk-sky.js。
   引用（放在页面自己的脚本前面）：
     <link rel="stylesheet" href="…/monk-motion.css">
     <script src="…/monk-motion.js" data-mm="auto" defer></script>      前台：自动进场、像素卡、火花、解密眉标…
     <script src="…/monk-motion.js" data-mm="admin" defer></script>     后台：只要按下手感、弹窗、滑块、数字、主题过渡
     <script src="…/monk-motion.js" defer></script>                     手动：什么都不自动，页面自己调 window.MonkMotion
   分档：html.mm 正常；html.mm.mm-lite 弱设备（≤2 核 / ≤2GB / 省流量：不画 canvas、不放火花）；
         系统开了「减少动态效果」就不加 .mm，页面原样显示。
   页面里可以用的标记：
     data-reveal（强制进场） data-mm-skip（这块及里面都不动） data-pixels（像素卡） data-decrypt（解密文字）
     data-count="1234"（数字滚动） data-glide（选中块会滑的容器，选中项带 .is-on / .active / aria-selected / aria-current）
     data-spark（点了冒火花） */
(function () {
  if (window.MonkMotion) return;
  var root = document.documentElement;
  var me = document.currentScript;
  var mode = (me && me.getAttribute('data-mm')) || 'manual';
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  function liteDevice() {
    var c = navigator.connection;
    if (c && c.saveData) return true;
    if ((navigator.hardwareConcurrency || 8) <= 2) return true;
    if ((navigator.deviceMemory || 8) <= 2) return true;
    return false;
  }
  var lite = !reduce && liteDevice();
  if (!reduce) root.classList.add('mm');
  if (lite) root.classList.add('mm-lite');
  if (mode === 'admin') root.classList.add('mm-admin');
  var fx = !reduce && !lite;
  var front = mode === 'auto';

  function dark() { return root.classList.contains('dark') || root.getAttribute('data-theme') === 'dark'; }
  function palette() { return dark() ? ['#F97316', '#FDE047', '#FB923C', '#FFF7ED'] : ['#EA580C', '#F97316', '#C2410C', '#FDBA74']; }
  // 悬停点亮用这一页星球的颜色（monk-cosmos.css 的 --planet）；点击火花永远是火焰橙
  function planetPalette() { var p = getComputedStyle(root).getPropertyValue('--planet').trim(), f = palette(); return p ? [p, p, f[0], p] : f; }
  function skipped(el) { return !!(el.closest && el.closest('[data-mm-skip]')); }

  /* ---------- 滚动进场：上移 + 淡入，只播一次；播完把临时类拿掉，页面自己的过渡照常 ---------- */
  var io = null, pending = [];
  function done(el) {
    el.classList.remove('mm-rv', 'mm-rv-in', 'mm-rv-fast');
    el.style.removeProperty('--rv-d');
  }
  function reveal(list, opts) {
    list = [].slice.call(list || []).filter(function (el) { return el && !el.classList.contains('mm-rv') && !el._mmShown; });
    if (reduce || !list.length) return;
    var fast = opts && opts.fast, step = fast ? 22 : 55, max = fast ? 220 : 440, groups = {};
    list.forEach(function (el) {
      el._mmShown = true;
      el.classList.add('mm-rv'); if (fast) el.classList.add('mm-rv-fast');
      var g = (opts && opts.group && opts.group(el)) || String(Math.round(el.getBoundingClientRect().top / 40));
      groups[g] = (groups[g] || 0) + 1;
      el._mmDelay = Math.min((groups[g] - 1) * step, max);
      el.style.setProperty('--rv-d', el._mmDelay + 'ms');
    });
    if (!('IntersectionObserver' in window)) { list.forEach(done); return; }
    if (!io) io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var el = e.target; io.unobserve(el);
        el.classList.add('mm-rv-in');
        setTimeout(function () { done(el); }, (el._mmDelay || 0) + (el.classList.contains('mm-rv-fast') ? 450 : 950));
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.01 });
    pending = pending.concat(list);
    requestAnimationFrame(function () { requestAnimationFrame(function () { pending.forEach(function (el) { io.observe(el); }); pending = []; }); });
  }
  addEventListener('beforeprint', function () { [].forEach.call(document.querySelectorAll('.mm-rv'), done); });

  /* ---------- 解密文字：像素乱码逐字定格成原文 ---------- */
  var GLYPHS = '▖▗▘▝▚▞█▓▒░#%&@$*+=<>/\\01';
  function decrypt(el, opts) {
    if (!el || reduce || el._mmDecrypting) return;
    var text = el.dataset.text || el.textContent;
    if (!text || el.children.length) return; // 里面有元素的不动，免得把结构打平
    el.dataset.text = text;
    if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', text);
    var chars = text.split(''), n = chars.length, frame = 0, per = (opts && opts.per) || 2, total = n * per + 6;
    var w = el.getBoundingClientRect().width;
    if (w) el.style.minWidth = w + 'px';
    el._mmDecrypting = true;
    var timer = setInterval(function () {
      frame++;
      var fixed = Math.floor(frame / per);
      el.textContent = chars.map(function (c, i) { return (c === ' ' || c === '·' || i < fixed) ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0]; }).join('');
      if (frame >= total) { clearInterval(timer); el.textContent = text; el.style.minWidth = ''; el._mmDecrypting = false; }
    }, 38);
  }

  /* ---------- 数字滚到目标值 ---------- */
  function count(el, to, opts) {
    if (!el) return;
    var fmt = (opts && opts.format) || function (v) { return Math.round(v).toLocaleString('zh-CN'); };
    if (reduce || !to) { el.textContent = fmt(to || 0); return; }
    var dur = (opts && opts.dur) || 1100, t0 = 0;
    el.classList.add('mm-num');
    (function tick(t) {
      if (!t0) t0 = t;
      var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 4);
      el.textContent = fmt(to * e);
      if (p < 1) requestAnimationFrame(tick);
    })(performance.now());
  }
  function bump(el) {
    if (!el || reduce) return;
    el.classList.remove('mm-bump'); void el.offsetWidth; el.classList.add('mm-bump');
  }

  /* ---------- 像素卡：鼠标进来，像素从入口处一圈圈亮起，离光标越近越亮；离开就熄灭 ---------- */
  function smooth(a, b, v) { var t = Math.min(Math.max((v - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); }
  function pixels(card, opts) {
    if (!fx || !finePointer || !card || card._mmPx || skipped(card)) return;
    var gap = (opts && opts.gap) || 8, size = (opts && opts.size) || 2;
    var cv = document.createElement('canvas');
    cv.className = 'mm-px'; cv.setAttribute('aria-hidden', 'true');
    // 画在卡片背景之上、内容之下：卡片自己成为层叠上下文，画布 z-index:-1
    card.classList.add('mm-pxhost');
    if (getComputedStyle(card).position === 'static') card.classList.add('mm-rel');
    card.insertBefore(cv, card.firstChild);
    var ctx = cv.getContext('2d'), st = { on: false, raf: 0, w: 0, h: 0, r: 1, pts: null, t0: 0, tOff: 0, ox: 0, oy: 0, mx: -999, my: -999, cols: null };
    card._mmPx = st;
    function build() {
      var b = card.getBoundingClientRect(), r = Math.min(window.devicePixelRatio || 1, 2);
      if (st.w === Math.round(b.width) && st.h === Math.round(b.height) && st.pts) return b;
      st.w = Math.round(b.width); st.h = Math.round(b.height); st.r = r;
      cv.width = st.w * r; cv.height = st.h * r;
      var pts = [];
      for (var y = gap / 2; y < st.h; y += gap) for (var x = gap / 2; x < st.w; x += gap) pts.push({ x: x, y: y, c: (Math.random() * 4) | 0, ph: Math.random() * 6.28, sp: 1.5 + Math.random() * 3.5 });
      st.pts = pts;
      return b;
    }
    function draw(t) {
      st.raf = 0;
      var cols = st.cols, now = t - st.t0, alive = false;
      ctx.setTransform(st.r, 0, 0, st.r, 0, 0);
      ctx.clearRect(0, 0, st.w, st.h);
      var reach = Math.hypot(st.w, st.h), spread = st.on ? now / 520 * reach : 0;
      var fade = st.on ? 1 : 1 - Math.min(1, (t - st.tOff) / 260);
      var base = dark() ? 0.2 : 0.1, spot = dark() ? 0.7 : 0.38;
      for (var i = 0; i < st.pts.length; i++) {
        var p = st.pts[i], d0 = Math.hypot(p.x - st.ox, p.y - st.oy);
        var show = st.on ? smooth(d0 - 40, d0, spread) : 1;
        if (show <= 0.01) { alive = alive || st.on; continue; }
        var near = Math.max(0, 1 - Math.hypot(p.x - st.mx, p.y - st.my) / 150);
        var a = show * fade * (base * (0.55 + 0.45 * Math.sin(t / 1000 * p.sp + p.ph)) + spot * near * near);
        if (a < 0.02) continue;
        ctx.globalAlpha = Math.min(a, 0.95);
        ctx.fillStyle = cols[p.c];
        var s = size + (near > 0.6 ? 1 : 0);
        ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
        alive = true;
      }
      if ((st.on || fade > 0) && (alive || st.on)) st.raf = requestAnimationFrame(draw);
      if (!st.on && fade <= 0) ctx.clearRect(0, 0, st.w, st.h);
    }
    function loop() { if (!st.raf) st.raf = requestAnimationFrame(draw); }
    card.addEventListener('pointerenter', function (e) {
      if (e.pointerType !== 'mouse') return;
      var b = build(); st.cols = planetPalette();
      st.on = true; st.t0 = performance.now();
      st.ox = e.clientX - b.left; st.oy = e.clientY - b.top; st.mx = st.ox; st.my = st.oy;
      loop();
    });
    card.addEventListener('pointermove', function (e) {
      if (!st.on) return;
      var b = card.getBoundingClientRect(); st.mx = e.clientX - b.left; st.my = e.clientY - b.top;
    });
    card.addEventListener('pointerleave', function () { if (!st.on) return; st.on = false; st.tOff = performance.now(); loop(); });
  }

  /* ---------- 点击火花：8 颗像素方块从点击处弹开（popover 进浏览器顶层，弹窗上面也看得见） ---------- */
  var sparkCv = null, sparkCtx = null, sparks = [], sparkRaf = 0;
  function spark(x, y) {
    if (!fx) return;
    if (!sparkCv) {
      sparkCv = document.createElement('canvas'); sparkCv.className = 'mm-spark'; sparkCv.setAttribute('aria-hidden', 'true');
      if (sparkCv.showPopover) sparkCv.setAttribute('popover', 'manual');
      document.body.appendChild(sparkCv); sparkCtx = sparkCv.getContext('2d');
    }
    if (sparkCv.showPopover) setTimeout(function () { try { if (sparkCv.matches(':popover-open')) sparkCv.hidePopover(); sparkCv.showPopover(); } catch (e) {} }, 0);
    var r = Math.min(window.devicePixelRatio || 1, 2);
    if (sparkCv.width !== innerWidth * r || sparkCv.height !== innerHeight * r) { sparkCv.width = innerWidth * r; sparkCv.height = innerHeight * r; }
    var cols = palette(), t = performance.now();
    for (var i = 0; i < 8; i++) sparks.push({ x: x, y: y, a: i / 8 * Math.PI * 2 + (Math.random() - .5) * .3, d: 18 + Math.random() * 14, c: cols[i % 3], t: t, s: i % 2 ? 4 : 3 });
    if (!sparkRaf) sparkRaf = requestAnimationFrame(drawSparks);
  }
  function drawSparks(t) {
    var r = Math.min(window.devicePixelRatio || 1, 2);
    sparkCtx.setTransform(r, 0, 0, r, 0, 0);
    sparkCtx.clearRect(0, 0, innerWidth, innerHeight);
    sparks = sparks.filter(function (p) { return t - p.t < 420; });
    sparks.forEach(function (p) {
      var step = Math.floor((t - p.t) / 420 * 6) / 6, dist = 6 + p.d * (1 - Math.pow(1 - step, 2));
      sparkCtx.globalAlpha = 1 - step;
      sparkCtx.fillStyle = p.c;
      var s = Math.max(1, p.s * (1 - step * .6));
      sparkCtx.fillRect(Math.round(p.x + Math.cos(p.a) * dist - s / 2), Math.round(p.y + Math.sin(p.a) * dist - s / 2), s, s);
    });
    sparkRaf = sparks.length ? requestAnimationFrame(drawSparks) : 0;
    if (!sparkRaf && sparkCv.hidePopover) { try { sparkCv.hidePopover(); } catch (e) {} }
  }
  if (mode !== 'admin') document.addEventListener('click', function (e) {
    var t = e.target instanceof Element ? e.target.closest('.mk-btn--primary, .btn.primary, [data-spark]') : null;
    if (!t || t.disabled || t.getAttribute('aria-disabled') === 'true' || skipped(t)) return;
    var x = e.clientX, y = e.clientY;
    if (!x && !y) { var b = t.getBoundingClientRect(); x = b.left + b.width / 2; y = b.top + b.height / 2; }
    spark(x, y);
  }, true);

  /* ---------- 滑块：选中项后面（或下面）那块，切换时滑过去 ---------- */
  function glide(box, item, opts) {
    if (!box) return;
    var ind = null;
    for (var i = 0; i < box.children.length; i++) if (box.children[i].classList.contains('mm-glide')) { ind = box.children[i]; break; }
    if (!ind) {
      ind = document.createElement('span'); ind.className = 'mm-glide' + (opts && opts.line ? ' mm-glide--line' : ''); ind.setAttribute('aria-hidden', 'true');
      if (getComputedStyle(box).position === 'static') box.classList.add('mm-rel');
      box.insertBefore(ind, box.firstChild);
    }
    if (!item || item === ind || !item.offsetWidth) { if (ind.classList.contains('is-on')) ind.classList.remove('is-on'); return; }
    var first = !ind.classList.contains('is-on');
    if (first) ind.classList.add('no-tr');
    ind.style.setProperty('--gx', item.offsetLeft + 'px');
    ind.style.setProperty('--gw', item.offsetWidth + 'px');
    ind.style.setProperty('--gh', item.offsetHeight + 'px');
    ind.style.setProperty('--gy', item.offsetTop + 'px');
    if (first) ind.classList.add('is-on');
    if (first) requestAnimationFrame(function () { requestAnimationFrame(function () { ind.classList.remove('no-tr'); }); });
  }
  var ACTIVE = '.is-on, .active, .is-active, .selected, [aria-selected="true"], [aria-current="page"], [aria-current="true"], [aria-pressed="true"]';
  function autoGlide(box) {
    if (box._mmGlide || reduce || skipped(box)) return;
    box._mmGlide = true;
    var line = !box.hasAttribute('data-glide') || box.getAttribute('data-glide') === 'line';
    function sync() {
      var on = null;
      for (var i = 0; i < box.children.length; i++) { var c = box.children[i]; if (!c.classList.contains('mm-glide') && c.matches(ACTIVE)) { on = c; break; } }
      glide(box, on, { line: line });
    }
    sync();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(sync);
    // 只看选项本身的变化；滑块自己（.mm-glide）的变化不算，否则会自己触发自己
    new MutationObserver(function (ms) { for (var i = 0; i < ms.length; i++) { var t = ms[i].target; if (t !== box && t.parentNode === box && !t.classList.contains('mm-glide')) { sync(); return; } } })
      .observe(box, { attributes: true, subtree: true, attributeFilter: ['class', 'aria-selected', 'aria-current', 'aria-pressed'] });
    addEventListener('resize', sync);
  }

  /* ---------- 弹窗：弹性入场；Esc 先播退场再关；手机抽屉按住把手往下拉 ---------- */
  function dialog(dlg, opts) {
    if (dlg._mmDlg) return dlg._mmDlg;
    var closing = false;
    function close() {
      if (!dlg.open || closing) return;
      if (reduce) { dlg.close(); return; }
      closing = true; dlg.classList.add('is-closing');
      setTimeout(function () { dlg.classList.remove('is-closing'); closing = false; dlg.style.removeProperty('--drag'); if (dlg.open) dlg.close(); }, 200);
    }
    dlg.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    var grab = opts && opts.grab;
    if (grab) {
      var y0 = null, dy = 0;
      grab.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse') return; y0 = e.clientY; dy = 0; try { grab.setPointerCapture(e.pointerId); } catch (err) {} dlg.classList.add('is-drag'); });
      grab.addEventListener('pointermove', function (e) { if (y0 == null) return; dy = Math.max(0, e.clientY - y0) * 0.85; dlg.style.setProperty('--drag', dy + 'px'); });
      var end = function () { if (y0 == null) return; y0 = null; dlg.classList.remove('is-drag'); if (dy > 120) close(); else dlg.style.removeProperty('--drag'); };
      grab.addEventListener('pointerup', end); grab.addEventListener('pointercancel', end);
    }
    dlg._mmDlg = { close: close };
    return dlg._mmDlg;
  }

  /* ---------- 白天 / 黑夜切换：从按钮处一格一格扩散的像素圆（View Transitions） ---------- */
  if (!reduce && document.startViewTransition) {
    document.addEventListener('click', function (e) {
      var b = e.target instanceof Element ? e.target.closest('[data-theme-toggle], #themeToggle, #themeBtn') : null;
      if (!b || skipped(b)) return;
      e.preventDefault(); e.stopPropagation();
      var r = b.getBoundingClientRect(), x = e.clientX || r.left + r.width / 2, y = e.clientY || r.top + r.height / 2;
      var far = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
      root.style.setProperty('--mm-tx', x + 'px'); root.style.setProperty('--mm-ty', y + 'px'); root.style.setProperty('--mm-tr', far + 'px');
      root.classList.add('mm-theming');
      var vt = document.startViewTransition(function () {
        if (window.monkTheme && window.monkTheme.toggle) window.monkTheme.toggle();
        else {
          var dk = !root.classList.contains('dark');
          root.classList.toggle('dark', dk); root.setAttribute('data-theme', dk ? 'dark' : 'light');
          try { localStorage.setItem('theme', dk ? 'dark' : 'light'); } catch (err) {}
          try { window.dispatchEvent(new CustomEvent('monk-theme', { detail: { dark: dk } })); } catch (err) {}
        }
      });
      vt.finished.then(function () { root.classList.remove('mm-theming'); }, function () { root.classList.remove('mm-theming'); });
    }, true);
  }

  /* ---------- 自动模式 ---------- */
  var REVEAL = '[data-reveal], .mk-card, .card, [class*="-card"], .panel, .tile, .plan, .mksvc-c, .faq > details, .sec-head, .mk-section-head';
  var PIXELS = '[data-pixels], a.mk-card, a.card, a[class*="-card"], .mksvc-c';
  var EYEBROW = '[data-decrypt], .mk-eyebrow, .eyebrow, .kicker, .px-label';
  var NO_REVEAL = 'header, nav, footer, dialog, [hidden], [aria-hidden="true"], .mm-px, .mm-glide';
  // 页面自己已经有进场动画的（.rv / .reveal / AOS 之类）不再叠一层
  var OWN_REVEAL = '.rv, .reveal, .reveal-up, .fade-up, .fade-in, [data-aos], [data-animate]';
  // 在横向滚动的条里（手机上常见的卡片带）：屏幕外的卡片永远「看不见」，不做进场
  function inHScroller(el) {
    for (var a = el.parentElement, k = 0; a && a !== document.body && k < 8; a = a.parentElement, k++) {
      if (a.scrollWidth > a.clientWidth + 4) { var ox = getComputedStyle(a).overflowX; if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') return true; }
    }
    return false;
  }
  function revealTargets(scope) {
    var vh = innerHeight, out = [];
    var list = scope.querySelectorAll ? scope.querySelectorAll(REVEAL) : [];
    for (var i = 0; i < list.length && out.length < 300; i++) {
      var el = list[i];
      if (el.closest(NO_REVEAL) || el.closest(OWN_REVEAL) || el.querySelector(OWN_REVEAL) || skipped(el)) continue;
      if (el.parentElement && el.parentElement.closest(REVEAL)) continue; // 只动最外层，里面的跟着一起动
      if (el.offsetHeight > vh * 1.6 || !el.offsetWidth) continue;      // 太大或看不见的不动
      var cs = getComputedStyle(el);
      if (cs.position === 'fixed' || cs.position === 'sticky' || cs.animationName !== 'none' || inHScroller(el)) continue;
      out.push(el);
    }
    return out;
  }
  function decorate(scope, fast) {
    if (front) {
      reveal(revealTargets(scope), { fast: fast });
      [].forEach.call(scope.querySelectorAll ? scope.querySelectorAll(PIXELS) : [], function (c) { if (!c.closest(NO_REVEAL)) pixels(c); });
    }
    [].forEach.call(scope.querySelectorAll ? scope.querySelectorAll('[role="tablist"], [data-glide]') : [], autoGlide);
    [].forEach.call(scope.querySelectorAll ? scope.querySelectorAll('dialog') : [], function (d) { dialog(d); });
    [].forEach.call(scope.querySelectorAll ? scope.querySelectorAll('[data-count]') : [], function (el) {
      if (el._mmCounted) return; el._mmCounted = true;
      var v = parseFloat(String(el.getAttribute('data-count') || el.textContent).replace(/[^\d.]/g, ''));
      if (isFinite(v)) count(el, v);
    });
  }
  function autoStart() {
    decorate(document, false);
    if (front) {
      // 首屏里的像素字眉标解密（最多 3 个）；显式带 data-decrypt 的都解
      var n = 0;
      [].forEach.call(document.querySelectorAll(EYEBROW), function (el) {
        if (skipped(el) || el.children.length) return;
        var explicit = el.hasAttribute('data-decrypt'), txt = (el.textContent || '').trim();
        if (!explicit) {
          var r = el.getBoundingClientRect();
          if (n >= 3 || r.top > innerHeight || r.bottom < 0 || !/^[A-Z0-9 ·:&?!.\/\-]{2,40}$/.test(txt)) return;
          n++;
        }
        setTimeout(function () { decrypt(el); }, 120 + (n || 1) * 140);
      });
    }
    // 接口回来以后才画出来的内容：前 6 秒内新加的也照样处理（之后不再盯，免得定时刷新的列表反复动）
    if (window.MutationObserver && document.body) {
      var mo = new MutationObserver(function (ms) {
        ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (nd) { if (nd.nodeType === 1 && !nd.closest('.mm-spark')) decorate(nd.parentNode || nd, true); }); });
      });
      mo.observe(document.body, { childList: true, subtree: true });
      setTimeout(function () { mo.disconnect(); }, 6000);
    }
  }
  if (mode === 'auto' || mode === 'admin') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoStart); else autoStart();
  }

  window.MonkMotion = { mode: mode, reduce: reduce, lite: lite, reveal: reveal, decrypt: decrypt, count: count, bump: bump, pixels: pixels, spark: spark, glide: glide, dialog: dialog, decorate: decorate };
})();
