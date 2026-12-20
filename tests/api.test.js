'use strict';
/* SkyArchive — API 핸들러 단위 테스트 (네트워크 없이) */

const test = require('node:test');
const assert = require('node:assert');

// 핸들러가 모듈 로드 시점에 weatherRow/geocode 를 가져가므로, 먼저 갈아끼운다.
const om = require('../lib/openmeteo.js');

const ROW = {
  weather_code: 3,
  temperature_2m_max: 12.4,
  temperature_2m_min: 3.1,
  precipitation_sum: 0,
  cloud_cover_mean: 58,
  wind_speed_10m_max: 13.7,
  sunrise: '1974-03-21T06:47',
  sunset: '1974-03-21T18:52',
  elevation: 38
};

let failNext = false;
om.weatherRow = async function () {
  if (failNext) throw Object.assign(new Error('upstream down'), { code: 'upstream_failed', detail: ['archive: http 503'] });
  return { row: ROW, source: 'archive', errors: [] };
};
om.geocode = async function (q, lang) {
  if (failNext) throw new Error('geocoder down');
  return [{ name: q, country: 'France', admin1: 'Île-de-France', lat: 48.8566, lon: 2.3522, tz: 'Europe/Paris' }];
};

const skyHandler = require('../api/sky.js');
const citiesHandler = require('../api/cities.js');

function mockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    end(body) { this.body = body; }
  };
}

async function call(handler, url, method) {
  const res = mockRes();
  await handler({ url: url, method: method || 'GET', query: {}, headers: { host: 'localhost' } }, res);
  let json = null;
  try { json = JSON.parse(res.body); } catch (e) { /* noop */ }
  return { status: res.statusCode, headers: res.headers, json: json, raw: res.body };
}

const BASE = '/api/sky?date=1974-03-21&lat=37.5665&lon=126.978&tz=Asia/Seoul&time_slot=sunset';

test('GET /api/sky — 1974-03-21 서울 노을 200', async () => {
  const r = await call(skyHandler, BASE + '&name=Seoul&country=South%20Korea');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.ok, true);
  assert.strictEqual(r.json.date, '1974-03-21');
  assert.strictEqual(r.json.city, 'Seoul');
  assert.strictEqual(r.json.palette.length, 4);
  assert.strictEqual(r.json.timeline.length, 13);
  assert.strictEqual(r.json.elevation, 38);
  assert.match(r.headers['cache-control'], /s-maxage/);
  assert.strictEqual(r.headers['content-type'], 'application/json; charset=utf-8');
});

test('GET /api/sky — 시간별 배열·관측 스냅샷·출처 메타를 함께 내린다', async () => {
  const r = await call(skyHandler, BASE + '&hour=14.5');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.hourly.length, 24);
  assert.strictEqual(r.json.hourly[0].h, 0);
  assert.strictEqual(r.json.hourly[23].h, 23);
  r.json.hourly.forEach((h) => {
    assert.strictEqual(h.pal.length, 4);
    assert.ok(typeof h.cloud === 'number');
    assert.ok(typeof h.temp === 'number');
    ['dew', 'rh', 'pres', 'cl_low', 'cl_mid', 'cl_high'].forEach((k) => assert.ok(k in h, 'hourly 항목에 ' + k + ' 없음'));
  });
  // 스냅샷 6종
  ['hour_weather_code', 'hour_family', 'hour_temp', 'hour_cloud', 'hour_precip', 'hour_wind'].forEach((k) => {
    assert.ok(k in r.json, k + ' 없음');
  });
  assert.strictEqual(r.json.hour_derived, true); // 스텁은 시간별 값이 없어 하루값으로 메운다
  assert.strictEqual(r.json.hour_label, '14:30');
  assert.strictEqual(r.json.data_source, 'ECMWF ERA5');
  assert.strictEqual(r.json.data_source_id, 'era5');
  assert.strictEqual(r.json.hourly_source, 'derived'); // 스텁은 hourly 없이 하루값만 준다
  ['dew', 'rh', 'pres', 'cl_low', 'cl_mid', 'cl_high'].forEach((k) => assert.strictEqual(r.json[k], null, k));
});

test('GET /api/sky — hour 를 주면 그 시각', async () => {
  const r = await call(skyHandler, BASE + '&hour=6.50');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.hour, 6.5);
  assert.strictEqual(r.json.hour_label, '06:30');
});

test('GET /api/sky — 잘못된 입력은 400 과 코드', async () => {
  const cases = [
    ['/api/sky', 'date_required'],
    ['/api/sky?date=1974-3-21&lat=1&lon=1', 'bad_date'],
    ['/api/sky?date=2021-02-30&lat=1&lon=1', 'bad_calendar_date'],
    ['/api/sky?date=1939-12-31&lat=1&lon=1', 'date_too_early'],
    ['/api/sky?date=2099-01-01&lat=1&lon=1', 'date_in_future'],
    ['/api/sky?date=1974-03-21', 'bad_coords'],
    ['/api/sky?date=1974-03-21&lat=91&lon=1', 'coords_range'],
    ['/api/sky?date=1974-03-21&lat=1&lon=181', 'coords_range'],
    ['/api/sky?date=1974-03-21&lat=1&lon=1&hour=25', 'bad_hour']
  ];
  for (const [url, code] of cases) {
    const r = await call(skyHandler, url);
    assert.strictEqual(r.status, 400, url);
    assert.strictEqual(r.json.ok, false, url);
    assert.strictEqual(r.json.error, code, url);
    assert.strictEqual(r.headers['cache-control'], 'no-store', url);
  }
});

test('GET /api/sky — 이상한 timezone 은 auto 로 떨어지고 그래도 200', async () => {
  const r = await call(skyHandler, '/api/sky?date=1974-03-21&lat=1&lon=1&tz=<script>');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.timezone, 'auto');
});

test('GET /api/sky — 기록을 못 읽으면 502', async () => {
  require('../lib/engine.js').cacheClear();
  failNext = true;
  const r = await call(skyHandler, BASE);
  failNext = false;
  assert.strictEqual(r.status, 502);
  assert.strictEqual(r.json.error, 'upstream_failed');
  assert.strictEqual(r.headers['cache-control'], 'no-store');
});

test('GET /api/sky — POST 는 405', async () => {
  const r = await call(skyHandler, BASE, 'POST');
  assert.strictEqual(r.status, 405);
  assert.strictEqual(r.json.error, 'method_not_allowed');
});

test('GET /api/cities — 빈 검색어는 대륙별 대표 도시 목록, 언어별 이름', async () => {
  const en = await call(citiesHandler, '/api/cities');
  assert.strictEqual(en.status, 200);
  assert.strictEqual(en.json.source, 'default');
  assert.strictEqual(en.json.results.length, 15);
  assert.strictEqual(en.json.results.map((c) => c.name).join(','),
    'New York,Paris,Tokyo,Santorini,Tromsø,Seoul,London,Uyuni,Hong Kong,Reykjavik,Los Angeles,Marrakech,Sydney,Rome,Singapore');
  // 앞쪽 6~8개 안에 하늘 명소가 섞여 있다 (대도시만 먼저 나오지 않는다)
  ['Santorini', 'Tromsø', 'Uyuni'].forEach((n) => {
    assert.ok(en.json.results.slice(0, 8).some((c) => c.name === n), n + ' 가 앞쪽에 없다');
  });
  // 국내 지역(여수·부산 등)은 추천 목록에 두지 않는다
  ['Yeosu', 'Busan'].forEach((n) => assert.strictEqual(en.json.results.some((c) => c.name === n), false, n));

  const ko = await call(citiesHandler, '/api/cities?lang=ko');
  assert.strictEqual(ko.json.results[5].name, '서울');
  assert.strictEqual(ko.json.results[5].country, '대한민국');
  assert.strictEqual(ko.json.results.map((c) => c.name).join(','),
    '뉴욕,파리,도쿄,산토리니,트롬쇠,서울,런던,우유니,홍콩,레이캬비크,로스앤젤레스,마라케시,시드니,로마,싱가포르');

  const ja = await call(citiesHandler, '/api/cities?lang=ja');
  assert.strictEqual(ja.json.results[2].name, '東京');
  assert.strictEqual(ja.json.results[5].name, 'ソウル');
  assert.strictEqual(ja.json.results[8].name, '香港');
});

test('GET /api/cities — 검색 결과를 그대로 돌려준다', async () => {
  const r = await call(citiesHandler, '/api/cities?q=Paris&lang=en');
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.source, 'open-meteo');
  assert.strictEqual(r.json.results[0].name, 'Paris');
  assert.strictEqual(r.json.results[0].lat, 48.8566);
});

test('GET /api/cities — 지오코딩이 죽어도 내장 목록으로 답한다', async () => {
  failNext = true;
  const r = await call(citiesHandler, '/api/cities?q=seoul&lang=ko');
  failNext = false;
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.json.ok, true);
  assert.strictEqual(r.json.source, 'fallback');
  assert.ok(r.json.results.length >= 1);
  assert.strictEqual(r.json.results[0].name, '서울');
});

test('실제 Open-Meteo 연결 (선택) — 1974-03-21 서울', async (t) => {
  delete require.cache[require.resolve('../lib/openmeteo.js')];
  const real = require('../lib/openmeteo.js');
  let row;
  try {
    row = await real.weatherRow('1974-03-21', 37.5665, 126.978, 'Asia/Seoul');
  } catch (e) {
    t.skip('네트워크 없음: ' + e.message);
    return;
  }
  assert.ok(row.row);
  assert.ok(row.source === 'archive' || row.source === 'forecast' || row.source === 'forecast-auto');
  assert.ok(row.row.sunrise && row.row.sunrise.indexOf('T') > 0, 'sunrise=' + row.row.sunrise);
  assert.ok(typeof row.row.temperature_2m_max === 'number');
  assert.strictEqual(row.row.hourly.length, 24, 'hourly 24칸');
  assert.ok(row.row.hourly[14] && typeof row.row.hourly[14].cloud === 'number', 'hourly[14]');
});
