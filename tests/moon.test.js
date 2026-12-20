'use strict';
/* SkyArchive — 실제 달 위상 계산과 렌더 점검
 *
 * - moonPhase(): 삭망월 29.53058867일, 기준 신월 2000-01-06T18:14:00Z
 * - drawMoon(): 위상대로 밝은 면만 채워, 어두운 면에 회색 원이 남지 않아야 한다
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// Node 에서는 @napi-rs/canvas 로 그린다 (브라우저에서는 document.createElement)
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

test('moonPhase: 0~1 범위의 phase·illum 을 돌려준다', () => {
  const days = ['1974-03-21', '2000-01-06', '2026-01-03', '2026-11-24', '2030-07-15'];
  days.forEach((d) => {
    const m = R.moonPhase(d);
    assert.ok(m.phase >= 0 && m.phase < 1, d + ' phase 범위');
    assert.ok(m.illum >= 0 && m.illum <= 1, d + ' illum 범위');
    assert.ok(Math.abs(m.illum - (1 - Math.cos(Math.PI * 2 * m.phase)) / 2) < 1e-9, d + ' illum 공식');
    assert.strictEqual(typeof m.age, 'number');
    assert.strictEqual(m.waxing, m.phase < 0.5);
  });
});

test('moonPhase: 기준 신월(2000-01-06)은 삭이다', () => {
  const m = R.moonPhase('2000-01-06');
  assert.ok(m.illum < 0.01, '기준 신월 illum=' + m.illum);
});

test('moonPhase: 보름달 날짜는 illum > 0.95', () => {
  // 2026-11-24 는 실제 보름(망) 부근
  const m = R.moonPhase('2026-11-24');
  assert.ok(m.illum > 0.95, '2026-11-24 illum=' + m.illum);
  assert.ok(Math.abs(m.phase - 0.5) < 0.04, '2026-11-24 phase=' + m.phase);
});

test('moonPhase: 1974-03-21 은 합삭 직전의 그믐달이다', () => {
  const m = R.moonPhase('1974-03-21');
  assert.ok(m.phase > 0.9, 'phase=' + m.phase);
  assert.ok(m.illum < 0.08, 'illum=' + m.illum);
  assert.strictEqual(m.waxing, false, '그믐은 기우는 달이다');
});

test('moonPhase: 상현·하현은 절반쯤 찬다', () => {
  // phase 0.25 → illum 0.5, phase 0.75 → illum 0.5
  const quarter = (phase) => {
    let best = null;
    for (let i = 0; i < 4000; i++) {
      const t = Date.UTC(2026, 0, 1) + i * (1200 * 86400000) / 4000;
      const d = new Date(t).toISOString().slice(0, 10);
      const m = R.moonPhase(d);
      if (best === null || Math.abs(m.phase - phase) < Math.abs(best.phase - phase)) best = m;
    }
    return best;
  };
  const up = quarter(0.25);
  const down = quarter(0.75);
  assert.ok(Math.abs(up.illum - 0.5) < 0.02, '상현 illum=' + up.illum);
  assert.ok(Math.abs(down.illum - 0.5) < 0.03, '하현 illum=' + down.illum);
});

test('moonPhase: 날짜가 없거나 이상해도 던지지 않는다', () => {
  ['', null, undefined, 'not-a-date'].forEach((v) => {
    const m = R.moonPhase(v);
    assert.ok(m.phase >= 0 && m.phase < 1);
  });
});

test('달 그리기: 어두운 면에 회색 원이 남지 않는다', { skip: !createCanvas }, () => {
  const size = 320, cx = 160, cy = 160, mr = 120;
  const cases = [
    { name: '초승', phase: 0.12 },
    { name: '상현', phase: 0.25 },
    { name: '보름', phase: 0.5 },
    { name: '하현', phase: 0.75 },
    { name: '그믐', phase: 0.94 }
  ];
  cases.forEach((c) => {
    const cv = createCanvas(size, size);
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    R.drawMoon(ctx, cx, cy, mr, R.moonPhase('2026-01-01'), {
      lit: '#e6edff', shadow: '#0b1120', maria: '#a8b4cc'
    }, 7);
    // 위상 지정을 위해 phase 를 직접 넣는다 (렌더러는 phase·illum 만 본다)
    ctx.clearRect(0, 0, size, size);
    const illum = (1 - Math.cos(Math.PI * 2 * c.phase)) / 2;
    R.drawMoon(ctx, cx, cy, mr, { phase: c.phase, illum: illum }, {
      lit: '#e6edff', shadow: '#0b1120', maria: '#a8b4cc'
    }, 7);

    const left = ctx.getImageData(Math.round(cx - mr * 0.95), cy, 1, 1).data[3];
    const right = ctx.getImageData(Math.round(cx + mr * 0.95), cy, 1, 1).data[3];
    const litSide = c.phase < 0.5 ? right : left;   // 차오르면 오른쪽, 기우면 왼쪽이 밝다
    const darkSide = c.phase < 0.5 ? left : right;
    if (c.name === '초승' || c.name === '그믐') {
      assert.ok(litSide > 120, c.name + ': 밝은 쪽이 비어 있다 (' + litSide + ')');
      assert.ok(darkSide < 70, c.name + ': 어두운 쪽에 달 원판이 남았다 (' + darkSide + ')');
    }
    if (c.name === '상현' || c.name === '하현') {
      assert.ok(litSide > 150, c.name + ': 밝은 반쪽이 비어 있다 (' + litSide + ')');
      assert.ok(darkSide < 70, c.name + ': 어두운 반쪽이 칠해졌다 (' + darkSide + ')');
    }
    if (c.name === '보름') {
      assert.ok(left > 150 && right > 150, '보름: 양쪽 모두 밝아야 한다');
    }
    // 달 원판 밖은 완전히 투명해야 한다
    const outside = ctx.getImageData(cx, Math.round(cy + mr * 1.32), 1, 1).data[3];
    assert.ok(outside < 100, c.name + ': 달 바깥에 무언가 그려졌다 (' + outside + ')');
  });
});

test('달 그리기: rot 을 주면 차오름·기움 모두 밝은 면이 그 방향을 향한다', { skip: !createCanvas }, () => {
  // 캔버스 좌표계에서 rot 방향 = (cos rot, sin rot), y 는 아래가 +
  const centroid = (phase, rot) => {
    const size = 240, cx = 120, cy = 120, mr = 46;
    const cv = createCanvas(size, size);
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    R.drawMoon(ctx, cx, cy, mr, { phase: phase, illum: (1 - Math.cos(Math.PI * 2 * phase)) / 2 },
      { lit: '#ffffff', shadow: '#000000', maria: '#000000' }, 7, rot == null ? {} : { rot: rot });
    const d = ctx.getImageData(0, 0, size, size).data;
    let sx = 0, sy = 0, sw = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = x - cx, dy = y - cy;
        if (dx * dx + dy * dy > mr * mr) continue;
        const a = d[(y * size + x) * 4 + 3];
        sx += dx * a; sy += dy * a; sw += a;
      }
    }
    return { r: Math.hypot(sx / sw, sy / sw), ang: Math.atan2(sy / sw, sx / sw) * 180 / Math.PI };
  };
  const angDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const rot = -50;   // 오른쪽 위
  [0.16, 0.84].forEach((phase) => {
    const c = centroid(phase, rot * Math.PI / 180);
    assert.ok(c.r > 4, 'phase ' + phase + ': 밝은 면이 치우쳐 있지 않다 (r=' + c.r.toFixed(1) + ')');
    assert.ok(angDiff(c.ang, rot) < 12, 'phase ' + phase + ': 밝은 면 방향 ' + c.ang.toFixed(1) + '° vs ' + rot + '°');
  });
  // rot 이 없으면 예전 방식 그대로 — 차오르면 오른쪽, 기우면 왼쪽
  assert.ok(angDiff(centroid(0.16, null).ang, 0) < 12, 'rot 없음·차오름은 오른쪽');
  assert.ok(angDiff(centroid(0.84, null).ang, 180) < 12, 'rot 없음·기움은 왼쪽');
});

test('렌더러가 달 기울기를 실제 태양 방향으로 넘기고, 기움에서 두 번 뒤집지 않는다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/assets/render.js'), 'utf8');
  assert.ok(src.indexOf('moonRot = scene.rot;') >= 0, 'moonRot 이 scene.rot 을 그대로 받지 않는다');
  assert.strictEqual(src.indexOf('- (scene.waxing ? 0 : Math.PI)'), -1, '기움에서 180° 를 또 더한다');
  assert.ok(src.indexOf('if (waning && !isFinite(opt.rot)) ctx.scale(-1, 1);') >= 0, 'rot 이 있을 때도 좌우를 뒤집는다');
  assert.ok(/function brightLimbAngle\(altM, azM, altS, azS\)/.test(src), 'brightLimbAngle 이 southern 분기를 아직 받는다');
});

test('그리기: 밤하늘의 기우는 달도 밝은 면이 rot 쪽에 있다 (하현·그믐 배선)', { skip: !createCanvas }, () => {
  // 2026-12-04 05:00 서울 — 24% 기우는 달이 23° 높이에 뜬 시각
  const sky = Object.assign({
    slot: 'night', cloud: 8, precip: 0, family: 'clear', wind: 4, seed: 424242,
    palette: ['#0c1020', '#182038', '#26304a', '#3b445c']
  }, { date: '2026-12-04', hour: 5, lat: 37.5665, lon: 126.978, tz: 'Asia/Seoul' });
  const m = R._internal.moonScene(sky);
  assert.strictEqual(m.waxing, false, '기우는 달이어야 한다');
  assert.ok(m.alt > 5, '달이 떠 있어야 한다 alt=' + m.alt.toFixed(1));

  const W = 1080, H = 1386;
  const cv = createCanvas(W, H);
  const ctx = cv.getContext('2d');
  R.paintSky(ctx, 0, 0, W, H, sky, { photo: false, flat: true });
  const pl = R._internal.moonPlace(m, 0, 0, W, H);
  const mr = W * 0.0205 * Math.min(1.1, Math.max(0.9, m.sizeScale));
  const img = ctx.getImageData(0, 0, W, H).data;
  const lumAt = (px, py) => {
    const x0 = Math.round(px - 2), y0 = Math.round(py - 2);
    let s = 0, n = 0;
    for (let y = y0; y < y0 + 5; y++) for (let x = x0; x < x0 + 5; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = (y * W + x) * 4;
      s += img[i] * 0.3 + img[i + 1] * 0.59 + img[i + 2] * 0.11; n++;
    }
    return s / n;
  };
  const dx = Math.cos(m.rot), dy = Math.sin(m.rot), r = mr * 0.55;
  const lit = lumAt(pl.x + dx * r, pl.y + dy * r);
  const dark = lumAt(pl.x - dx * r, pl.y - dy * r);
  assert.ok(lit > dark * 1.5, '밝은 면 ' + lit.toFixed(1) + ' vs 반대쪽 ' + dark.toFixed(1));
});

test('렌더러가 실제 위상을 쓰고, 예전 겹친 공 버그가 없다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/assets/render.js'), 'utf8');
  assert.ok(src.indexOf('SYNODIC_MONTH = 29.53058867') >= 0, '삭망월 상수가 없다');
  assert.ok(src.indexOf('Date.UTC(2000, 0, 6, 18, 14, 0)') >= 0, '기준 신월이 없다');
  assert.ok(src.indexOf('moonPhase(sky.date)') >= 0, '포스터 날짜로 위상을 계산하지 않는다');
  assert.ok(src.indexOf("'destination-in'") >= 0, '위상 마스크(destination-in)가 없다');
  // 예전 버그: 달 원 + 어긋난 원을 arc 로 겹쳐 그리던 코드
  assert.strictEqual(src.indexOf('sunX + mr * 0.64'), -1, '예전 달 그리기 버그가 남아 있다');
  // 달이 오른쪽 위 환경음 버튼과 겹치지 않게 왼쪽으로 제한
  assert.ok(/sunX = x \+ w \* \(0\.235/.test(src), '밤 달 위치 제한이 없다');
});

test('별·은하수가 달 밝기와 운량을 따진다', () => {
  const src = fs.readFileSync(path.join(__dirname, '../public/assets/render.js'), 'utf8');
  // v3: 실제 태양 박명 고도(darkGate) × 운량 × 달 밝기 × 광해 등급
  assert.ok(src.indexOf('(1 - cloud / 100) * (1 - moonIllum * (pol === 0 ? 0.42 : 0.58))') >= 0, 'starVisibility 공식이 없다');
  assert.ok(src.indexOf('var darkGate = clamp((-realSunAlt - 5.5) / 10.5, 0, 1);') >= 0, '박명 게이트가 없다');
  ['#d4e4fc', '#f7f8fa', '#f5e2cb'].forEach((c) => {
    assert.ok(src.indexOf(c) >= 0, '별 색온도 ' + c + ' 가 없다');
  });
});
