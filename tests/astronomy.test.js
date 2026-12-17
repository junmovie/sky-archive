'use strict';
/* SkyArchive — 실제 천문 계산(달 출물·위치·기울기·시직경)과 Warm 톤 경계선 점검
 *
 * 기준값은 MET Norway Sunrise API (3.0) 의 달 출몰·남중 값이다.
 *   https://api.met.no/weatherapi/sunrise/3.0/moon?lat=..&lon=..&date=..&offset=..
 */
const test = require('node:test');
const assert = require('node:assert');

let createCanvas = null;
try {
  createCanvas = require('@napi-rs/canvas').createCanvas;
} catch (e) {
  try {
    createCanvas = require('/workspace/.tools/skyrender/node_modules/@napi-rs/canvas').createCanvas;
  } catch (e2) { createCanvas = null; }
}
if (createCanvas) global.__createCanvas = (w, h) => createCanvas(w, h);

const R = require('../public/assets/render.js');
const X = R._internal;

const HOUSTON = { lat: 29.7604, lon: -95.3698, tz: 'America/Chicago' };
const SEOUL = { lat: 37.5665, lon: 126.978, tz: 'Asia/Seoul' };

function scene(date, hour, place) {
  return X.moonScene(Object.assign({ date, hour }, place));
}
const deg = (rad) => rad * 180 / Math.PI;

/* ─────────────────────────────────────────────── 좌표·시간 */

test('타임존 오프셋: 1969년 휴스턴은 CDT(-300분), 서울은 +540분', () => {
  const ms = Date.UTC(1969, 6, 22, 2, 50);
  assert.strictEqual(X.tzOffsetMin('America/Chicago', ms, -95.37), -300);
  assert.strictEqual(X.tzOffsetMin('Asia/Seoul', ms, 126.98), 540);
});

test('모르는 타임존은 경도로 어림한다', () => {
  const ms = Date.UTC(2026, 0, 1, 0, 0);
  assert.strictEqual(X.tzOffsetMin('auto', ms, 126.978), 508);     // 126.978/15*60 ≈ 508
  assert.strictEqual(X.tzOffsetMin('Not/AZone', ms, -75), -300);
});

/* ─────────────────────────────────────────────── 태양 (경로 전체 검증) */

test('태양 고도: 일출 시각의 태양은 지평선 바로 아래(-0.83°)에 있다', () => {
  // 서울 2026-06-21 일출 05:11 (Open-Meteo 기록)
  const jd = X.julianDay(X.localMs('2026-06-21', 5 + 11 / 60, SEOUL.tz, SEOUL.lon));
  const s = X.sunEquatorial(jd);
  const alt = X.altAzOf(s.ra, s.dec, SEOUL.lat, SEOUL.lon, jd).alt;
  assert.ok(Math.abs(alt + 0.83) < 0.35, '일출 태양고도=' + alt.toFixed(2));
});

test('태양 고도: 서울 하지 정오 남중 고도는 90-위도+23.44 = 75.9°', () => {
  const jd = X.julianDay(X.localMs('2026-06-21', 12.55, SEOUL.tz, SEOUL.lon));
  const s = X.sunEquatorial(jd);
  const alt = X.altAzOf(s.ra, s.dec, SEOUL.lat, SEOUL.lon, jd).alt;
  assert.ok(Math.abs(alt - 75.87) < 0.8, '남중 고도=' + alt.toFixed(2));
});

/* ────────────────────────────────── 달 위치 — MET Norway 기준값과 대조 */

test('달 남중: 휴스턴 1969-07-21 18:43 (MET 48.41° / 방위 180°)', () => {
  const m = scene('1969-07-21', 18 + 43 / 60, HOUSTON);
  assert.ok(Math.abs(m.alt - 48.41) < 0.35, 'alt=' + m.alt.toFixed(2));
  assert.ok(Math.abs(m.az - 180) < 1.5, 'az=' + m.az.toFixed(1));
});

test('달 남중: 서울 2026-12-17 18:33 (MET 53.52° / 방위 180°)', () => {
  const m = scene('2026-12-17', 18 + 33 / 60, SEOUL);
  assert.ok(Math.abs(m.alt - 53.52) < 0.35, 'alt=' + m.alt.toFixed(2));
  assert.ok(Math.abs(m.az - 180) < 1.5, 'az=' + m.az.toFixed(1));
});

test('달 출몰 방위: 휴스턴 달뜸 12:55 방위 101.4°, 달짐 00:23 방위 255.4°', () => {
  const rise = scene('1969-07-21', 12 + 55 / 60, HOUSTON);
  const set = scene('1969-07-22', 0 + 23 / 60, HOUSTON);
  assert.ok(Math.abs(rise.az - 101.36) < 1.5, 'rise az=' + rise.az.toFixed(1));
  assert.ok(Math.abs(set.az - 255.4) < 1.5, 'set az=' + set.az.toFixed(1));
  assert.ok(Math.abs(rise.alt) < 1.5, 'rise alt=' + rise.alt.toFixed(2));
  assert.ok(Math.abs(set.alt) < 1.5, 'set alt=' + set.alt.toFixed(2));
});

test('달 출몰: 서울 2026-12-17 달뜸 12:23 방위 89.9° — 지평선 위/아래가 갈린다', () => {
  const before = scene('2026-12-17', 11 + 30 / 60, SEOUL);
  const after = scene('2026-12-17', 13 + 30 / 60, SEOUL);
  assert.ok(before.alt < 0, '달뜸 전인데 고도 ' + before.alt.toFixed(1));
  assert.ok(after.alt > 0, '달뜸 뒤인데 고도 ' + after.alt.toFixed(1));
});

/* ─────────────────────────────────────────────── 위상 */

test('위상: 2026-08-12 개기일식(삭)은 illum ≈ 0', () => {
  const m = scene('2026-08-12', 17.75, SEOUL);
  assert.ok(m.illum < 0.02, 'illum=' + m.illum.toFixed(3));
});

test('위상: 2026-11-24 보름(망)은 illum > 0.97', () => {
  const m = scene('2026-11-24', 13, SEOUL);
  assert.ok(m.illum > 0.97, 'illum=' + m.illum.toFixed(3));
  assert.ok(Math.abs(m.phase - 0.5) < 0.03, 'phase=' + m.phase.toFixed(3));
});

test('위상: 새 계산이 기존 moonPhase 와 크게 어긋나지 않는다', () => {
  ['1969-07-21', '1974-03-21', '2026-12-17', '2030-07-15'].forEach((d) => {
    const a = R.moonPhase(d);              // 날짜 기반 근사 (기존)
    const b = scene(d, 21, SEOUL);         // 실제 위치 기반
    assert.ok(Math.abs(a.illum - b.illum) < 0.12, d + ' ' + a.illum.toFixed(2) + ' vs ' + b.illum.toFixed(2));
  });
});

test('위상: 1969-07-21 휴스턴 밤은 차오르는 반달 언저리(46%)', () => {
  const m = scene('1969-07-21', 21 + 50 / 60, HOUSTON);
  assert.strictEqual(m.waxing, true);
  assert.ok(Math.abs(m.illum - 0.46) < 0.05, 'illum=' + m.illum.toFixed(3));
});

/* ─────────────────────────────────────── 기울기 (시선 접평면 기준, 남/북반구 공통) */

/* 밝은 면이 향하는 화면 방향 — rot 은 캔버스 회전각이라 화면 y 는 아래가 +다 */
const limbDir = (rot) => ({ x: Math.cos(rot), y: Math.sin(rot) });   // y>0 = 아래, x>0 = 오른쪽

test('기울기: 휴스턴 1969-07-20 21:50 은 +29.1°, 07-21 21:50 은 +23.2° (태양은 오른쪽·아래)', () => {
  const a = scene('1969-07-20', 21 + 50 / 60, HOUSTON);
  const b = scene('1969-07-21', 21 + 50 / 60, HOUSTON);
  assert.ok(Math.abs(deg(a.rot) - 29.1) < 1.5, '07-20 rot=' + deg(a.rot).toFixed(1));
  assert.ok(Math.abs(deg(b.rot) - 23.2) < 1.5, '07-21 rot=' + deg(b.rot).toFixed(1));
  // 태양은 달보다 서쪽(방위각 큼) → 오른쪽, 지평선 아래 → 아래
  assert.ok(a.sunAz > a.az && a.sunAlt < a.alt, '기저 조건');
  const d = limbDir(a.rot);
  assert.ok(d.x > 0.8 && d.y > 0.3, '밝은 면 방향 ' + d.x.toFixed(2) + '/' + d.y.toFixed(2));
});

test('기울기: 시드니 2026-12-17 21:00 은 +167° — 북반구와 반대쪽으로 기운다', () => {
  const s = scene('2026-12-17', 21, { lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney' });
  assert.ok(Math.abs(deg(s.rot) - 167) < 2, 'rot=' + deg(s.rot).toFixed(1));
  // 남반구 저녁 달은 밝은 면이 왼쪽·아래를 향한다
  const d = limbDir(s.rot);
  assert.ok(d.x < -0.9 && d.y > 0.1, '밝은 면 방향 ' + d.x.toFixed(2) + '/' + d.y.toFixed(2));
});

test('기울기: 시드니 초저녁 초승달(2026-12-12 19:30, 10%)은 왼쪽·아래 +124°', () => {
  const s = scene('2026-12-12', 19.5, { lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney' });
  assert.ok(s.alt > 5, '달이 떠 있어야 한다 alt=' + s.alt.toFixed(1));
  assert.ok(Math.abs(s.illum - 0.10) < 0.04, 'illum=' + s.illum.toFixed(2));
  assert.ok(Math.abs(deg(s.rot) - 124) < 3, 'rot=' + deg(s.rot).toFixed(1));
  const d = limbDir(s.rot);
  assert.ok(d.x < 0 && d.y > 0.6, '밝은 면 방향 ' + d.x.toFixed(2) + '/' + d.y.toFixed(2));
});

test('기울기: 태양이 달 바로 아래면 남/북반구 구분 없이 +90° (밝은 면이 아래)', () => {
  const south = X.brightLimbAngle(30, 180, -10, 180);   // 시선 방위와 태양 방위가 같다
  const north = X.brightLimbAngle(30, 0, -10, 0);
  assert.ok(Math.abs(deg(south) - 90) < 0.01, 'south=' + deg(south).toFixed(2));
  assert.ok(Math.abs(deg(north) - 90) < 0.01, 'north=' + deg(north).toFixed(2));
  // 태양이 바로 위면 밝은 면은 위쪽(−90°)을 향한다
  assert.ok(Math.abs(deg(X.brightLimbAngle(30, 180, 70, 180)) + 90) < 0.01);
});

test('기울기: 초저녁 달은 서울에서 오른쪽, 시드니에서 왼쪽으로 기운다', () => {
  const a = scene('2026-12-17', 18, SEOUL);                                  // 북반구
  const b = scene('2026-12-17', 21, { lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney' });
  assert.ok(a.alt > 0 && b.alt > 0, '두 곳 모두 달이 떠 있어야 한다');
  // 밝은 면이 향하는 화면 방향의 x 성분 (오른쪽 +)
  const ax = Math.cos(a.rot), bx = Math.cos(b.rot);
  assert.ok(ax > 0.2, '서울 밝은 면 x=' + ax.toFixed(2));
  assert.ok(bx < -0.1, '시드니 밝은 면 x=' + bx.toFixed(2));
  assert.ok(Math.abs(deg(a.rot - b.rot)) > 30, '기울기 차이 ' + deg(a.rot - b.rot).toFixed(0) + '°');
});

test('기울기: 저녁 달은 태양 쪽(지평선 아래)으로 밝은 면이 기운다', () => {
  const m = scene('1969-07-21', 21 + 50 / 60, HOUSTON);
  // 밝은 면의 y 성분이 아래(+): 태양이 달보다 낮으므로
  assert.ok(Math.sin(m.rot) > 0.25, 'sin(rot)=' + Math.sin(m.rot).toFixed(2));
  // 오른쪽 성분도 커야 한다 — 태양이 서쪽에 있으므로
  assert.ok(Math.cos(m.rot) > 0.85, 'cos(rot)=' + Math.cos(m.rot).toFixed(2));
});

test('기울기: 자오선을 지나면 기울기가 실제로 돌아간다 (18시 → 22시 서울)', () => {
  const a = scene('2026-12-17', 18, SEOUL);
  const b = scene('2026-12-17', 22, SEOUL);
  assert.ok(Math.abs(deg(a.rot - b.rot)) > 25, '기울기 변화 ' + deg(a.rot - b.rot).toFixed(0) + '°');
});

/* ─────────────────────────────────────────────── 거리·시직경 */

test('시직경: 근지점/원지점 거리에 따라 겉보기 크기가 ±7% 안에서 달라진다', () => {
  let min = null, max = null;
  for (let d = 0; d < 60; d++) {
    const dt = new Date(Date.UTC(2026, 0, 1 + d, 0, 0));
    const iso = dt.toISOString().slice(0, 10);
    const m = scene(iso, 0, SEOUL);
    if (!min || m.dist < min.dist) min = { dist: m.dist, s: m.sizeScale };
    if (!max || m.dist > max.dist) max = { dist: m.dist, s: m.sizeScale };
  }
  assert.ok(min.dist < 365000, '근지점 거리=' + Math.round(min.dist));
  assert.ok(max.dist > 402000, '원지점 거리=' + Math.round(max.dist));
  assert.ok(min.s / max.s > 1.09 && min.s / max.s < 1.17, '크기비=' + (min.s / max.s).toFixed(3));
  assert.ok(min.s > 0.9 && max.s < 1.1, '클램프 범위 안');
});

/* ─────────────────────────────────────────────── 자리 매핑 */

test('자리: 고도가 높을수록 위, 동쪽(음수 시간각)일수록 왼쪽', () => {
  const low = X.moonPlace({ alt: 2, ha: 10, southern: false }, 0, 0, 1000, 1000);
  const high = X.moonPlace({ alt: 80, ha: 10, southern: false }, 0, 0, 1000, 1000);
  assert.ok(high.py < low.py - 0.3, 'py ' + high.py.toFixed(2) + ' < ' + low.py.toFixed(2));
  const east = X.moonPlace({ alt: 30, ha: -60, southern: false }, 0, 0, 1000, 1000);
  const west = X.moonPlace({ alt: 30, ha: 60, southern: false }, 0, 0, 1000, 1000);
  assert.ok(east.px < 0.5 && west.px > 0.5);
  // 안전 여백 — 우측 상단 UI 버튼과 겹치지 않게
  assert.ok(high.px <= 0.87 && high.px >= 0.13 && high.py >= 0.10);
});

test('자리: 남반구는 좌우가 뒤집힌다', () => {
  const n = X.moonPlace({ alt: 30, ha: 60, southern: false }, 0, 0, 1000, 1000);
  const s = X.moonPlace({ alt: 30, ha: 60, southern: true }, 0, 0, 1000, 1000);
  assert.ok(n.px > 0.5 && s.px < 0.5);
});

/* ─────────────────────────────────────── 실제 그리기 (픽셀) */

function lum(cv, x, y, size) {
  const d = cv.getContext('2d').getImageData(x, y, size, size).data;
  let s = 0, n = 0;
  for (let i = 0; i < d.length; i += 4) { s += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; n++; }
  return s / n;
}

function paint(sky, w, h, opts) {
  const cv = createCanvas(w, h);
  R.paintSky(cv.getContext('2d'), 0, 0, w, h, sky, Object.assign({ draft: false }, opts));
  return cv;
}

const BASE_NIGHT = {
  slot: 'night', cloud: 20, precip: 0, family: 'clear', wind: 5, seed: 424242,
  palette: ['#0c1020', '#182038', '#26304a', '#3b445c']
};

test('그리기: 달이 지평선 아래인 시각에는 달을 그리지 않는다', { skip: !createCanvas }, () => {
  const up = Object.assign({}, BASE_NIGHT, HOUSTON, { date: '1969-07-21', hour: 21.83 });
  const down = Object.assign({}, BASE_NIGHT, HOUSTON, { date: '1969-07-22', hour: 3 });
  assert.ok(scene(up.date, up.hour, HOUSTON).alt > 0);
  assert.ok(scene(down.date, down.hour, HOUSTON).alt < 0);

  // 실사 텍스처·구름을 빼고 flat 으로 그려 하늘 자체의 밝기 차이를 없앤다
  const W = 540, Hh = 693;
  const o = { photo: false, flat: true };
  const a = paint(up, W, Hh, o);
  const b = paint(down, W, Hh, o);
  const m = scene(up.date, up.hour, HOUSTON);
  const p = X.moonPlace(m, 0, 0, W, Hh);
  const mr = W * 0.0205 * m.sizeScale;
  const box = Math.round(mr * 1.6);
  const lx = Math.round(p.x - box / 2), ly = Math.round(p.y - box / 2);
  const la = lum(a, lx, ly, box);
  const lb = lum(b, lx, ly, box);
  assert.ok(la > lb * 2.2, '달이 뜬 자리는 밝아야 한다 (' + la.toFixed(1) + ' vs ' + lb.toFixed(1) + ')');
  // 지평선 아래 — 그 자리는 주변 별밭과 다르지 않아야 한다 (달 원반 없음)
  const ring = lum(b, Math.round(p.x + mr * 3), Math.round(p.y), box);
  assert.ok(lb < Math.max(3, ring * 2.2), '달이 없는데 밝은 원반이 그려졌다 (' + lb.toFixed(1) + ' vs ' + ring.toFixed(1) + ')');
});

test('그리기: 구름이 많으면 달 원반이 흐려지고 달무리만 남는다', () => {
  // 원반 중심과 그 바깥(달무리)의 밝기 차이로 본다 — 구름이 많으면 차이가 줄어든다
  const disc = (veil) => {
    const size = 260, mr = 22, cx = 130, cy = 130;
    const cv = createCanvas(size, size);
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, size, size);
    R.drawMoon(ctx, cx, cy, mr, { phase: 0.25, illum: 0.5 }, { lit: '#eef4ff', shadow: '#101828', maria: '#93a2c0' }, 7, { veil: veil });
    const center = lum(cv, cx - 5, cy - 5, 10);
    const ring = lum(cv, cx + Math.round(mr * 1.7), cy - 5, 10);
    return { center: center, ring: ring, contrast: center / Math.max(0.5, ring) };
  };
  const clear = disc(0), cloudy = disc(0.9);
  assert.ok(clear.contrast > 2.5, '맑은 날 원반 대비 ' + clear.contrast.toFixed(2));
  assert.ok(cloudy.contrast < clear.contrast * 0.6, '흐린 날 원반 대비 ' + cloudy.contrast.toFixed(2) + ' (맑음 ' + clear.contrast.toFixed(2) + ')');
  assert.ok(cloudy.ring > 0.5, '달무리는 남아 있어야 한다');
});

test('그리기: 좌표가 없는 옛 페이로드도 터지지 않는다', { skip: !createCanvas }, () => {
  const sky = Object.assign({}, BASE_NIGHT, { date: '1974-03-21', hour: 22 });
  const cv = paint(sky, 320, 410);
  assert.ok(cv.width === 320);
  assert.strictEqual(X.moonScene(sky), null);
});

/* ─────────────────────────────────────────────── Warm 톤 경계선 */

test('Warm 톤: 밤하늘 가로 절단선이 없다 (y=0.6 지점 단차 < 1.0)', { skip: !createCanvas }, () => {
  const W = 360, Hh = 480;
  const mk = () => {
    const cv = createCanvas(W, Hh);
    const ctx = cv.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, Hh);
    g.addColorStop(0, '#0b0f1e');
    g.addColorStop(1, '#1b2436');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, Hh);
    return cv;
  };
  const plain = mk();
  const warm = mk();
  R.applyTone(warm.getContext('2d'), 0, 0, W, Hh, 'warm');

  const rows = (cv) => {
    const d = cv.getContext('2d').getImageData(0, 0, W, Hh).data;
    const out = [];
    for (let y = 0; y < Hh; y++) {
      let s = 0;
      for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; s += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; }
      out.push(s / W);
    }
    return out;
  };
  const rw = rows(warm), rp = rows(plain);
  let maxStep = 0, at = 0;
  for (let y = 1; y < Hh; y++) {
    const d = Math.abs(rw[y] - rw[y - 1]);
    if (d > maxStep) { maxStep = d; at = y; }
  }
  assert.ok(maxStep < 1.0, '가로 단차 ' + maxStep.toFixed(2) + ' @y=' + at);
  // 경계선 위쪽(0.45H)도 따뜻하게 물들어야 한다 — 아래 40%만 칠하던 예전 동작 금지
  const y45 = Math.round(Hh * 0.45);
  assert.ok(rw[y45] - rp[y45] > 3, '0.45H 에서 톤 차이 ' + (rw[y45] - rp[y45]).toFixed(1));
  // 지평선 글로우는 아래로 갈수록 강해진다 (윗쪽은 옅게)
  const y10 = Math.round(Hh * 0.1), y90 = Math.round(Hh * 0.9);
  assert.ok((rw[y90] - rp[y90]) > (rw[y10] - rp[y10]) * 1.5, '아래쪽이 더 따뜻해야 한다');
});
