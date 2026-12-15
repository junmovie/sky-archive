'use strict';
/* SkyArchive — 팔레트 엔진 단위 테스트
 * 실행: node --test tests/
 */
const test = require('node:test');
const assert = require('node:assert');
const engine = require('../lib/engine.js');

// 1974-03-21 서울, ERA5 실제 관측값과 같은 모양의 행
const ROW = {
  weather_code: 3,
  temperature_2m_max: 12.4,
  temperature_2m_min: 3.1,
  precipitation_sum: 0,
  cloud_cover_mean: 58,
  wind_speed_10m_max: 13.7,
  sunrise: '1974-03-21T06:47',
  sunset: '1974-03-21T18:52'
};

function stub(payload) {
  return async function () {
    return { row: payload || ROW, source: 'archive', errors: [] };
  };
}

const SEOUL = { date: '1974-03-21', lat: 37.5665, lon: 126.978, tz: 'Asia/Seoul', slot: 'sunset' };

test('색 유틸: hslToHex / lerpHex / accentFrom 가 hex 를 돌려준다', () => {
  assert.strictEqual(engine.hslToHex(0, 100, 50), '#ff0000');
  assert.strictEqual(engine.hslToHex(120, 100, 25), '#008000');
  assert.strictEqual(engine.hexToRgb('#fff').join(','), '255,255,255');
  assert.strictEqual(engine.lerpHex('#000000', '#ffffff', 0.5), '#808080');
  const acc = engine.accentFrom(['#1f2336', '#48425d', '#8f6180', '#c8b794']);
  assert.match(acc, /^#[0-9a-f]{6}$/);
});

test('Rng 는 같은 시드에서 같은 수열을 낸다 (결정론)', () => {
  const a = new engine.Rng(123456789);
  const b = new engine.Rng(123456789);
  for (let i = 0; i < 8; i++) assert.strictEqual(a.next(), b.next());
  const r = new engine.Rng(42);
  const v = r.next();
  assert.ok(v >= 0 && v < 1);
});

test('같은 입력이면 팔레트가 언제나 같다', () => {
  const p1 = engine.buildPalette(999, 'sunset', 58, 0, 12.4, 'cloud');
  const p2 = engine.buildPalette(999, 'sunset', 58, 0, 12.4, 'cloud');
  assert.deepStrictEqual(p1, p2);
  assert.strictEqual(p1.length, 4);
  p1.forEach((c) => assert.match(c, /^#[0-9a-f]{6}$/));
  // 흐릴수록 채도가 낮아진다
  const clearSky = engine.buildPalette(999, 'day', 0, 0, 20, 'clear');
  const overcast = engine.buildPalette(999, 'day', 100, 0, 20, 'cloud');
  assert.notDeepStrictEqual(clearSky, overcast);
});

test('anchorTimes 는 24시간을 밤→새벽→낮→노을→밤으로 나눈다', () => {
  const pts = engine.anchorTimes(6 * 60 + 47, 18 * 60 + 52);
  assert.ok(pts.length >= 5);
  assert.strictEqual(pts[0][0], 0);
  assert.strictEqual(pts[pts.length - 1][0], 24);
  const names = pts.map((p) => p[1]);
  assert.ok(names.includes('dawn'));
  assert.ok(names.includes('day'));
  assert.ok(names.includes('sunset'));
  assert.ok(names.includes('night'));
  // 시각이 단조 증가해야 보간이 깨지지 않는다
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i][0] >= pts[i - 1][0]);
});

test('buildSky: 1974-03-21 서울 노을 — 응답 모양이 약속과 같다', async () => {
  const sky = await engine.buildSky(Object.assign({ name: 'Seoul', country: 'South Korea', ttl: null }, SEOUL), stub());

  assert.strictEqual(sky.ok, true);
  assert.strictEqual(sky.date, '1974-03-21');
  assert.strictEqual(sky.city, 'Seoul');
  assert.strictEqual(sky.country, 'South Korea');
  assert.strictEqual(sky.family, 'cloud');
  assert.strictEqual(sky.weather_code, 3);
  assert.strictEqual(sky.cloud, 58);
  assert.strictEqual(sky.temp_max, 12.4);
  assert.strictEqual(sky.temp_min, 3.1);
  assert.strictEqual(sky.sunrise, '06:47');
  assert.strictEqual(sky.sunset, '18:52');
  assert.strictEqual(sky.sunrise_min, 407);
  assert.strictEqual(sky.sunset_min, 1132);

  assert.strictEqual(sky.palette.length, 4);
  sky.palette.forEach((c) => assert.match(c, /^#[0-9a-f]{6}$/));
  assert.strictEqual(sky.timeline.length, 13);
  assert.strictEqual(sky.timeline[0].h, 0);
  assert.strictEqual(sky.timeline[12].h, 24);
  sky.timeline.forEach((k) => assert.strictEqual(k.pal.length, 4));

  assert.match(sky.accent, /^#[0-9a-f]{6}$/);
  assert.match(sky.plate_no, /^19740321·[0-9A-F]{4}$/);
  assert.strictEqual(sky.coord_label, '37.57°N 126.98°E');

  // 노을 시각대(18:0x)로 잡혀야 한다
  assert.ok(sky.hour >= 17 && sky.hour <= 19, 'hour=' + sky.hour);
  assert.strictEqual(sky.slot, 'sunset');
  assert.match(sky.hour_label, /^\d{2}:\d{2}$/);

  assert.ok(Number.isInteger(sky.quote_index) && sky.quote_index >= 0 && sky.quote_index < 5);
  assert.ok(['clear', 'rain', 'wind', 'night'].includes(sky.sound));
  assert.strictEqual(sky.source, 'archive');
  assert.ok(sky.seed > 0);
});

test('buildSky: 시드가 같으면 두 번 불러도 같은 팔레트 (캐시 무관)', async () => {
  const a = await engine.buildSky(Object.assign({ ttl: 0 }, SEOUL), stub());
  const b = await engine.buildSky(Object.assign({ ttl: 0 }, SEOUL), stub());
  assert.deepStrictEqual(a.palette, b.palette);
  assert.deepStrictEqual(a.timeline, b.timeline);
  assert.strictEqual(a.seed, b.seed);
  assert.strictEqual(a.plate_no, b.plate_no);
});

test('buildSky: 두 번째 호출은 캐시에서 온다', async () => {
  engine.cacheClear();
  const opts = { date: '2001-09-11', lat: 40.7128, lon: -74.006, tz: 'America/New_York', slot: 'day' };
  const first = await engine.buildSky(opts, stub());
  const second = await engine.buildSky(opts, stub());
  assert.strictEqual(first.cached, false);
  assert.strictEqual(second.cached, true);
  assert.deepStrictEqual(first.palette, second.palette);
});

test('buildSky: 시각을 지정하면 그 시각의 팔레트가 나온다', async () => {
  const night = await engine.buildSky(Object.assign({ hour: 23, ttl: 0 }, SEOUL), stub());
  const noon = await engine.buildSky(Object.assign({ hour: 12, ttl: 0 }, SEOUL), stub());
  assert.strictEqual(night.hour, 23);
  assert.strictEqual(night.slot, 'night');
  assert.strictEqual(noon.slot, 'day');
  assert.notDeepStrictEqual(night.palette, noon.palette);
});

test('buildSky: 비 오는 날은 빗소리, 눈 오는 날은 바람소리', async () => {
  engine.cacheClear();
  const rain = await engine.buildSky(Object.assign({ hour: 13, ttl: 0 }, SEOUL), stub(Object.assign({}, ROW, {
    weather_code: 63, precipitation_sum: 5.2, cloud_cover_mean: 95
  })));
  assert.strictEqual(rain.family, 'rain');
  assert.strictEqual(rain.sound, 'rain');

  engine.cacheClear();
  const snow = await engine.buildSky(Object.assign({ hour: 13, ttl: 0 }, SEOUL), stub(Object.assign({}, ROW, {
    weather_code: 73, precipitation_sum: 2.1, temperature_2m_max: -2, cloud_cover_mean: 90
  })));
  assert.strictEqual(snow.family, 'snow');
  assert.strictEqual(snow.sound, 'wind');
});

test('buildSky: 운량이 없으면 날씨 계열로 추정한다', async () => {
  const sky = await engine.buildSky(Object.assign({ ttl: 0 }, SEOUL), stub(Object.assign({}, ROW, {
    weather_code: 0, cloud_cover_mean: null
  })));
  assert.strictEqual(sky.family, 'clear');
  assert.strictEqual(sky.cloud, 6);
});

test('날짜 유틸', () => {
  assert.strictEqual(engine.isRealDate('1974-03-21'), true);
  assert.strictEqual(engine.isRealDate('2021-02-30'), false);
  assert.strictEqual(engine.isRealDate('1974-3-21'), false);
  assert.strictEqual(engine.addDays('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(engine.addDays('2026-03-01', -1), '2026-02-28');
  assert.match(engine.kstToday(Date.UTC(2026, 11, 14, 16, 0, 0)), /^2026-12-15$/);
});

test('slotAtHour / pickSound 경계', () => {
  assert.strictEqual(engine.slotAtHour(2, 407, 1132), 'night');
  assert.strictEqual(engine.slotAtHour(7, 407, 1132), 'dawn');
  assert.strictEqual(engine.slotAtHour(12, 407, 1132), 'day');
  assert.strictEqual(engine.slotAtHour(18, 407, 1132), 'sunset');
  assert.strictEqual(engine.pickSound(12, 407, 1132, 'clear', 0, 5), 'clear');
  assert.strictEqual(engine.pickSound(12, 407, 1132, 'rain', 3, 5), 'rain');
  assert.strictEqual(engine.pickSound(23, 407, 1132, 'clear', 0, 5), 'night');
  assert.strictEqual(engine.pickSound(12, 407, 1132, 'clear', 0, 30), 'wind');
});
