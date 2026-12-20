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

/* ------------------------------------------------------------ hourly */

/** 24시간짜리 시간별 관측을 가진 행 — 14시만 맑고 21시만 비 */
function hourlyRow() {
  const hours = [];
  for (let h = 0; h < 24; h++) {
    hours.push({ h: h, code: 3, cloud: 70, precip: 0, temp: 10, wind: 8,
      dew: 2.5, rh: 78, pres: 1012.1, cl_low: 72, cl_mid: 44, cl_high: 90 });
  }
  hours[14] = { h: 14, code: 0, cloud: 10, precip: 0, temp: 24, wind: 5.5,
    dew: 14.2, rh: 38, pres: 1018.4, cl_low: 4, cl_mid: 8, cl_high: 11 };
  hours[21] = { h: 21, code: 61, cloud: 95, precip: 6, temp: 9, wind: 22,
    dew: 8.4, rh: 92, pres: 1008.6, cl_low: 88, cl_mid: 70, cl_high: 45 };
  return Object.assign({}, ROW, { hourly: hours });
}

test('buildSky: 14시 맑음·21시 비 — 그 시각 실제 관측으로 날씨가 갈린다', async () => {
  engine.cacheClear();
  const clear = await engine.buildSky(Object.assign({ hour: 14, ttl: 0 }, SEOUL), stub(hourlyRow()));
  const rain = await engine.buildSky(Object.assign({ hour: 21, ttl: 0 }, SEOUL), stub(hourlyRow()));

  assert.strictEqual(clear.hour_family, 'clear');
  assert.strictEqual(clear.hour_cloud, 10);
  assert.strictEqual(clear.hour_precip, 0);
  assert.strictEqual(clear.hour_temp, 24);
  assert.strictEqual(clear.hour_weather_code, 0);
  assert.strictEqual(clear.sound, 'clear');

  assert.strictEqual(rain.hour_family, 'rain');
  assert.strictEqual(rain.hour_cloud, 95);
  assert.strictEqual(rain.hour_precip, 6);
  assert.strictEqual(rain.hour_temp, 9);
  assert.strictEqual(rain.hour_weather_code, 61);
  assert.strictEqual(rain.hour_wind, 22);
  assert.strictEqual(rain.sound, 'rain');

  // 하늘 자체도 달라진다
  assert.notDeepStrictEqual(clear.palette, rain.palette);
  assert.strictEqual(clear.weather_code, 3);   // 하루 대표값은 그대로
  assert.strictEqual(clear.cloud, 58);
});

test('buildSky: hourly 24개를 시간별 팔레트와 함께 내려준다', async () => {
  engine.cacheClear();
  const sky = await engine.buildSky(Object.assign({ hour: 14, ttl: 0 }, SEOUL), stub(hourlyRow()));

  assert.strictEqual(sky.hourly.length, 24);
  assert.strictEqual(sky.hourly_complete, 24);
  assert.strictEqual(sky.hourly_source, 'era5');
  sky.hourly.forEach((hh, i) => {
    assert.strictEqual(hh.h, i);
    assert.strictEqual(hh.pal.length, 4);
    hh.pal.forEach((c) => assert.match(c, /^#[0-9a-f]{6}$/));
    assert.ok(typeof hh.cloud === 'number' && hh.cloud >= 0 && hh.cloud <= 100);
    assert.ok(typeof hh.family === 'string');
  });
  assert.strictEqual(sky.hourly[14].cloud, 10);
  assert.strictEqual(sky.hourly[21].cloud, 95);
  assert.strictEqual(sky.hourly[21].precip, 6);
  assert.deepStrictEqual(sky.hourly[14].pal, sky.palette);

  // 2시간 키프레임 13칸은 시간별 팔레트에서 뽑아 쓴다
  assert.strictEqual(sky.timeline.length, 13);
  [0, 2, 4, 6, 8, 10, 12].forEach((h) => {
    assert.deepStrictEqual(sky.timeline[h / 2].pal, sky.hourly[h].pal);
  });
});

test('buildSky: 이슬점·습도·기압·층별 운량·해발고도를 hourly와 최상단에 내려준다', async () => {
  engine.cacheClear();
  const row = Object.assign({}, hourlyRow(), { elevation: 38 });
  const sky = await engine.buildSky(Object.assign({ hour: 14, ttl: 0 }, SEOUL), stub(row));
  assert.strictEqual(sky.elevation, 38);
  assert.strictEqual(sky.dew, 14.2);
  assert.strictEqual(sky.rh, 38);
  assert.strictEqual(sky.pres, 1018.4);
  assert.strictEqual(sky.cl_low, 4);
  assert.strictEqual(sky.cl_mid, 8);
  assert.strictEqual(sky.cl_high, 11);
  const h14 = sky.hourly[14];
  assert.strictEqual(h14.dew, 14.2);
  assert.strictEqual(h14.rh, 38);
  assert.strictEqual(h14.pres, 1018.4);
  assert.strictEqual(h14.cl_low, 4);
  assert.strictEqual(h14.cl_mid, 8);
  assert.strictEqual(h14.cl_high, 11);
  assert.strictEqual(sky.hourly[21].cl_low, 88);
  // 소수 시각은 두 시간 사이를 보간한다
  engine.cacheClear();
  const mid = await engine.buildSky(Object.assign({ hour: 14.5, ttl: 0 }, SEOUL), stub(row));
  assert.ok(mid.dew > 2.5 && mid.dew < 14.2);
  assert.ok(mid.rh > 38 && mid.rh < 78);
  assert.strictEqual(mid.elevation, 38);
});

test('buildSky: 대기 변수·해발고도가 없으면 null 로 둔다', async () => {
  engine.cacheClear();
  const sky = await engine.buildSky(Object.assign({ hour: 14, ttl: 0 }, SEOUL), stub());
  assert.strictEqual(sky.elevation, null);
  ['dew', 'rh', 'pres', 'cl_low', 'cl_mid', 'cl_high'].forEach((k) => {
    assert.strictEqual(sky[k], null, k);
    assert.strictEqual(sky.hourly[14][k], null, 'hourly[14].' + k);
  });
});

test('buildSky: 시간별 값이 없으면 하루 대표값으로 메우고 그렇게 표시한다', async () => {
  engine.cacheClear();
  const sky = await engine.buildSky(Object.assign({ hour: 14, ttl: 0 }, SEOUL), stub());
  assert.strictEqual(sky.hourly.length, 24);
  assert.strictEqual(sky.hourly_complete, 0);
  assert.strictEqual(sky.hourly_source, 'derived');
  assert.strictEqual(sky.hour_family, 'cloud');
  assert.strictEqual(sky.hour_cloud, 58);
  sky.hourly.forEach((hh) => assert.strictEqual(hh.cloud, 58));
  assert.strictEqual(sky.data_source, 'ECMWF ERA5');
  assert.strictEqual(sky.data_source_id, 'era5');
});

test('buildSky: 출처 메타 — archive 는 ERA5, forecast 는 ECMWF / ICON', async () => {
  const forecast = async function () {
    return { row: hourlyRow(), source: 'forecast', errors: [] };
  };
  engine.cacheClear();
  const sky = await engine.buildSky(Object.assign({ hour: 14, ttl: 0 }, SEOUL), forecast);
  assert.strictEqual(sky.data_source, 'ECMWF / ICON');
  assert.strictEqual(sky.data_source_id, 'icon');
  assert.strictEqual(sky.hourly_source, 'icon');
  assert.strictEqual(sky.source, 'forecast');
});

test('buildSky: 일부 시각만 온 날은 그 시각만 "메움"으로 표시한다', async () => {
  const days = hourlyRow().hourly.slice();
  for (let h = 9; h < 24; h++) days[h] = null;   // 00~08시만 온 응답
  const row = Object.assign({}, ROW, { hourly: days });

  engine.cacheClear();
  const early = await engine.buildSky(Object.assign({ hour: 3, ttl: 0 }, SEOUL), stub(row));
  assert.strictEqual(early.hourly_complete, 9);
  assert.strictEqual(early.hourly_source, 'era5');
  assert.strictEqual(early.hour_derived, false);
  assert.strictEqual(early.hour_cloud, 70);

  engine.cacheClear();
  const late = await engine.buildSky(Object.assign({ hour: 20, ttl: 0 }, SEOUL), stub(row));
  assert.strictEqual(late.hour_derived, true);      // 하루 대표값(운량 58)으로 메운 시각
  assert.strictEqual(late.hour_cloud, 58);
});

test('극지방(백야·극야): 일출·일몰이 없거나 엄뚱해도 NaN 없이 그려진다', async () => {
  // (1) 시각이 아예 비어 오는 날 — 기본 낮/밤으로 안전하게
  const polarRow = Object.assign({}, ROW, {
    sunrise: null, sunset: null,
    temperature_2m_max: -9, temperature_2m_min: -16
  });
  engine.cacheClear();
  const missing = await engine.buildSky({
    date: '2025-12-21', lat: 69.6492, lon: 18.9553, tz: 'Europe/Oslo', slot: 'day', hour: 12, ttl: 0
  }, stub(polarRow));

  assert.strictEqual(missing.sunrise, null);
  assert.strictEqual(missing.sunset, null);
  assert.strictEqual(missing.sunrise_min, null);
  assert.strictEqual(missing.polar, false);
  assert.strictEqual(missing.hourly.length, 24);
  missing.hourly.forEach((h) => h.pal.forEach((c) => assert.match(c, /^#[0-9a-f]{6}$/)));
  missing.timeline.forEach((t) => t.pal.forEach((c) => assert.match(c, /^#[0-9a-f]{6}$/)));
  ['hour_temp', 'hour_cloud', 'hour_precip', 'hour_wind', 'hour'].forEach((k) => {
    assert.ok(Number.isFinite(missing[k]), k + '=' + missing[k]);
  });
  assert.strictEqual(JSON.stringify(missing).indexOf('NaN'), -1);

  // (2) 극야: 트롬쇠 12월 — 일출=일몰. 정오 즘은 박명, 나머지는 밤
  engine.cacheClear();
  const polarNight = await engine.buildSky({
    date: '2025-12-21', lat: 69.6492, lon: 18.9553, tz: 'Europe/Oslo', slot: 'day', hour: 12, ttl: 0
  }, stub(Object.assign({}, ROW, { sunrise: '2025-12-21T00:00', sunset: '2025-12-21T00:00' })));
  assert.strictEqual(polarNight.polar, true);
  assert.strictEqual(polarNight.polar_night, true);
  assert.strictEqual(polarNight.sunrise, null);      // 없는 일출을 지어내지 않는다
  assert.notStrictEqual(polarNight.slot, 'day');      // 낮하늘로 그리지 않는다
  assert.strictEqual(engine.noonElevation('2025-12-21', 69.6492) < 0, true);
  assert.strictEqual(JSON.stringify(polarNight).indexOf('NaN'), -1);

  // (3) 백야: 트롬쇠 6월 — 하루 종일 낮
  engine.cacheClear();
  const midnightSun = await engine.buildSky({
    date: '2025-06-21', lat: 69.6492, lon: 18.9553, tz: 'Europe/Oslo', slot: 'day', hour: 12, ttl: 0
  }, stub(Object.assign({}, ROW, { sunrise: '2025-06-21T00:00', sunset: '2025-06-22T00:00' })));
  assert.strictEqual(midnightSun.polar, true);
  assert.strictEqual(midnightSun.polar_night, false);
  assert.strictEqual(midnightSun.slot, 'day');
  assert.ok(midnightSun.timeline.every((t) => t.pal.every((c) => /^#[0-9a-f]{6}$/.test(c))));

  // (4) 엄뚱한 문자열이 와도 같은 방식으로 버린다
  engine.cacheClear();
  const broken = await engine.buildSky(Object.assign({ hour: 9, ttl: 0 }, SEOUL), stub(Object.assign({}, ROW, {
    sunrise: 'oops', sunset: '2026-12-21T'
  })));
  assert.strictEqual(broken.sunrise, null);
  assert.strictEqual(broken.sunset, null);
  assert.strictEqual(JSON.stringify(broken).indexOf('NaN'), -1);
});

test('hourlyPaletteAt / hourSnapshot — 소수 시각은 두 시간 사이를 보간한다', () => {
  const red = ['#ff0000', '#ff0000', '#ff0000', '#ff0000'];
  const blue = ['#0000ff', '#0000ff', '#0000ff', '#0000ff'];
  const pal24 = new Array(24).fill(red).map((p, i) => (i === 15 ? blue.slice() : p.slice()));
  assert.deepStrictEqual(engine.hourlyPaletteAt(pal24, 14), red);
  assert.deepStrictEqual(engine.hourlyPaletteAt(pal24, 15), blue);
  const mid = engine.hourlyPaletteAt(pal24, 14.5);
  assert.strictEqual(mid[0], '#800080');
  assert.deepStrictEqual(engine.hourlyPaletteAt(pal24, 24), red);

  const hours = [];
  for (let h = 0; h < 24; h++) hours.push({ h: h, code: 3, family: 'cloud', cloud: 40, precip: 0, temp: 10, wind: 5 });
  hours[21] = { h: 21, code: 61, family: 'rain', cloud: 96, precip: 6, temp: 12, wind: 20 };
  const snap = engine.hourSnapshot(hours, 21.4);
  assert.strictEqual(snap.family, 'rain');
  assert.strictEqual(snap.cloud, 74);     // 21시(96) → 22시(40)
  assert.strictEqual(snap.precip, 3.6);
  const before = engine.hourSnapshot(hours, 20.4);
  assert.strictEqual(before.family, 'cloud');
  assert.strictEqual(before.cloud, 62);
});
