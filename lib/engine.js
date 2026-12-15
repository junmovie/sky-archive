'use strict';
/**
 * SkyArchive — 결정론적 하늘 팔레트 엔진 (서버)
 *
 * 같은 (날짜, 좌표, 기상값) 조합은 언제나 같은 4색 팔레트를 만든다.
 * 원본 미니앱(Python/Flask) 엔진을 그대로 옮긴 것이라 결과가 동일하다.
 *
 * 서버는 "데이터"만 만든다. 사용자에게 보이는 문구(날씨 이름, 인용구, 날짜 표기)는
 * 전부 브라우저에서 언어별로 붙인다 — 3개 언어를 한 곳에서 관리하기 위해서.
 */

const CACHE_VERSION = 'v4';
const QUOTE_COUNT = 5;

const SLOT_IDS = ['dawn', 'day', 'sunset', 'night'];

// (색상, 채도%, 밝기%) — 천정에서 지평선 순서 (4색 그라데이션)
const SLOT_PROFILE = {
  dawn: [[233, 52, 13], [247, 45, 26], [301, 32, 45], [24, 56, 73]],
  day: [[209, 60, 43], [203, 56, 57], [195, 46, 71], [42, 38, 86]],
  sunset: [[252, 40, 14], [273, 36, 29], [346, 46, 46], [30, 80, 68]],
  night: [[235, 48, 6], [228, 42, 12], [216, 32, 20], [203, 26, 28]]
};

// WMO 코드 -> 날씨 계열 (이름표는 브라우저에서 붙인다)
const FAMILY_BY_CODE = {
  0: 'clear', 1: 'clear', 2: 'partly', 3: 'cloud',
  45: 'fog', 48: 'fog',
  51: 'rain', 53: 'rain', 55: 'rain', 56: 'rain', 57: 'rain',
  61: 'rain', 63: 'rain', 65: 'rain', 66: 'rain', 67: 'rain',
  71: 'snow', 73: 'snow', 75: 'snow', 77: 'snow',
  80: 'rain', 81: 'rain', 82: 'storm',
  85: 'snow', 86: 'snow',
  95: 'storm', 96: 'storm', 99: 'storm'
};

const CLOUD_FALLBACK = {
  clear: 6, partly: 35, cloud: 85, fog: 90, rain: 88, snow: 80, storm: 95
};

/* ------------------------------------------------------------------ 유틸 */

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** mulberry32 — Python 원본과 동일한 수열 */
function Rng(seed) {
  this.s = seed >>> 0;
}
Rng.prototype.next = function () {
  let s = (this.s + 0x6D2B79F5) >>> 0;
  this.s = s;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), 1 | t) >>> 0;
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) >>> 0;
  t = (t ^ (t >>> 14)) >>> 0;
  return t / 4294967296;
};
Rng.prototype.uniform = function (a, b) {
  return a + (b - a) * this.next();
};

function hslToHex(h, s, l) {
  h = ((h % 360) + 360) % 360;
  s = clamp(s, 0, 100) / 100;
  l = clamp(l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r, g, b;
  if (h < 60) { r = c; g = x; b = 0; }
  else if (h < 120) { r = x; g = c; b = 0; }
  else if (h < 180) { r = 0; g = c; b = x; }
  else if (h < 240) { r = 0; g = x; b = c; }
  else if (h < 300) { r = x; g = 0; b = c; }
  else { r = c; g = 0; b = x; }
  return rgbToHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}

function hexToRgb(h) {
  let v = String(h || '#000000').replace('#', '');
  if (v.length === 3) v = v[0] + v[0] + v[1] + v[1] + v[2] + v[2];
  return [
    parseInt(v.slice(0, 2), 16) || 0,
    parseInt(v.slice(2, 4), 16) || 0,
    parseInt(v.slice(4, 6), 16) || 0
  ];
}

function rgbToHex(rgb) {
  return '#' + rgb.map(function (v) {
    const s = Math.round(clamp(v, 0, 255)).toString(16);
    return s.length < 2 ? '0' + s : s;
  }).join('');
}

function lerpHex(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

/** 지평선 색의 색상만 가져와 UI에서 읽히는 채도·밝기로 보정 */
function accentFrom(colors) {
  const src = (colors && colors[colors.length - 1]) || '#9aa6b4';
  const c = hexToRgb(src).map(function (v) { return v / 255; });
  const mx = Math.max(c[0], c[1], c[2]);
  const mn = Math.min(c[0], c[1], c[2]);
  const d = mx - mn;
  const sat = mx === 0 ? 0 : d / mx;
  if (d < 0.02) return hslToHex(210, 14, 62);
  let hh;
  if (mx === c[0]) hh = (60 * ((c[1] - c[2]) / d) + 360) % 360;
  else if (mx === c[1]) hh = 60 * ((c[2] - c[0]) / d) + 120;
  else hh = 60 * ((c[0] - c[1]) / d) + 240;
  return hslToHex(hh, clamp(Math.max(sat * 130, 30), 24, 72), 60);
}

function hhmmToMin(v) {
  if (!v || String(v).indexOf(':') < 0) return null;
  const p = String(v).split(':');
  const h = parseInt(p[0], 10), m = parseInt(p[1], 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

function num(v, dflt) {
  if (v === null || v === undefined) return dflt;
  const f = Number(v);
  if (!isFinite(f)) return dflt;
  return f;
}

function hhmm(iso) {
  if (typeof iso !== 'string' || iso.indexOf('T') < 0) return null;
  return iso.split('T')[1].slice(0, 5);
}

function kstToday(now) {
  const base = now === undefined ? Date.now() : now;
  return new Date(base + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function isRealDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) return false;
  const y = +date.slice(0, 4), m = +date.slice(5, 7), d = +date.slice(8, 10);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function addDays(date, n) {
  const t = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)));
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

/* --------------------------------------------------------------- 팔레트 */

function buildPalette(seed, slot, cloud, precip, tmax, family) {
  const rng = new Rng(seed);
  const base = SLOT_PROFILE[slot] || SLOT_PROFILE.day;
  const overcast = clamp((cloud - 42) / 58, 0, 1);
  const wet = clamp(precip / 8, 0, 1);
  let tempShift = clamp((tmax - 14) * 0.45, -9, 9);
  if (family === 'snow') tempShift -= 4;

  const out = [];
  for (let i = 0; i < base.length; i++) {
    const h = base[i][0], s = base[i][1], l = base[i][2];
    let hh = h + tempShift + rng.uniform(-9, 9);
    const ss = s * (1 - 0.52 * overcast) * (1 - 0.22 * wet) + rng.uniform(-5, 5);
    let ll = l + 10.5 * overcast * (1 - i * 0.16) - 5 * wet * (1 - i * 0.35) + rng.uniform(-2.4, 2.4);
    hh = hh + (212 - hh) * 0.16 * overcast;
    if (i > 0) {
      const lift = slot === 'night' ? 3.5 : 3;
      ll = Math.max(ll, out[i - 1][2] + lift);
    }
    ll = clamp(ll, 3, 95);
    out.push([hh, clamp(ss, 2, 100), ll]);
  }
  return out.map(function (p) { return hslToHex(p[0], p[1], p[2]); });
}

function anchorPalettes(seed, cloud, precip, tmax, family) {
  const pals = {};
  const order = ['night', 'dawn', 'day', 'sunset'];
  for (let i = 0; i < order.length; i++) {
    pals[order[i]] = buildPalette((seed ^ (((i + 1) * 0x9E3779B1) >>> 0)) >>> 0,
      order[i], cloud, precip, tmax, family);
  }
  return pals;
}

/** 일출·일몰을 기준으로 하루를 밤→새벽→낮→노을→밤으로 나눈 앵커 시각 */
function anchorTimes(sr, ss) {
  if (sr === null || ss === null || ss <= sr) { sr = 360; ss = 1080; }
  const pts = [
    [0, 'night'],
    [Math.max(0, sr / 60 - 1.6), 'night'],
    [sr / 60 + 0.15, 'dawn'],
    [(sr + ss) / 120, 'day'],
    [ss / 60 - 0.25, 'sunset'],
    [Math.min(24, ss / 60 + 1.7), 'night'],
    [24, 'night']
  ];
  pts.sort(function (a, b) { return a[0] - b[0]; });
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const h = pts[i][0], name = pts[i][1];
    if (out.length && Math.abs(h - out[out.length - 1][0]) < 0.08) out[out.length - 1] = [h, name];
    else out.push([h, name]);
  }
  return out;
}

function paletteAt(hour, anchors, pals) {
  hour = clamp(hour, 0, 24);
  for (let i = 0; i < anchors.length - 1; i++) {
    const h0 = anchors[i][0], n0 = anchors[i][1];
    const h1 = anchors[i + 1][0], n1 = anchors[i + 1][1];
    if (hour >= h0 && hour <= h1) {
      const t = h1 - h0 < 1e-6 ? 0 : (hour - h0) / (h1 - h0);
      const a = pals[n0], b = pals[n1];
      const out = [];
      for (let k = 0; k < 4; k++) out.push(lerpHex(a[k], b[k], t));
      return out;
    }
  }
  return pals[anchors[anchors.length - 1][1]];
}

/** 2시간 간격 13개 키프레임 — 프런트가 슬라이더에서 부드럽게 보간한다 */
function buildTimeline(anchors, pals, step) {
  step = step || 2;
  const out = [];
  for (let h = 0; h <= 24; h += step) out.push({ h: h, pal: paletteAt(h, anchors, pals) });
  return out;
}

function gridPalette(timeline, hour) {
  hour = clamp(hour, 0, 24);
  const step = 2;
  const idx = Math.min(Math.floor(hour / step), timeline.length - 2);
  const t = (hour - timeline[idx].h) / step;
  const a = timeline[idx].pal, b = timeline[idx + 1].pal;
  const out = [];
  for (let k = 0; k < 4; k++) out.push(lerpHex(a[k], b[k], t));
  return out;
}

function slotAtHour(hour, sr, ss) {
  if (sr === null || ss === null) { sr = 360; ss = 1080; }
  if (hour < sr / 60 - 1 || hour > ss / 60 + 1) return 'night';
  if (hour <= sr / 60 + 1.2) return 'dawn';
  if (hour >= ss / 60 - 1.6) return 'sunset';
  return 'day';
}

function pickSound(hour, sr, ss, family, precip, wind) {
  const isNight = sr !== null && ss !== null && (hour < sr / 60 - 1 || hour > ss / 60 + 1);
  if (precip >= 0.2 && (family === 'rain' || family === 'storm')) return 'rain';
  if (isNight) return 'night';
  if (family === 'snow' || family === 'cloud' || family === 'fog' || wind >= 25) return 'wind';
  return 'clear';
}

function quoteIndex(seed, family) {
  const rng = new Rng((seed ^ 0x9E3779B9) >>> 0);
  return Math.floor(rng.next() * QUOTE_COUNT) % QUOTE_COUNT;
}

/* ---------------------------------------------------------- 메모리 캐시 */

const CACHE = new Map();
const CACHE_MAX = 400;

function cacheGet(key, ttl) {
  const hit = CACHE.get(key);
  if (!hit) return null;
  if (ttl !== null && ttl !== undefined && Date.now() - hit.at > ttl * 1000) {
    CACHE.delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(key, value) {
  if (CACHE.size >= CACHE_MAX) {
    // 가장 오래된 항목부터 버린다
    const first = CACHE.keys().next();
    if (!first.done) CACHE.delete(first.value);
  }
  CACHE.set(key, { at: Date.now(), value: value });
}

function cacheClear() { CACHE.clear(); }

/* ------------------------------------------------------------- 조립 */

function sha1(input) {
  return require('crypto').createHash('sha1').update(input).digest('hex');
}
function sha256(input) {
  return require('crypto').createHash('sha256').update(input).digest('hex');
}

/**
 * 하늘 한 장을 만든다.
 * @param {object} o  {date, lat, lon, tz, slot, hour, name, country, ttl, now}
 * @param {function} weatherRow  (date, lat, lon, tz) => {row, source}
 */
async function buildSky(o, weatherRow) {
  const date = o.date;
  const lat = o.lat, lon = o.lon;
  const tz = o.tz || 'auto';
  const slot = SLOT_IDS.indexOf(o.slot) >= 0 ? o.slot : 'day';
  const hourIn = (o.hour === null || o.hour === undefined) ? null : o.hour;
  const ttl = (o.ttl === undefined) ? null : o.ttl;

  const hkey = hourIn === null ? '' : 'h' + hourIn.toFixed(2);
  const key = 'sky' + CACHE_VERSION + '_' + sha1(
    [date, lat.toFixed(4), lon.toFixed(4), slot, hkey].join('|')
  ).slice(0, 24);

  let payload = cacheGet(key, ttl);
  let fromCache = false;
  if (payload) {
    payload = Object.assign({}, payload);
    fromCache = true;
  } else {
    const res = await weatherRow(date, lat, lon, tz);
    const row = res.row;
    const source = res.source;

    const code = Math.round(num(row.weather_code, 3));
    const tmax = Math.round(num(row.temperature_2m_max, 0) * 10) / 10;
    const tmin = Math.round(num(row.temperature_2m_min, 0) * 10) / 10;
    const precip = Math.round(num(row.precipitation_sum, 0) * 10) / 10;
    let cloudRaw = num(row.cloud_cover_mean, null);
    const wind = Math.round(num(row.wind_speed_10m_max, 0) * 10) / 10;
    const sunrise = hhmm(row.sunrise);
    const sunset = hhmm(row.sunset);
    const family = FAMILY_BY_CODE[code] || 'cloud';
    if (cloudRaw === null) cloudRaw = CLOUD_FALLBACK[family] || 50;
    const cloud = Math.round(clamp(cloudRaw, 0, 100));

    const srMin = hhmmToMin(sunrise);
    const ssMin = hhmmToMin(sunset);
    const seed = parseInt(sha256(
      [date, lat.toFixed(4), lon.toFixed(4), tmax.toFixed(1), tmin.toFixed(1), cloud, precip.toFixed(1)].join('|')
    ).slice(0, 12), 16) >>> 0;

    const pals = anchorPalettes(seed, cloud, precip, tmax, family);
    const anchors = anchorTimes(srMin, ssMin);
    const timeline = buildTimeline(anchors, pals);

    let hour = hourIn;
    if (hour === null) {
      const srH = (srMin === null ? 360 : srMin) / 60;
      const ssH = (ssMin === null ? 1080 : ssMin) / 60;
      const dflt = {
        dawn: Math.max(0, srH + 0.3),
        day: (srH + ssH) / 2,
        sunset: ssH - 0.4,
        night: Math.min(23.5, ssH + 2.6)
      };
      hour = dflt[slot] === undefined ? 12 : dflt[slot];
    }
    hour = Math.round(clamp(hour, 0, 24) * 100) / 100;

    const palette = gridPalette(timeline, hour);
    const accent = accentFrom(palette);
    const isNight = srMin !== null && ssMin !== null && (hour < srMin / 60 - 1 || hour > ssMin / 60 + 1);
    const resolvedSlot = slotAtHour(hour, srMin, ssMin);

    payload = {
      ok: true,
      date: date,
      slot: resolvedSlot,
      slot_request: slot,
      hour: hour,
      hour_label: pad2(Math.floor(hour)) + ':' + pad2(Math.round((hour % 1) * 60) % 60),
      weather_code: code,
      family: family,
      temp_max: tmax,
      temp_min: tmin,
      cloud: cloud,
      precip: precip,
      wind: wind,
      sunrise: sunrise,
      sunset: sunset,
      sunrise_min: srMin,
      sunset_min: ssMin,
      lat: Math.round(lat * 10000) / 10000,
      lon: Math.round(lon * 10000) / 10000,
      coord_label: Math.abs(lat).toFixed(2) + '°' + (lat >= 0 ? 'N' : 'S') + ' ' +
                   Math.abs(lon).toFixed(2) + '°' + (lon >= 0 ? 'E' : 'W'),
      timezone: tz,
      night: isNight,
      palette: palette,
      timeline: timeline,
      accent: accent,
      seed: seed,
      quote_index: quoteIndex(seed, family),
      sound: pickSound(hour, srMin, ssMin, family, precip, wind),
      source: source,
      plate_no: date.replace(/-/g, '') + '·' + ('000' + (seed % 0xFFFF).toString(16).toUpperCase()).slice(-4),
      updated_at: Math.floor(Date.now() / 1000)
    };
    cacheSet(key, payload);
  }

  const out = Object.assign({}, payload);
  if (o.name) out.city = o.name;
  if (o.country) out.country = o.country;
  out.cached = fromCache;
  return out;
}

function pad2(n) {
  n = Math.round(n);
  return (n < 10 ? '0' : '') + n;
}

module.exports = {
  CACHE_VERSION,
  QUOTE_COUNT,
  SLOT_IDS,
  FAMILY_BY_CODE,
  CLOUD_FALLBACK,
  buildSky,
  buildPalette,
  anchorPalettes,
  anchorTimes,
  paletteAt,
  buildTimeline,
  gridPalette,
  accentFrom,
  hslToHex,
  hexToRgb,
  rgbToHex,
  lerpHex,
  slotAtHour,
  pickSound,
  quoteIndex,
  kstToday,
  addDays,
  isRealDate,
  hhmmToMin,
  Rng,
  cacheClear,
  clamp
};
