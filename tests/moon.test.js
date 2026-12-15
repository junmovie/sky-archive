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
  assert.ok(src.indexOf('(1 - cloud / 100) * (1 - moonIllum * 0.55)') >= 0, 'starVisibility 공식이 없다');
  ['#cfe4ff', '#ffffff', '#ffe4c4'].forEach((c) => {
    assert.ok(src.indexOf(c) >= 0, '별 색온도 ' + c + ' 가 없다');
  });
});
