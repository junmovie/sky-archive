'use strict';
/* SkyArchive — 1시간 단위 데이터 점검
 * Open-Meteo 응답의 hourly 를 24칸(00:00~23:00)으로 펴는 부분과,
 * archive·forecast 두 API 가 실제로 hourly 를 주는지 확인한다.
 */
const test = require('node:test');
const assert = require('node:assert');
const om = require('../lib/openmeteo.js');

function iso(date, h) {
  return date + 'T' + (h < 10 ? '0' : '') + h + ':00';
}

const DATE = '1974-03-21';

function fixture() {
  const time = [];
  const weather_code = [];
  const cloud_cover = [];
  const precipitation = [];
  const temperature_2m = [];
  const wind_speed_10m = [];
  const relative_humidity_2m = [];
  const dew_point_2m = [];
  const surface_pressure = [];
  const cloud_cover_low = [];
  const cloud_cover_mid = [];
  const cloud_cover_high = [];
  for (let h = 0; h < 24; h++) {
    time.push(iso(DATE, h));
    weather_code.push(h < 10 ? 3 : h === 14 ? 0 : 71);
    cloud_cover.push(h === 14 ? 10 : 84);
    precipitation.push(h === 14 ? 0 : 0.4);
    temperature_2m.push(h === 14 ? 2 : -1.2);
    wind_speed_10m.push(h === 14 ? 22.9 : 6.5);
    relative_humidity_2m.push(h === 14 ? 38 : 91);
    dew_point_2m.push(h === 14 ? -11.2 : -2.5);
    surface_pressure.push(h === 14 ? 1018.4 : 1012.1);
    cloud_cover_low.push(h === 14 ? 4 : 72);
    cloud_cover_mid.push(h === 14 ? 8 : 44);
    cloud_cover_high.push(h === 14 ? 11 : 90);
  }
  return {
    time, weather_code, cloud_cover, precipitation, temperature_2m, wind_speed_10m,
    relative_humidity_2m, dew_point_2m, surface_pressure,
    cloud_cover_low, cloud_cover_mid, cloud_cover_high
  };
}

test('HOURLY_VARS: 요청하는 변수 11개가 약속과 같다', () => {
  assert.strictEqual(om.HOURLY_VARS,
    'weather_code,cloud_cover,precipitation,temperature_2m,wind_speed_10m,' +
    'relative_humidity_2m,dew_point_2m,surface_pressure,' +
    'cloud_cover_low,cloud_cover_mid,cloud_cover_high');
  assert.ok(om.DAILY_VARS.indexOf('sunrise') >= 0);
});

test('mapHourly: 24칸(00시~23시)으로 펴고 값 타입을 숫자로 맞춘다', () => {
  const out = om.mapHourly(fixture(), DATE);
  assert.strictEqual(out.length, 24);
  out.forEach((it, h) => {
    assert.strictEqual(it.h, h);
    assert.ok(typeof it.code === 'number');
    assert.ok(typeof it.cloud === 'number');
    assert.ok(typeof it.precip === 'number');
    assert.ok(typeof it.temp === 'number');
    assert.ok(typeof it.wind === 'number');
    assert.ok(typeof it.dew === 'number');
    assert.ok(typeof it.rh === 'number');
    assert.ok(typeof it.pres === 'number');
    assert.ok(typeof it.cl_low === 'number');
    assert.ok(typeof it.cl_mid === 'number');
    assert.ok(typeof it.cl_high === 'number');
  });
  assert.strictEqual(out[14].code, 0);
  assert.strictEqual(out[14].cloud, 10);
  assert.strictEqual(out[14].temp, 2);
  assert.strictEqual(out[21].code, 71);
  assert.strictEqual(out[21].precip, 0.4);
  assert.strictEqual(out[14].dew, -11.2);
  assert.strictEqual(out[14].rh, 38);
  assert.strictEqual(out[14].pres, 1018.4);
  assert.strictEqual(out[14].cl_low, 4);
  assert.strictEqual(out[14].cl_mid, 8);
  assert.strictEqual(out[21].cl_high, 90);
});

test('mapHourly: 새 대기 변수가 없으면 null 로 둔다', () => {
  const raw = fixture();
  delete raw.dew_point_2m;
  delete raw.relative_humidity_2m;
  delete raw.surface_pressure;
  delete raw.cloud_cover_low;
  delete raw.cloud_cover_mid;
  delete raw.cloud_cover_high;
  const out = om.mapHourly(raw, DATE);
  assert.strictEqual(out[14].dew, null);
  assert.strictEqual(out[14].rh, null);
  assert.strictEqual(out[14].pres, null);
  assert.strictEqual(out[14].cl_low, null);
  assert.strictEqual(out[14].cl_mid, null);
  assert.strictEqual(out[14].cl_high, null);
});

test('mapHourly: 다른 날짜 줄은 버리고, 없는 시각은 null 로 둔다', () => {
  const raw = fixture();
  // 하루치만 요청하지만, 응답이 하루를 넘겨 올 때를 대비한다
  raw.time.unshift('1974-03-20T23:00');
  raw.weather_code.unshift(63);
  raw.cloud_cover.unshift(99);
  raw.precipitation.unshift(1.1);
  raw.temperature_2m.unshift(5);
  raw.wind_speed_10m.unshift(9);
  raw.dew_point_2m.unshift(9);
  raw.relative_humidity_2m.unshift(9);
  raw.surface_pressure.unshift(9);
  raw.cloud_cover_low.unshift(9);
  raw.cloud_cover_mid.unshift(9);
  raw.cloud_cover_high.unshift(9);
  // 22시, 23시가 빠진 응답
  raw.time = raw.time.filter((t) => t !== iso(DATE, 22) && t !== iso(DATE, 23));
  const out = om.mapHourly(raw, DATE);
  assert.strictEqual(out.length, 24);
  assert.strictEqual(out[0].code, 3);      // 다른 날짜(63)가 섞이지 않는다
  assert.strictEqual(out[22], null);
  assert.strictEqual(out[23], null);
});

test('mapHourly: hourly 가 없거나 망가져도 24칸 null 을 돌려준다', () => {
  assert.deepStrictEqual(om.mapHourly(null, DATE), new Array(24).fill(null));
  assert.deepStrictEqual(om.mapHourly({}, DATE), new Array(24).fill(null));
  assert.deepStrictEqual(om.mapHourly({ time: 'nope' }, DATE), new Array(24).fill(null));
});

test('실제 Open-Meteo: archive·forecast 둘 다 hourly 를 준다 (선택)', async (t) => {
  const probe = async function (label, url, date) {
    let row;
    try {
      row = await om.fetchDaily(url, 37.5665, 126.978, 'Asia/Seoul', date);
    } catch (e) {
      return { label, skip: e.message };
    }
    return { label, row };
  };
  const results = [
    await probe('archive', om.ARCHIVE_URL, DATE),
    await probe('forecast', om.FORECAST_URL, '2026-12-14')
  ];
  const skipped = results.filter((r) => r.skip);
  if (skipped.length === results.length) {
    t.skip('네트워크 없음: ' + skipped.map((r) => r.label + '=' + r.skip).join(', '));
    return;
  }
  results.filter((r) => r.row).forEach((r) => {
    const hours = r.row.hourly;
    assert.strictEqual(hours.length, 24, r.label);
    const filled = hours.filter((h) => h && (h.cloud != null || h.code != null));
    assert.ok(filled.length >= 20, r.label + ' hourly 채워진 시각 ' + filled.length);
    assert.ok(typeof r.row.temperature_2m_max === 'number', r.label);
    assert.ok(typeof r.row.sunrise === 'string' && r.row.sunrise.indexOf('T') > 0, r.label);
    assert.ok(typeof r.row.elevation === 'number', r.label + ' elevation=' + r.row.elevation);
    const filledAtmo = hours.filter((h) => h && typeof h.dew === 'number' && typeof h.rh === 'number' && typeof h.cl_low === 'number');
    assert.ok(filledAtmo.length >= 20, r.label + ' 대기 변수 채워진 시각 ' + filledAtmo.length);
  });
});
