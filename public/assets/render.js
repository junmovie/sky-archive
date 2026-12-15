/*!
 * SkyArchive — Editorial Sky Renderer
 *
 * 캔버스에 "사진 같은" 하늘을 그린다. 4색 팔레트는 서버가 만들고,
 * 여기서는 대기 산란·구름·별·강수·필름 그레인을 층층이 얹어 질감을 만든다.
 *
 * 같은 (seed, slot, cloud, precip, family) 조합은 언제나 같은 그림이 나온다.
 * 브라우저와 Node(@napi-rs/canvas) 양쪽에서 동작한다.
 */
(function (global) {
  'use strict';

  var F = {
    serif: "'Bodoni Moda','Noto Serif KR','Playfair Display',ui-serif,Georgia,serif",
    sans: "'Inter','Noto Sans KR','Noto Sans JP',-apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif",
    mono: "'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace"
  };

  /* ------------------------------------------------------------ 기본 유틸 */

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexToRgb(h) {
    h = String(h || '#000000').replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
  }
  function to2(v) {
    var s = Math.round(Math.max(0, Math.min(255, v))).toString(16);
    return s.length < 2 ? '0' + s : s;
  }
  function rgbToHex(r, g, b) { return '#' + to2(r) + to2(g) + to2(b); }
  function mix(a, b, t) {
    var A = hexToRgb(a), B = hexToRgb(b);
    return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
  }
  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  /** 밝기만 조절 */
  function shade(hex, amount) {
    var c = hexToRgb(hex);
    if (amount >= 0) return rgbToHex(c[0] + (255 - c[0]) * amount, c[1] + (255 - c[1]) * amount, c[2] + (255 - c[2]) * amount);
    var k = 1 + amount;
    return rgbToHex(c[0] * k, c[1] * k, c[2] * k);
  }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function ease(t) { return t * t * (3 - 2 * t); }

  function setFont(ctx, family, size, weight) {
    ctx.font = (weight || 400) + ' ' + Math.max(1, Math.round(size)) + 'px ' + family;
  }
  /** 캔버스를 화면 크기로 줄여 그릴 때 글자·선이 뭉개지지 않게 — 스무딩을 항상 켠다.
   *  (Windows PC 는 imageSmoothingQuality 기본값이 low 라서 작은 글씨가 더 지저분해진다) */
  function prepareCtx(ctx) {
    if (!ctx) return ctx;
    try {
      ctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    } catch (e) { /* noop */ }
    return ctx;
  }
  function measureSpaced(ctx, text, sp) {
    var w = 0;
    for (var i = 0; i < text.length; i++) w += ctx.measureText(text.charAt(i)).width + sp;
    return Math.max(0, w - sp);
  }
  function fillSpaced(ctx, text, x, y, sp, align) {
    text = String(text == null ? '' : text);
    var total = measureSpaced(ctx, text, sp);
    var cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    var prev = ctx.textAlign;
    ctx.textAlign = 'left';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + sp;
    }
    ctx.textAlign = prev;
  }
  function wrapLines(ctx, text, maxW, maxLines) {
    var words = String(text || '').split(' ');
    var lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var t = cur ? cur + ' ' + words[i] : words[i];
      if (!cur || ctx.measureText(t).width <= maxW) cur = t;
      else { lines.push(cur); cur = words[i]; }
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
    return lines;
  }
  function fmtTemp(v) {
    if (v == null || isNaN(v)) return '—';
    var r = Math.round(v * 10) / 10;
    return (Math.abs(r % 1) < 0.05 ? String(Math.round(r)) : r.toFixed(1)) + '°C';
  }
  function fmtNum(v, d) {
    if (v == null || isNaN(v)) return '—';
    var r = Math.round(v * 10) / 10;
    return (Math.abs(r % 1) < 0.05) ? String(Math.round(r)) : r.toFixed(d);
  }

  function createCanvas(w, h) {
    if (typeof document !== 'undefined' && document.createElement) {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    }
    if (typeof globalThis !== 'undefined' && typeof globalThis.__createCanvas === 'function') return globalThis.__createCanvas(w, h);
    return null;
  }

  /* --------------------------------------------------------- 필름 그레인 */

  var GRAIN = null;
  function grainPattern(ctx) {
    if (GRAIN) return GRAIN;
    var c = createCanvas(128, 128);
    if (!c) return null;
    var g = c.getContext('2d');
    if (!g || !g.createImageData) return null;
    var img = g.createImageData(128, 128);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var v = 104 + Math.random() * 96;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 26;
    }
    g.putImageData(img, 0, 0);
    GRAIN = ctx.createPattern(c, 'repeat');
    if (GRAIN && GRAIN.setTransform && typeof DOMMatrix !== 'undefined') {
      try { GRAIN.setTransform(new DOMMatrix([1.4, 0, 0, 1.4, 0, 0])); } catch (e) { /* noop */ }
    }
    return GRAIN;
  }
  function addGrain(ctx, x, y, w, h, alpha) {
    var pat = grainPattern(ctx);
    if (!pat) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pat;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  /* --------------------------------------------------------- 그리기 도구 */

  /** 아주 부드러운 타원 — 구름/광원의 기본 입자 */
  function softEllipse(ctx, cx, cy, rx, ry, rot, color, alpha, core) {
    if (rx <= 0 || ry <= 0 || alpha <= 0.002) return;
    ctx.save();
    ctx.translate(cx, cy);
    if (rot) ctx.rotate(rot);
    ctx.scale(1, Math.max(0.02, ry / rx));
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    var c = core == null ? 0.42 : core;
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(c, rgba(color, alpha * 0.72));
    g.addColorStop(c + (1 - c) * 0.45, rgba(color, alpha * 0.3));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 지평선을 따라 눌린 발광 타원 (빛이 깔리는 느낌) */
  function flareBand(ctx, cx, cy, rx, ry, color, alpha) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(0.45, rgba(color, alpha * 0.55));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* ------------------------------------------------------------- 하늘 */

  /**
   * @param {object} sky  서버 페이로드 (palette, slot, cloud, precip, family, seed …)
   * @param {object} opts { flat:boolean, draft:boolean, tone:string }
   */
  function paintSky(ctx, x, y, w, h, sky, opts) {
    opts = opts || {};
    var u = w / 1080;
    var pal = (sky.palette && sky.palette.length >= 4) ? sky.palette
      : ['#1d2438', '#4a4f72', '#9a7f8f', '#d8b49a'];
    var seed = (sky.seed >>> 0) || 1;
    var rnd = mulberry32(seed);
    var slot = sky.slot || 'day';
    var cloud = typeof sky.cloud === 'number' ? clamp(sky.cloud, 0, 100) : 40;
    var precip = typeof sky.precip === 'number' ? sky.precip : 0;
    var family = sky.family || 'clear';
    var draft = !!opts.draft;
    var night = slot === 'night';
    var warm = slot === 'sunset' || slot === 'dawn';
    var q = draft ? 0.45 : 1;
    var cov0 = cloud / 100;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    /* ── 1. 바탕: 4색을 12개 스톱으로 부드럽게 편다 (밴딩 제거) */
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    var keys = [0, 0.38, 0.72, 1];
    var STOPS = 14;
    for (var s = 0; s <= STOPS; s++) {
      var t = s / STOPS;
      var seg = 0;
      while (seg < keys.length - 2 && t > keys[seg + 1]) seg++;
      var local = (t - keys[seg]) / (keys[seg + 1] - keys[seg]);
      var eased = seg === 0 ? Math.pow(local, 1.12) : ease(local);
      g.addColorStop(t, mix(pal[seg], pal[seg + 1], clamp(eased, 0, 1)));
    }
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);

    /* ── 2. 태양/달의 자리 */
    var side = rnd() < 0.5 ? 0.28 : 0.72;
    var jitter = (rnd() - 0.5) * 0.07;
    var sunX = x + w * clamp(side + jitter, 0.12, 0.88);
    var sunY, sunR, isMoon = false;
    if (slot === 'sunset') { sunY = y + h * 0.705; sunR = w * 0.036; }
    else if (slot === 'dawn') { sunY = y + h * 0.775; sunR = w * 0.029; }
    else if (slot === 'day') { sunY = y + h * 0.165; sunR = w * 0.030; }
    else { sunY = y + h * (0.17 + rnd() * 0.13); sunR = w * 0.028; isMoon = true; }

    var litColor, shadowColor, glowColor;
    if (warm) {
      litColor = mix(pal[3], '#ffe6bd', 0.5);
      shadowColor = mix(mix(pal[1], pal[0], 0.4), '#5b4a58', 0.28);
      glowColor = mix(pal[3], '#ffb877', 0.35);
    } else if (night) {
      litColor = mix(pal[2], '#a9bde4', 0.45);
      shadowColor = mix(pal[0], '#05070f', 0.45);
      glowColor = mix(pal[2], '#8ea6d8', 0.3);
    } else {
      litColor = mix(pal[3], '#ffffff', 0.66);
      shadowColor = mix(mix(pal[1], pal[0], 0.35), '#75859c', 0.3);
      glowColor = mix(pal[3], '#ffffff', 0.4);
    }

    if (cloud > 60) {
      ctx.fillStyle = rgba(mix(pal[1], '#9aa2ac', 0.55), ((cloud - 60) / 40) * 0.24);
      ctx.fillRect(x, y, w, h);
    }

    /* ── 3. 대기 산란: 태양 쪽 하늘이 밝아지는 넓은 빛 번짐 */
    var bloomA = night ? 0.05 : (cloud > 70 ? 0.055 : 0.1);
    // 구름이 많을수록 태양 원반은 흐려진다
    var sunVis = clamp(1 - cloud / 118, 0.1, 1);
    flareBand(ctx, sunX, sunY, w * 1.35, h * (warm ? 0.55 : 0.86), glowColor, bloomA);

    /* ── 4. 시간대별 광원 */
    if (warm) {
      // 지평선 위로 여러 겹으로 깔리는 난색 글로우
      flareBand(ctx, sunX, y + h * 0.9, w * 0.92, h * 0.16, mix(pal[3], '#ffd9a0', 0.55), 0.42);
      flareBand(ctx, sunX, sunY + h * 0.06, w * 0.5, h * 0.11, mix(pal[3], '#fff1d2', 0.7), 0.4);
      flareBand(ctx, sunX, y + h * 0.84, w * 1.25, h * 0.045, mix(pal[3], '#fff6e6', 0.8), 0.26);
      // 반대편 하늘의 옅은 분홍 띠 (지구 그림자 경계)
      var antiX = x + w - (sunX - x);
      flareBand(ctx, antiX, y + h * 0.62, w * 0.6, h * 0.1, mix(pal[2], '#ff9fbe', 0.42), 0.14);

      // 태양 원반 + 후광 (대기 때문에 살짝 눌린 타원)
      var halo = ctx.createRadialGradient(sunX, sunY, sunR * 0.4, sunX, sunY, sunR * 7);
      halo.addColorStop(0, rgba(mix(pal[3], '#fff8e8', 0.85), 0.5 * sunVis));
      halo.addColorStop(0.22, rgba(mix(pal[3], '#ffe9c0', 0.6), 0.26 * sunVis));
      halo.addColorStop(1, rgba(mix(pal[3], '#ffe9c0', 0.4), 0));
      ctx.save();
      ctx.translate(sunX, sunY);
      ctx.scale(1, 0.94);
      ctx.fillStyle = halo;
      ctx.beginPath(); ctx.arc(0, 0, sunR * 7, 0, Math.PI * 2); ctx.fill();
      var disc = ctx.createRadialGradient(0, 0, 0, 0, 0, sunR);
      disc.addColorStop(0, rgba(mix('#fffdf5', pal[3], 0.12), 0.9 * sunVis + 0.06));
      disc.addColorStop(0.55, rgba(mix('#fff4dd', pal[3], 0.3), 0.82 * sunVis + 0.05));
      disc.addColorStop(0.86, rgba(mix(pal[3], '#ffeec8', 0.45), 0.46 * sunVis));
      disc.addColorStop(1, rgba(mix(pal[3], '#ffeec8', 0.25), 0.02));
      ctx.fillStyle = disc;
      ctx.beginPath(); ctx.arc(0, 0, sunR, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    } else if (slot === 'day') {
      // 높은 태양: 작고 강한 코어 + 아주 넓은 확산
      flareBand(ctx, sunX, sunY, w * 0.34, h * 0.6, '#fffdf0', 0.28);
      var dh = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 5.5);
      dh.addColorStop(0, 'rgba(255,255,248,' + (0.5 * sunVis).toFixed(3) + ')');
      dh.addColorStop(0.3, 'rgba(255,252,236,' + (0.18 * sunVis).toFixed(3) + ')');
      dh.addColorStop(1, 'rgba(255,252,236,0)');
      ctx.fillStyle = dh;
      ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 5.5, 0, Math.PI * 2); ctx.fill();
      var dd = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 1.3);
      dd.addColorStop(0, 'rgba(255,255,252,' + (0.62 * sunVis + 0.06).toFixed(3) + ')');
      dd.addColorStop(0.5, 'rgba(255,255,248,' + (0.32 * sunVis).toFixed(3) + ')');
      dd.addColorStop(1, 'rgba(255,255,248,0)');
      ctx.fillStyle = dd;
      ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 1.3, 0, Math.PI * 2); ctx.fill();
    } else {
      // 달: 여러 겹 무리 + 표면 얼룩
      var mh = ctx.createRadialGradient(sunX, sunY, sunR * 0.8, sunX, sunY, sunR * 9);
      mh.addColorStop(0, 'rgba(214,228,255,0.20)');
      mh.addColorStop(0.26, 'rgba(198,216,250,0.10)');
      mh.addColorStop(0.6, 'rgba(186,206,246,0.035)');
      mh.addColorStop(1, 'rgba(186,206,246,0)');
      ctx.fillStyle = mh;
      ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 9, 0, Math.PI * 2); ctx.fill();

      var mr = sunR * 1.05;
      ctx.beginPath();
      ctx.arc(sunX, sunY, mr, 0, Math.PI * 2, false);
      ctx.arc(sunX + mr * 0.64, sunY - mr * 0.33, mr * 0.95, 0, Math.PI * 2, true);
      ctx.fillStyle = 'rgba(242,246,255,0.95)';
      ctx.fill();
      // 달 표면의 옅은 얼룩 (초승달 안쪽에만)
      ctx.save();
      ctx.beginPath();
      ctx.arc(sunX, sunY, mr * 0.99, 0, Math.PI * 2, false);
      ctx.clip();
      softEllipse(ctx, sunX - mr * 0.18, sunY + mr * 0.2, mr * 0.5, mr * 0.4, 0.3, '#cfd9ee', 0.35);
      softEllipse(ctx, sunX - mr * 0.1, sunY - mr * 0.42, mr * 0.42, mr * 0.3, -0.2, '#d8e2f4', 0.28);
      ctx.restore();
    }

    /* ── 5. 별: 크기·밝기·색온도를 흩뿌린다 */
    if (night || (warm && cloud < 25)) {
      var density = night ? 1 : 0.16;
      var n = Math.round((1 - cloud / 100) * 420 * density * (w / 1080) * (h / 1386) * q);
      var skyTop = y + h * 0.02, skyBottom = y + h * 0.88;
      for (var i = 0; i < n; i++) {
        var sx = x + rnd() * w;
        var sy = skyTop + rnd() * (skyBottom - skyTop);
        var depth = 1 - (sy - skyTop) / (skyBottom - skyTop); // 위쪽이 더 진하다
        var rr = (0.35 + Math.pow(rnd(), 2.2) * 1.9) * u;
        var sa = (0.16 + rnd() * 0.8) * (0.25 + depth * 0.9);
        var temp = rnd();
        var scol = temp < 0.16 ? '#ffe3b0' : temp < 0.44 ? '#d5e3ff' : '#ffffff';
        ctx.beginPath();
        ctx.arc(sx, sy, rr, 0, Math.PI * 2);
        ctx.fillStyle = rgba(scol, sa);
        ctx.fill();
        if (rr > 1.25 * u) { // 밝은 별은 살짝 번지는 후광
          ctx.beginPath();
          ctx.arc(sx, sy, rr * 3.2, 0, Math.PI * 2);
          ctx.fillStyle = rgba(scol, sa * 0.1);
          ctx.fill();
        }
      }
      // 눈에 띄는 별 몇 개 (십자 반짝임)
      if (night && cloud < 55 && !draft) {
        for (var b = 0; b < 7; b++) {
          var bx = x + rnd() * w;
          var by = y + h * (0.03 + rnd() * 0.6);
          var bs = (2.6 + rnd() * 2.2) * u;
          var ba = 0.5 + rnd() * 0.45;
          ctx.save();
          ctx.translate(bx, by);
          ctx.beginPath(); ctx.arc(0, 0, bs, 0, Math.PI * 2);
          ctx.fillStyle = rgba('#ffffff', ba); ctx.fill();
          var sp = ctx.createRadialGradient(0, 0, 0, 0, 0, bs * 6);
          sp.addColorStop(0, rgba('#ffffff', ba * 0.28));
          sp.addColorStop(1, rgba('#ffffff', 0));
          ctx.fillStyle = sp;
          ctx.beginPath(); ctx.arc(0, 0, bs * 6, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = rgba('#ffffff', ba * 0.22);
          ctx.fillRect(-bs * 7, -0.4 * u, bs * 14, 0.8 * u);
          ctx.fillRect(-0.4 * u, -bs * 7, 0.8 * u, bs * 14);
          ctx.restore();
        }
      }
    }

    /* ── 6. 은하수 띠 (밤·맑음) */
    if (night && cloud < 48 && !draft) {
      var mcx = x + w * (0.28 + rnd() * 0.44);
      var mcy = y + h * 0.3;
      var bandW = w * 1.6, bandH = h * 0.085;
      var ang = -0.62 - rnd() * 0.2;
      ctx.save();
      ctx.translate(mcx, mcy);
      ctx.rotate(ang);
      // 띠 본체 — 양 끝이 자연스럽게 사라지는 타원 글로우
      ctx.save();
      ctx.scale(1, bandH / (bandW * 0.5));
      var mg = ctx.createRadialGradient(0, 0, 0, 0, 0, bandW * 0.5);
      mg.addColorStop(0, 'rgba(224,234,255,0.17)');
      mg.addColorStop(0.32, 'rgba(206,222,255,0.09)');
      mg.addColorStop(0.68, 'rgba(194,212,248,0.035)');
      mg.addColorStop(1, 'rgba(194,212,248,0)');
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(0, 0, bandW * 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      // 성진(星塵) — 띠 폭 안에 밀집
      for (var k = 0; k < 300 * q; k++) {
        var mxs = (rnd() - 0.5) * bandW * 0.96;
        var spread = bandH * Math.sqrt(Math.max(0, 1 - Math.pow(mxs / (bandW * 0.5), 2)));
        var mys = (rnd() - 0.5) * 2 * spread;
        ctx.beginPath();
        ctx.arc(mxs, mys, (0.35 + rnd() * 0.95) * u, 0, Math.PI * 2);
        ctx.fillStyle = rgba(rnd() < 0.3 ? '#e8dbff' : '#eaf1ff', 0.08 + rnd() * 0.4);
        ctx.fill();
      }
      // 암흑대 (먼지)
      for (var d2 = 0; d2 < 5; d2++) {
        softEllipse(ctx, (rnd() - 0.5) * bandW * 0.7, (rnd() - 0.5) * bandH * 0.5,
          bandW * (0.05 + rnd() * 0.08), bandH * (0.18 + rnd() * 0.22), (rnd() - 0.5) * 0.05, '#080a12', 0.13);
      }
      ctx.restore();
    }

    /* ── 7. 구름: 고층 권운 → 중층 적운 → 저층 운저 */
    drawClouds(ctx, x, y, w, h, {
      pal: pal, slot: slot, cloud: cloud, family: family, rnd: rnd,
      sunX: sunX, sunY: sunY, litColor: litColor, shadowColor: shadowColor,
      warm: warm, night: night, q: q, u: u, draft: draft
    });

    if (family === 'rain' || family === 'storm') {
      ctx.fillStyle = rgba(mix(pal[0], pal[1], 0.5), family === 'storm' ? 0.14 : 0.08);
      ctx.fillRect(x, y, w, h);
    }

    /* ── 8. 강수 질감 */
    if (precip >= 0.2 && (family === 'rain' || family === 'storm')) {
      drawRain(ctx, x, y, w, h, { rnd: rnd, precip: precip, u: u, q: q, storm: family === 'storm', sunX: sunX, night: night });
    }
    if (family === 'snow' && precip > 0.05) {
      drawSnow(ctx, x, y, w, h, { rnd: rnd, precip: precip, u: u, q: q, night: night });
    }
    if (family === 'fog') {
      var fg = ctx.createLinearGradient(0, y + h * 0.28, 0, y + h);
      fg.addColorStop(0, rgba('#ffffff', 0));
      fg.addColorStop(0.5, rgba(mix(pal[3], '#ffffff', 0.55), 0.18));
      fg.addColorStop(1, rgba(mix(pal[3], '#ffffff', 0.62), 0.42));
      ctx.fillStyle = fg;
      ctx.fillRect(x, y, w, h);
      for (var f2 = 0; f2 < 5; f2++) {
        flareBand(ctx, x + w * rnd(), y + h * (0.55 + rnd() * 0.4), w * (0.5 + rnd() * 0.5), h * 0.07,
          mix(pal[3], '#ffffff', 0.5), 0.1);
      }
    }

    /* ── 9. 지평선 헤이즈 (원근감) */
    var hzA = (warm ? 0.22 : (night ? 0.09 : 0.085)) * (1 - cov0 * 0.45);
    var hzCol = warm ? mix(pal[3], '#fff3e0', 0.3) : mix(pal[3], '#eef4ff', 0.4);
    var hz = ctx.createLinearGradient(0, y + h * 0.8, 0, y + h);
    hz.addColorStop(0, rgba(hzCol, 0));
    hz.addColorStop(0.62, rgba(hzCol, hzA * 0.55));
    hz.addColorStop(1, rgba(hzCol, hzA));
    ctx.fillStyle = hz;
    ctx.fillRect(x, y + h * 0.8, w, h * 0.2);

    /* ── 10. 마감: 비네트 + 그레인 */
    if (!opts.flat) {
      var vg = ctx.createRadialGradient(x + w * 0.5, y + h * 0.44, Math.min(w, h) * 0.24,
        x + w * 0.5, y + h * 0.54, Math.max(w, h) * 0.82);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, night ? 'rgba(0,0,0,0.42)' : 'rgba(0,0,0,0.3)');
      ctx.fillStyle = vg;
      ctx.fillRect(x, y, w, h);
    }
    addGrain(ctx, x, y, w, h, opts.flat ? 0.028 : 0.04);

    ctx.restore();
  }

  /* --------------------------------------------------------------- 구름 */

  function drawClouds(ctx, x, y, w, h, o) {
    var rnd = o.rnd, u = o.u, q = o.q;
    var cloud = o.cloud, slot = o.slot, family = o.family;
    var sunX = o.sunX;
    var cov = cloud / 100;
    var bgTone = mix(o.pal[2], o.pal[3], 0.35);
    // 구름이 하늘을 덮을수록 대비가 낮아진다 (흐린 날 구름은 회색 덩어리)
    var flat = clamp((cov - 0.45) * 1.2, 0, 0.6);
    var lit = mix(o.litColor, bgTone, flat);
    var shd = mix(o.shadowColor, bgTone, flat * 0.75);
    var body = mix(lit, shd, 0.45);

    /* (a) 고층 권운 — 새털처럼 가로로 길게 */
    if (cloud < 82) {
      var wisps = Math.max(2, Math.round((4 + cov * 6) * q));
      for (var i = 0; i < wisps; i++) {
        var wx = x + w * (0.02 + rnd() * 0.96);
        var wy = y + h * (0.03 + rnd() * 0.4);
        var wrx = w * (0.10 + rnd() * 0.2);
        var wry = wrx * (0.03 + rnd() * 0.05);
        var rot = (rnd() - 0.5) * 0.22;
        var wa = (0.018 + rnd() * 0.03) * (1 - cov * 0.3);
        var segs = Math.max(4, Math.round(7 * q));
        for (var j = 0; j < segs; j++) {
          var tt = j / (segs - 1) - 0.5;
          softEllipse(ctx,
            wx + tt * wrx * 1.7 + (rnd() - 0.5) * wrx * 0.1,
            wy + tt * wrx * 0.2 + (rnd() - 0.5) * wry,
            wrx * (0.2 + rnd() * 0.3) * (1 - Math.abs(tt) * 0.55),
            wry * (0.5 + rnd() * 0.7), rot,
            mix(lit, '#ffffff', 0.3), wa * (0.5 + rnd() * 0.9), 0.22);
        }
      }
    }

    /* (b) 적운 — 뭉게뭉게. 덮개율 중간에서 가장 발달하고, 흐려지면 사라진다 */
    var cumulusAmount = clamp((cloud - 3) / 34, 0, 1) * clamp((100 - cloud) / 46, 0, 1);
    var clusters = Math.round(cumulusAmount * cumulusAmount * 11 * q);
    for (var c = 0; c < clusters; c++) {
      var depth = Math.pow(rnd(), 0.8);              // 0 = 멀리, 1 = 가까이
      var cx = x + w * (0.02 + rnd() * 0.96);
      var cy = y + h * (0.15 + depth * 0.5);
      var scale = 0.4 + depth * 1.0;
      var R = w * (0.05 + rnd() * 0.05) * scale * (0.8 + cov * 0.4);
      var thin = 0.5 + (1 - depth) * 0.28;
      var baseY = Math.min(cy + R * thin * 0.85, y + h * 0.96);
      var hazeMix = (1 - depth) * 0.4;

      var dSun = Math.sqrt(Math.pow(cx - sunX, 2) + Math.pow((cy - sunYof(o)) * 1.3, 2)) / (w * 0.9);
      var prox = clamp(1 - dSun, 0, 1);
      var clit = mix(mix(lit, o.pal[3], hazeMix), '#ffffff', prox * 0.22);
      var cshd = mix(shd, o.pal[3], hazeMix * 0.55);
      var aBase = (0.05 + cov * 0.1) * (1 - depth * 0.22);
      var sunDir = sunX >= cx ? 1 : -1;

      // 덩어리 본체
      softEllipse(ctx, cx, baseY - R * thin * 0.7, R * 1.9, R * thin * 1.25, 0,
        mix(clit, cshd, 0.45), aBase * 0.55, 0.2);
      // 밑동 (평평한 바닥)
      softEllipse(ctx, cx, baseY - R * thin * 0.18, R * 1.75, R * thin * 0.42, 0,
        mix(cshd, clit, 0.25), aBase * 0.6, 0.25);

      // 꼭대기 마루 — 작은 덩이들을 능선 따라 늘어놓아 윤곽을 만든다
      var lobes = Math.max(7, Math.round((11 + rnd() * 6) * q));
      for (var p = 0; p < lobes; p++) {
        var px01 = (p + rnd() * 0.6) / lobes * 2 - 1;          // -1 .. 1
        var dome = Math.sqrt(Math.max(0, 1 - px01 * px01 * 0.82));
        var ht = R * thin * (1.05 + 0.55 * rnd()) * dome;
        var px = cx + px01 * R * (1.3 + 0.5 * rnd());
        var py = baseY - ht;
        var pr = R * (0.2 + 0.22 * rnd()) * (0.75 + 0.5 * dome);
        var shadeT = clamp(1 - ht / (R * thin * 1.7), 0, 1);
        var col = mix(clit, cshd, Math.pow(shadeT, 0.8) * 0.9);
        if (sunDir > 0 ? px > cx : px < cx) col = mix(col, clit, 0.25 + prox * 0.35);
        softEllipse(ctx, px, py, pr, pr * (0.62 + rnd() * 0.28), 0, col, aBase * (0.65 + shadeT * 0.5), 0.3);
        // 볕을 받는 모서리
        if (ht > R * thin * 1.0 && !o.draft) {
          softEllipse(ctx, px + sunDir * pr * 0.1, py - pr * 0.2, pr * 0.6, pr * 0.4, 0,
            mix(clit, '#ffffff', 0.3 + prox * 0.4), aBase * 1.05, 0.3);
        }
      }
      // 밑동 그림자
      softEllipse(ctx, cx - sunDir * R * 0.1, baseY + R * 0.04, R * 1.4, R * 0.17, 0,
        shade(cshd, -0.1), aBase * 1.15, 0.4);
    }

    /* (c) 층운 — 흐린 날 하늘을 덮는 긴 띠. 위 가장자리만 뭉게, 아래는 부드럽게 */
    if (cloud > 64) {
      var ov = (cloud - 64) / 36;
      var deckCol = slot === 'night' ? mix(o.pal[1], lit, 0.2) : mix(o.pal[2], lit, 0.42);
      // 천정은 두껍고 지평선 쪽은 얇아지는 결
      var dg = ctx.createLinearGradient(0, y, 0, y + h * 0.92);
      dg.addColorStop(0, rgba(mix(deckCol, shd, 0.4), 0.16 * ov));
      dg.addColorStop(0.45, rgba(mix(deckCol, shd, 0.15), 0.11 * ov));
      dg.addColorStop(0.8, rgba(deckCol, 0.035 * ov));
      dg.addColorStop(1, rgba(deckCol, 0));
      ctx.fillStyle = dg;
      ctx.fillRect(x, y, w, h);

      // 하늘을 가로지르는 층의 물결 — 낮은 대비로 결만 만든다
      var bands = Math.max(3, Math.round((5 + ov * 6) * q));
      for (var b2 = 0; b2 < bands; b2++) {
        var bTop = y + h * (0.02 + rnd() * 0.66);
        var bH = h * (0.045 + rnd() * 0.085) * (0.75 + ov * 0.6);
        var bx0 = x - w * 0.15 + rnd() * w * 0.4;
        var bW = w * (0.5 + rnd() * 0.7);
        var ba = (0.03 + ov * 0.055) * (0.7 + rnd() * 0.6);
        // 몸통
        softEllipse(ctx, bx0 + bW * 0.5, bTop + bH * 0.55, bW * 0.55, bH * 0.8, 0,
          mix(deckCol, shd, 0.35), ba, 0.1);
        // 뭉게진 윗면
        var lbl = Math.max(9, Math.round((14 + rnd() * 8) * q));
        for (var k2 = 0; k2 < lbl; k2++) {
          var kx01 = k2 / (lbl - 1);
          var dome2 = Math.sin(Math.PI * clamp(kx01, 0, 1));
          var kx = bx0 + bW * kx01;
          var ky = bTop - bH * (0.35 * dome2) * (0.5 + 0.7 * rnd());
          var kr = bH * (0.4 + 0.45 * rnd()) * (0.5 + 0.7 * dome2);
          softEllipse(ctx, kx, ky, kr * 2.0, kr * 0.55, 0,
            mix(deckCol, lit, 0.18 + 0.2 * rnd()), ba * (0.5 + 0.55 * dome2), 0.16);
        }
        // 아래 그늘
        softEllipse(ctx, bx0 + bW * 0.5, bTop + bH * 0.95, bW * 0.5, bH * 0.28, 0,
          shade(mix(deckCol, shd, 0.5), -0.05), ba * 0.9, 0.25);
      }
    }

    /* (d) 폭풍: 운저를 더 낮고 무겁게 */
    if (family === 'storm') {
      var stg = ctx.createLinearGradient(0, y + h * 0.12, 0, y + h);
      stg.addColorStop(0, rgba(mix(o.pal[0], '#0a0c14', 0.3), 0.06));
      stg.addColorStop(1, rgba(mix(o.pal[0], '#05060a', 0.55), 0.3));
      ctx.fillStyle = stg;
      ctx.fillRect(x, y + h * 0.12, w, h * 0.88);
      flareBand(ctx, sunX, y + h * 0.68, w * 0.22, h * 0.06, mix(lit, '#ffffff', 0.4), 0.07);
    }
  }

  function sunYof(o) { return o.sunY; }

  /* --------------------------------------------------------------- 강수 */

  function drawRain(ctx, x, y, w, h, o) {
    var rnd = o.rnd, u = o.u;
    var n = Math.min(680, Math.round((46 + Math.min(o.precip, 9) * 42) * o.q));
    // 뒤쪽 안개
    var mist = ctx.createLinearGradient(0, y + h * 0.5, 0, y + h);
    mist.addColorStop(0, 'rgba(180,195,215,0)');
    mist.addColorStop(1, 'rgba(180,195,215,0.14)');
    ctx.fillStyle = mist;
    ctx.fillRect(x, y + h * 0.5, w, h * 0.5);

    var slant = -0.16 - rnd() * 0.12;
    for (var i = 0; i < n; i++) {
      var depth = rnd();                     // 0 = 멀리(가늘고 흐림), 1 = 가까이
      var rx = x - w * 0.1 + rnd() * w * 1.2;
      var ry = y + rnd() * h;
      var len = (12 + depth * 46) * u;
      var lw = (0.7 + depth * 1.5) * u;
      var backlit = Math.abs(rx - o.sunX) < w * 0.3 ? 1 : 0;
      var a = (0.05 + depth * 0.14) * (backlit ? 1.6 : 1);
      ctx.strokeStyle = o.night ? 'rgba(198,214,240,' + a.toFixed(3) + ')' : 'rgba(255,255,255,' + a.toFixed(3) + ')';
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + slant * len * 0.5, ry + len);
      ctx.stroke();
    }
    if (o.storm) {
      // 번개가 지나간 잔광
      var lx = x + w * (0.2 + rnd() * 0.6);
      flareBand(ctx, lx, y + h * 0.42, w * 0.16, h * 0.22, '#dfe8ff', 0.08);
    }
  }

  function drawSnow(ctx, x, y, w, h, o) {
    var rnd = o.rnd, u = o.u;
    var n = Math.min(380, Math.round((80 + o.precip * 18) * o.q));
    for (var i = 0; i < n; i++) {
      var depth = Math.pow(rnd(), 0.6);
      var fx = x + rnd() * w;
      var fy = y + rnd() * h;
      var fr = (0.8 + depth * 3.6) * u;
      var fa = 0.3 + depth * 0.55;
      // 보케: 부드러운 원
      var sg = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
      sg.addColorStop(0, rgba('#ffffff', fa));
      sg.addColorStop(0.55, rgba('#ffffff', fa * 0.75));
      sg.addColorStop(1, rgba('#ffffff', 0));
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(fx, fy, fr, 0, Math.PI * 2); ctx.fill();
    }
    var haze = ctx.createLinearGradient(0, y, 0, y + h);
    haze.addColorStop(0, 'rgba(255,255,255,0.03)');
    haze.addColorStop(1, 'rgba(240,246,255,0.16)');
    ctx.fillStyle = haze;
    ctx.fillRect(x, y, w, h);
  }

  /* ----------------------------------------------------------- 톤 필터 */

  var TONES = ['natural', 'warm', 'cool', 'film'];

  function applyTone(ctx, x, y, w, h, tone) {
    if (!tone || tone === 'natural') return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    if (tone === 'warm') {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = 'rgba(255,168,84,0.55)';
      ctx.fillRect(x, y, w, h);
      ctx.globalCompositeOperation = 'overlay';
      var wg = ctx.createLinearGradient(0, y, 0, y + h);
      wg.addColorStop(0, 'rgba(255,214,170,0.05)');
      wg.addColorStop(1, 'rgba(255,150,70,0.16)');
      ctx.fillStyle = wg;
      ctx.fillRect(x, y, w, h);
    } else if (tone === 'cool') {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = 'rgba(86,142,255,0.5)';
      ctx.fillRect(x, y, w, h);
      ctx.globalCompositeOperation = 'overlay';
      var cg = ctx.createLinearGradient(0, y, 0, y + h);
      cg.addColorStop(0, 'rgba(150,190,255,0.12)');
      cg.addColorStop(1, 'rgba(60,110,200,0.08)');
      ctx.fillStyle = cg;
      ctx.fillRect(x, y, w, h);
    } else if (tone === 'film') {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = 'rgba(255,236,204,0.42)';
      ctx.fillRect(x, y, w, h);
      ctx.globalCompositeOperation = 'overlay';
      var fg2 = ctx.createLinearGradient(0, y, 0, y + h);
      fg2.addColorStop(0, 'rgba(40,46,60,0.18)');
      fg2.addColorStop(0.55, 'rgba(120,110,96,0.02)');
      fg2.addColorStop(1, 'rgba(255,226,186,0.2)');
      ctx.fillStyle = fg2;
      ctx.fillRect(x, y, w, h);
      ctx.globalCompositeOperation = 'source-over';
      addGrain(ctx, x, y, w, h, 0.05);
    }
    ctx.restore();
  }

  /* ------------------------------------------------------- 포스터(9:16) */

  function drawStory(ctx, w, h, sky, opts) {
    opts = opts || {};
    prepareCtx(ctx);
    var L = opts.L || {};
    var u = w / 1080;
    var panelH = Math.round(h * 0.278);
    var skyH = h - panelH;
    var ink = '#F2EDE2';
    var dim = 'rgba(242,237,226,0.55)';
    var note = String(opts.note || '').trim();

    paintSky(ctx, 0, 0, w, skyH, sky, { tone: opts.tone, draft: opts.draft });

    var sg = ctx.createLinearGradient(0, skyH * 0.46, 0, skyH);
    sg.addColorStop(0, 'rgba(0,0,0,0)');
    sg.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, skyH * 0.46, w, skyH * 0.54);

    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    setFont(ctx, F.mono, 20 * u, 400);
    fillSpaced(ctx, 'SKYARCHIVE', 64 * u, 92 * u, 5.5 * u, 'left');
    ctx.fillStyle = 'rgba(255,255,255,0.34)';
    ctx.fillRect(64 * u, 110 * u, 132 * u, 1.2 * u);
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    setFont(ctx, F.mono, 17 * u, 400);
    fillSpaced(ctx, sky.plate_no || '', w - 64 * u, 92 * u, 2 * u, 'right');
    if (opts.tag) {
      ctx.fillStyle = 'rgba(255,255,255,0.62)';
      setFont(ctx, F.mono, 14 * u, 400);
      fillSpaced(ctx, opts.tag, 64 * u, 138 * u, 2.4 * u, 'left');
    }

    var quoteSize = 31 * u;
    setFont(ctx, F.sans, quoteSize, 300);
    var qLines = wrapLines(ctx, sky.quote || '', w * 0.72, 3);
    var citySize = 84 * u;
    var metaY = skyH - 138 * u;
    var cityY = metaY - 44 * u;
    var qBottom = cityY - citySize * 1.12;

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.textAlign = 'center';
    for (var li = 0; li < qLines.length; li++) {
      ctx.fillText(qLines[li], w / 2, qBottom - (qLines.length - 1 - li) * (quoteSize * 1.62));
    }

    ctx.fillStyle = '#FFFFFF';
    setFont(ctx, F.serif, citySize, 400);
    var cityName = String(sky.city || '').trim() || '—';
    var cw = ctx.measureText(cityName).width;
    if (cw > w * 0.86) {
      citySize = citySize * (w * 0.86) / cw;
      setFont(ctx, F.serif, citySize, 400);
    }
    ctx.fillText(cityName, w / 2, cityY);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    setFont(ctx, F.mono, 20 * u, 400);
    var partsMet = [sky.slot_label, sky.weather, sky.country, sky.hour_label].filter(function (x) { return !!x; });
    fillSpaced(ctx, partsMet.join(' · '), w / 2, metaY, 2.2 * u, 'center');

    if (note) {
      ctx.fillStyle = 'rgba(255,255,255,0.66)';
      setFont(ctx, F.sans, 24 * u, 400);
      ctx.fillText('— ' + note + ' —', w / 2, metaY + 46 * u);
    }
    ctx.textAlign = 'left';

    var panelBase = mix(sky.palette[0], '#07080A', 0.87);
    ctx.fillStyle = panelBase;
    ctx.fillRect(0, skyH, w, panelH);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(64 * u, skyH, w - 128 * u, 1 * u);

    var pad = 64 * u;
    ctx.fillStyle = ink;
    setFont(ctx, F.mono, 38 * u, 500);
    fillSpaced(ctx, sky.date_label || '', pad, skyH + 96 * u, 2.4 * u, 'left');
    ctx.fillStyle = dim;
    setFont(ctx, F.mono, 22 * u, 400);
    fillSpaced(ctx, sky.date_full || '', w - pad, skyH + 96 * u, 1.2 * u, 'right');

    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(pad, skyH + 136 * u, w - pad * 2, 1 * u);

    // 핵심 수치만 네 칸으로 — 기온 · 최고/최저 · 구름/강수 · 일출/일몰
    var spec = [
      [L.temp || 'THIS HOUR', fmtTemp(sky.hour_temp != null ? sky.hour_temp : sky.temp_max)],
      [L.highlow || 'HIGH / LOW', fmtTemp(sky.temp_max) + ' / ' + fmtTemp(sky.temp_min)],
      [L.cloudprecip || 'CLOUD / RAIN', (sky.cloud == null ? '—' : Math.round(sky.cloud) + '%') + ' · ' + fmtNum(sky.precip, 1) + 'mm'],
      [L.sun || 'SUNRISE / SUNSET', (sky.sunrise || '--:--') + ' / ' + (sky.sunset || '--:--')]
    ];
    var colW = (w - pad * 2) * 0.5;
    var rowH = 100 * u;
    var gridY = skyH + 200 * u;
    for (var k = 0; k < spec.length; k++) {
      var col = k % 2, rowi = Math.floor(k / 2);
      var gx = col === 0 ? pad : pad + colW * 1.04;
      var gy = gridY + rowi * rowH;
      ctx.fillStyle = dim;
      setFont(ctx, F.mono, 18 * u, 500);
      fillSpaced(ctx, spec[k][0], gx, gy, 1.8 * u, 'left');
      ctx.fillStyle = ink;
      setFont(ctx, F.mono, 30 * u, 500);
      var valW = ctx.measureText(spec[k][1]).width;
      if (valW > colW * 0.94) setFont(ctx, F.mono, 30 * u * (colW * 0.94) / valW, 500);
      fillSpaced(ctx, spec[k][1], gx, gy + 36 * u, 0.8 * u, 'left');
    }

    /* 관측 근거 — 어느 시각의 어떤 기록으로 그렸는지 */
    var prov = String(sky.provenance || '').trim();
    if (prov) {
      var provY = gridY + 2 * rowH;          // 마지막 행 아래
      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      ctx.fillRect(pad, provY - 16 * u, w - pad * 2, 1 * u);
      var provSize = 20 * u;
      setFont(ctx, F.mono, provSize, 500);
      var provW = measureSpaced(ctx, prov, 1.1 * u);
      if (provW > w - pad * 2) {
        provSize = provSize * (w - pad * 2) / provW;
        setFont(ctx, F.mono, provSize, 500);
      }
      ctx.fillStyle = 'rgba(242,237,226,0.58)';
      fillSpaced(ctx, prov, pad, provY + 28 * u, 1.1 * u, 'left');
    }

    if (opts.watermark !== false) {
      // 바이럴 워터마크 — 저장한 이미지에 사이트 주소가 함께 찍힌다
      var wm = String(sky.watermark || opts.watermarkText || 'SkyArchive').trim();
      var wmSize = 19 * u;
      setFont(ctx, F.mono, wmSize, 500);
      var wmW = measureSpaced(ctx, wm, 0.7 * u);
      var wmMax = w - pad * 2 - 200 * u;
      if (wmW > wmMax) {
        wmSize = wmSize * wmMax / wmW;
        setFont(ctx, F.mono, wmSize, 500);
      }
      ctx.fillStyle = 'rgba(242,237,226,0.52)';
      fillSpaced(ctx, wm, pad, h - 30 * u, 0.7 * u, 'left');
      // CC BY 4.0 표기 (Open-Meteo)
      ctx.fillStyle = 'rgba(242,237,226,0.42)';
      setFont(ctx, F.mono, 15 * u, 500);
      fillSpaced(ctx, 'DATA · OPEN-METEO', w - pad, h - 30 * u, 1.5 * u, 'right');
    }
  }

  /* ------------------------------------------------------------ 두 하늘 */

  function drawDuo(ctx, w, h, a, b, optsA, optsB, L) {
    L = L || {};
    prepareCtx(ctx);
    var half = Math.round(w / 2);
    paintSky(ctx, 0, 0, half, h, a, { tone: (optsA || {}).tone });
    paintSky(ctx, half, 0, w - half, h, b, { tone: (optsB || {}).tone });
    var items = [[a, optsA || {}, 0, half], [b, optsB || {}, half, w - half]];
    for (var i = 0; i < items.length; i++) {
      var sky = items[i][0], ox = items[i][2], iw = items[i][3], o = items[i][1];
      var sgm = ctx.createLinearGradient(0, h * 0.6, 0, h);
      sgm.addColorStop(0, 'rgba(0,0,0,0)');
      sgm.addColorStop(1, 'rgba(0,0,0,0.55)');
      ctx.fillStyle = sgm;
      ctx.fillRect(ox, h * 0.6, iw, h * 0.4);

      ctx.fillStyle = '#FFFFFF';
      setFont(ctx, F.serif, 40, 400);
      ctx.textAlign = 'center';
      var nm = String(sky.city || '').trim() || '—';
      var nmW = ctx.measureText(nm).width;
      if (nmW > iw * 0.82) setFont(ctx, F.serif, 40 * (iw * 0.82) / nmW, 400);
      ctx.fillText(nm, ox + iw / 2, h - 250);

      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      setFont(ctx, F.mono, 16, 400);
      fillSpaced(ctx, (sky.slot_label || '') + ' · ' + (sky.weather || ''), ox + iw / 2, h - 212, 1.6, 'center');
      fillSpaced(ctx, fmtTemp(sky.hour_temp != null ? sky.hour_temp : sky.temp_max) + ' / ' + fmtTemp(sky.temp_min), ox + iw / 2, h - 182, 1.2, 'center');
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      setFont(ctx, F.mono, 16, 400);
      fillSpaced(ctx, (sky.date_label || '') + (sky.hour_label ? ' · ' + sky.hour_label : ''), ox + iw / 2, h - 140, 2, 'center');
      var nt = String(o.note || '').trim();
      if (nt) {
        ctx.fillStyle = 'rgba(255,255,255,0.62)';
        setFont(ctx, F.sans, 18, 400);
        ctx.fillText(nt, ox + iw / 2, h - 104);
      }
      ctx.textAlign = 'left';
    }
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(half - 0.5, 0, 1, h);
    var wm = String((a && a.watermark) || 'SkyArchive');
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    setFont(ctx, F.mono, 16, 400);
    fillSpaced(ctx, wm, w / 2, h - 40, 0.8, 'center');
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    setFont(ctx, F.mono, 12.5, 400);
    fillSpaced(ctx, 'DATA · OPEN-METEO', w - 20, h - 40, 1.2, 'right');
  }

  /* --------------------------------------------------------- 인쇄용 A4 */

  /* 참고: A4·잠금화면 렌더러는 지금 화면(미니멀 UI)에서 쓰지 않는다.
     인쇄물 판매를 다시 붙일 때를 위해 남겨 둔 것으로, 앱에서는 호출하지 않는다. */
  function drawA4(ctx, w, h, sky, opts, L) {
    opts = opts || {};
    prepareCtx(ctx);
    L = L || {};
    var paper = '#F7F3EA';
    var ink = '#171610', dim = 'rgba(23,22,16,0.55)';
    var pad = Math.round(w * 0.078);
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);

    var pw = w - pad * 2;
    var skyH = Math.round(pw * 1.02);
    paintSky(ctx, pad, pad, pw, skyH, sky, { flat: true, tone: opts.tone });

    var y = pad + skyH;

    ctx.fillStyle = ink;
    setFont(ctx, F.serif, 86, 400);
    var cityName = String(sky.city || '').trim() || '—';
    ctx.fillText(cityName, pad, y + 118);
    var cw2 = ctx.measureText(cityName).width;
    ctx.fillStyle = dim;
    setFont(ctx, F.mono, 21, 400);
    fillSpaced(ctx, (sky.slot_label || '') + '  ·  ' + (sky.weather || ''), pad + cw2 + 26, y + 112, 2, 'left');

    ctx.fillStyle = dim;
    setFont(ctx, F.mono, 23, 400);
    fillSpaced(ctx, sky.date_full || sky.date_label || '', pad, y + 164, 1.4, 'left');
    var prov = String(sky.provenance || '').trim();
    if (prov) {
      var provSize = 15;
      setFont(ctx, F.mono, provSize, 400);
      var provW = measureSpaced(ctx, prov, 1);
      var provMax = pw * 0.52;
      if (provW > provMax) {
        provSize = provSize * provMax / provW;
        setFont(ctx, F.mono, provSize, 400);
      }
      fillSpaced(ctx, prov, w - pad, y + 164, 1, 'right');
    }

    ctx.fillStyle = ink;
    setFont(ctx, F.sans, 28, 300);
    var ql = wrapLines(ctx, sky.quote || '', pw * 0.86, 2);
    for (var i = 0; i < ql.length; i++) ctx.fillText(ql[i], pad, y + 222 + i * 42);

    var spec = [
      ['MAX', fmtTemp(sky.temp_max)], ['MIN', fmtTemp(sky.temp_min)],
      ['CLOUD', (sky.cloud == null ? '—' : Math.round(sky.cloud) + '%')],
      ['PRECIP', fmtNum(sky.precip, 1) + 'mm'],
      ['WIND', fmtNum(sky.wind, 1) + 'km/h'],
      ['SUNRISE', sky.sunrise || '--:--'], ['SUNSET', sky.sunset || '--:--'],
      ['COORD', sky.coord_label || '—']
    ];
    var sy = h - 248;
    var cwid = pw / 4;
    for (var k = 0; k < spec.length; k++) {
      var col = k % 4, rowi = Math.floor(k / 4);
      var gx = pad + col * cwid;
      var gy = sy + rowi * 74;
      ctx.fillStyle = dim;
      setFont(ctx, F.mono, 14, 400);
      fillSpaced(ctx, spec[k][0], gx, gy, 1.8, 'left');
      ctx.fillStyle = ink;
      setFont(ctx, F.mono, 23, 400);
      ctx.fillText(spec[k][1], gx, gy + 28);
    }

    ctx.fillStyle = 'rgba(23,22,16,0.16)';
    ctx.fillRect(pad, h - 96, pw, 1);
    ctx.fillStyle = dim;
    setFont(ctx, F.mono, 15, 400);
    fillSpaced(ctx, 'SKYARCHIVE', pad, h - 62, 4.4, 'left');
    fillSpaced(ctx, sky.plate_no || '', w - pad, h - 62, 2, 'right');

    if (opts.watermark) {
      ctx.fillStyle = 'rgba(242,237,226,0.55)';
      setFont(ctx, F.serif, 26, 400);
      ctx.textAlign = 'right';
      ctx.fillText('SkyArchive', w - pad, pad + skyH - 24);
      ctx.textAlign = 'left';
    }
  }

  /* ------------------------------------------------------- 잠금화면 시안 */

  function drawLock(ctx, w, h, sky, opts) {
    opts = opts || {};
    prepareCtx(ctx);
    paintSky(ctx, 0, 0, w, h, sky, { tone: opts.tone });
    var sg = ctx.createLinearGradient(0, h * 0.55, 0, h);
    sg.addColorStop(0, 'rgba(0,0,0,0)');
    sg.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, h * 0.55, w, h * 0.45);

    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    setFont(ctx, F.mono, 22, 400);
    fillSpaced(ctx, 'SKYARCHIVE', w / 2, 470, 7, 'center');

    ctx.fillStyle = '#FFFFFF';
    setFont(ctx, F.serif, 96, 400);
    ctx.textAlign = 'center';
    ctx.fillText(String(sky.city || '').trim() || '—', w / 2, h - 520);

    setFont(ctx, F.sans, 30, 300);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    var ql = wrapLines(ctx, sky.quote || '', w * 0.78, 2);
    for (var i = 0; i < ql.length; i++) ctx.fillText(ql[i], w / 2, h - 430 + i * 44);

    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    setFont(ctx, F.mono, 20, 400);
    fillSpaced(ctx, (sky.date_label || '') + '   ' + (sky.slot_label || ''), w / 2, h - 300, 3, 'center');
    fillSpaced(ctx, (sky.sunrise || '') + '  →  ' + (sky.sunset || ''), w / 2, h - 264, 3, 'center');
    ctx.textAlign = 'left';
  }

  var api = {
    paintSky: paintSky,
    prepareCtx: prepareCtx,
    drawStory: drawStory,
    drawDuo: drawDuo,
    drawA4: drawA4,
    drawLock: drawLock,
    applyTone: applyTone,
    fmtTemp: fmtTemp,
    fmtNum: fmtNum,
    TONES: TONES,
    FONTS: F,
    _internal: { mulberry32: mulberry32, mix: mix, rgba: rgba, softEllipse: softEllipse }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SkyRender = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
