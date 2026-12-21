'use strict';
/* SkyArchive — 층별 구름(cl_low/cl_mid/cl_high) 배경 하늘 색감 테스트
 *  - 하층운 우세: 차광 → 채도·명도 감소, 잿빛/회보라
 *  - 상층운 우세 + 하층운 적음: 낮은 푸른 하늘 유지, 새벽·노을은 붉은빛·주황빛 채도 상승
 *  - 깊은 한밤(오로라·은하수)과 구데이터 fallback(층별 값 없음)은 변화 없음
 */
const test = require('node:test');
const assert = require('node:assert');
const R = require('../public/assets/render.js');

function hsl(hex) {
  const h = String(hex).replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const l = (mx + mn) / 2;
  let hh = 0, s = 0;
  if (d > 1e-6) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    if (mx === r) hh = ((g - b) / d + (g < b ? 6 : 0)) * 60;
    else if (mx === g) hh = ((b - r) / d + 2) * 60;
    else hh = ((r - g) / d + 4) * 60;
  }
  return { h: hh, s: s * 100, l: l * 100 };
}
function avgSat(stops) { return stops.reduce((a, c) => a + hsl(c).s, 0) / stops.length; }
function avgLum(stops) { return stops.reduce((a, c) => a + hsl(c).l, 0) / stops.length; }

function skyBase(o) {
  return Object.assign({
    date: '2026-06-15', slot: 'day', hour: 13, cloud: 60, precip: 0, family: 'cloud',
    hour_temp: 22, dew: 13, rh: 56, pres: 1009, elevation: 0, lat: 37.5665, lon: 126.978,
    seed: 4242, sunrise: '05:10', sunset: '19:55'
  }, o);
}
function optics(sky) { return R._internal.physicalOptics(sky, sky.slot, R._internal.sunScene(sky), 0); }

test('하층운 우세(낮): 같은 운량에서 채도·명도가 내려가고 회보라(잿빛) 톤으로 간다', () => {
  const low = optics(skyBase({ slot: 'day', date: '2026-06-15', cl_low: 65, cl_mid: 10, cl_high: 5 }));
  const high = optics(skyBase({ slot: 'day', date: '2026-06-16', cl_low: 5, cl_mid: 5, cl_high: 70 }));
  assert.ok(low.lowShade > 0.8, 'lowShade ' + low.lowShade);
  assert.equal(high.lowShade, 0);
  assert.ok(avgSat(low.stops5) < avgSat(high.stops5) - 15, '채도 감소');
  assert.ok(avgLum(low.stops5) < avgLum(high.stops5) - 5, '명도 감소');
  const s = hsl(low.stops5[2]);
  assert.ok(s.h >= 235 && s.h <= 275, '회보라 색상대(230~275): ' + s.h.toFixed(1));
  assert.ok(s.s < 25, '낮은 채도: ' + s.s.toFixed(1));
});

test('상층운 우세(낮): 맑은 푸른빛이 그대로 유지된다', () => {
  const high = optics(skyBase({ slot: 'day', date: '2026-06-16', cl_low: 5, cl_mid: 5, cl_high: 70 }));
  const noCl = skyBase({ slot: 'day', date: '2026-06-16' });
  delete noCl.cl_low; delete noCl.cl_mid; delete noCl.cl_high;
  const base = optics(noCl);
  assert.equal(high.highWarm, 0);
  assert.deepStrictEqual(high.stops5, base.stops5);
  const z = hsl(high.stops5[0]);
  assert.ok(z.h >= 200 && z.h <= 230 && z.s > 40, '푸른 천정 유지: ' + JSON.stringify(z));
});

test('상층운 우세(노을·새벽): 붉은빛·주황빛 채도와 지평선 잔광이 올라간다', () => {
  for (const [slot, date] of [['sunset', '2026-06-18'], ['dawn', '2026-06-20']]) {
    const high = optics(skyBase({ slot, date, hour: slot === 'sunset' ? 19 : 5.3, cl_low: 5, cl_mid: 5, cl_high: 70 }));
    const low = optics(skyBase({ slot, date, hour: slot === 'sunset' ? 19 : 5.3, cl_low: 65, cl_mid: 10, cl_high: 5 }));
    assert.ok(high.highWarm > 0.8, slot + ' highWarm ' + high.highWarm);
    assert.equal(low.highWarm, 0);
    const hiHor = hsl(high.stops5[4]), loHor = hsl(low.stops5[4]);
    assert.ok(hiHor.s > loHor.s + 15, slot + ' 지평선 채도 상승: ' + hiHor.s.toFixed(1) + ' vs ' + loHor.s.toFixed(1));
    assert.ok(hiHor.h <= 65 || hiHor.h >= 330, slot + ' 난색 색상 유지: ' + hiHor.h.toFixed(1));
    assert.ok(high.horA > low.horA, slot + ' 지평선 잔광 강도');
  }
});

test('하층운 우세(노을·새벽): 차광으로 채도·잔광이 눌린다', () => {
  for (const [slot, date] of [['sunset', '2026-06-18'], ['dawn', '2026-06-20']]) {
    const hour = slot === 'sunset' ? 19 : 5.3;
    const low = optics(skyBase({ slot, date, hour, cl_low: 65, cl_mid: 10, cl_high: 5 }));
    const high = optics(skyBase({ slot, date, hour, cl_low: 5, cl_mid: 5, cl_high: 70 }));
    assert.ok(low.lowShade > 0.8);
    assert.ok(avgSat(low.stops5) < avgSat(high.stops5), slot + ' 채도 감소');
    assert.ok(low.horA < high.horA * 0.6, slot + ' 잔광 감소');
  }
});

test('깊은 한밤(오로라·은하수)과 층별 값 없는 구데이터는 색감을 바꾸지 않는다', () => {
  const night = skyBase({ slot: 'night', date: '2024-10-10', hour: 22, cloud: 15, cl_low: 65, cl_mid: 10, cl_high: 5 });
  const n = optics(night);
  assert.equal(n.lowShade, 0);
  assert.equal(n.highWarm, 0);
  const nightNoCl = skyBase({ slot: 'night', date: '2024-10-10', hour: 22, cloud: 15 });
  delete nightNoCl.cl_low; delete nightNoCl.cl_mid; delete nightNoCl.cl_high;
  assert.deepStrictEqual(n.stops5, optics(nightNoCl).stops5);

  const oldData = skyBase({ slot: 'day', date: '2026-06-15', cloud: 60 });
  delete oldData.cl_low; delete oldData.cl_mid; delete oldData.cl_high;
  const od = optics(oldData);
  assert.equal(od.lowShade, 0);
  assert.equal(od.highWarm, 0);
  // 층별 값이 0 만드는 것과 같다 (영향 없음)
  const zero = optics(skyBase({ slot: 'day', date: '2026-06-15', cloud: 60, cl_low: 0, cl_mid: 0, cl_high: 0 }));
  assert.deepStrictEqual(od.stops5, zero.stops5);
});

test('하층운과 상층운이 함께 많으면 차광(하층운)이 우선한다', () => {
  const both = optics(skyBase({ slot: 'sunset', date: '2026-06-18', hour: 19, cloud: 70, cl_low: 65, cl_mid: 10, cl_high: 70 }));
  assert.ok(both.lowShade > 0.8);
  assert.equal(both.highWarm, 0);
});
