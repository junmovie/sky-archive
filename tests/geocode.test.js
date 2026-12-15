'use strict';
/* SkyArchive — 지명 검색 정리
 * 1) 인구 내림차순 + 0.1도 칸 중복 제거
 * 2) '부산' 처럼 한국어로 치면 부산광역시가 1순위 (Nominatim 병합)
 * 3) '여수' 처럼 치면 여수엑스포역·여수문화방송이 아니라 시·군·구가 1순위
 */
const test = require('node:test');
const assert = require('node:assert');
const om = require('../lib/openmeteo.js');

const RAW = [
  { name: 'Busan', latitude: 35.18, longitude: 129.0752, population: 3285147, country: '대한민국', admin1: '부산광역시', timezone: 'Asia/Seoul' },
  { name: 'Pusan', latitude: 35.1796, longitude: 129.08, population: 0, country: '대한민국', admin1: '부산광역시', timezone: 'Asia/Seoul' },
  { name: '부산', latitude: 37.0446, longitude: 128.0679, population: 34000, country: '대한민국', admin1: '충청북도', timezone: 'Asia/Seoul' },
  { name: '부산', latitude: 35.2956, longitude: 126.7365, population: 12000, country: '대한민국', admin1: '전라남도', timezone: 'Asia/Seoul' },
  { name: 'Pusan', latitude: 35.1395, longitude: 128.4648, population: 8000, country: '대한민국', admin1: '경상남도', timezone: 'Asia/Seoul' }
];

test('rankPlaces: 인구 많은 순으로 정렬한다', () => {
  const out = om.rankPlaces(RAW, 8, '부산');
  assert.strictEqual(out.length, 4);                 // 부산/Pusan(같은 칸) 하나로 합쳐짐
  assert.strictEqual(out[0].name, 'Busan');          // 인구 3.28M
  assert.strictEqual(out[0].lat, 35.18);
  assert.strictEqual(out[1].admin1, '충청북도');      // 34,000
  assert.strictEqual(out[2].admin1, '전라남도');      // 12,000
  assert.strictEqual(out[3].admin1, '경상남도');      // 8,000
});

test('rankPlaces: 0.1도(약 11km) 안의 같은 칸은 하나만 남긴다', () => {
  const out = om.rankPlaces(RAW, 8, '부산');
  const cells = out.map((c) => c.lat.toFixed(1) + ',' + c.lon.toFixed(1));
  assert.deepStrictEqual(cells, [...new Set(cells)]);
  // 'Busan'과 'Pusan'(같은 도시)이 둘 다 남지 않는다
  const busan = out.filter((c) => c.lat.toFixed(1) === '35.2' && c.lon.toFixed(1) === '129.1');
  assert.strictEqual(busan.length, 1);
});

test('rankPlaces: limit·좌표 없음·빈 응답 처리', () => {
  assert.strictEqual(om.rankPlaces(RAW, 2, '부산').length, 2);
  assert.deepStrictEqual(om.rankPlaces(null, 8, 'x'), []);
  const messy = [{ name: 'A' }, { name: 'B', latitude: null, longitude: null }];
  assert.deepStrictEqual(om.rankPlaces(messy, 8, 'x'), []);
});

test('rankNominatim: 역·학교·방송국보다 시·군·구 경계가 먼저 온다', () => {
  const addr = { city: '여수시', state: '전남광주통합특별시', country: '대한민국', country_code: 'kr' };
  const items = [
    { place_id: 1, osm_type: 'way', osm_id: 11, category: 'building', type: 'train_station', place_rank: 30, name: '여수엑스포역', lat: '34.753', lon: '127.7488', address: addr },
    { place_id: 2, osm_type: 'node', osm_id: 12, category: 'amenity', type: 'studio', place_rank: 30, name: '여수문화방송', lat: '34.7576', lon: '127.7058', address: addr },
    { place_id: 3, osm_type: 'way', osm_id: 13, category: 'amenity', type: 'school', place_rank: 30, name: '여수남초등학교', lat: '34.7312', lon: '127.72', address: addr },
    { place_id: 4, osm_type: 'relation', osm_id: 14, category: 'boundary', type: 'administrative', place_rank: 12, name: '여수시', lat: '34.7546', lon: '127.6599', address: addr }
  ];
  const out = om.rankNominatim(items);
  assert.strictEqual(out[0].name, '여수시');
  assert.deepStrictEqual(out.slice(1).map((x) => x.name), ['여수엑스포역', '여수문화방송', '여수남초등학교']);

  // 'place' 도로·동네도 시설보다는 앞이다
  const mixed = [
    { place_id: 5, category: 'amenity', type: 'school', place_rank: 30, name: '목동초' },
    { place_id: 6, category: 'place', type: 'quarter', place_rank: 20, name: '목동' }
  ];
  assert.strictEqual(om.rankNominatim(mixed)[0].name, '목동');
});

test('cleanAdminName: 비정상 행정명을 익숙한 표기로', () => {
  assert.strictEqual(om.cleanAdminName('전남광주통합특별시'), '전라남도');
  assert.strictEqual(om.cleanAdminName('  전라북도  '), '전라북도');
  assert.strictEqual(om.cleanAdminName(null), '');
});

test('geocode 결과에는 정렬용 내부 필드가 남지 않는다', async (t) => {
  let out;
  try {
    out = await om.geocode('여수', 'ko', 5);
  } catch (e) {
    t.skip('네트워크 없음: ' + e.message);
    return;
  }
  assert.ok(out.length >= 1, '여수 결과 없음');
  // 1순위는 역·건물이 아니라 시·군·구
  assert.ok(out[0].name.indexOf('여수') >= 0, '여수 1순위: ' + out[0].name);
  assert.ok(!/역$|방송|학교|발전소/.test(out[0].name), '시설이 1순위: ' + out[0].name);
  assert.ok(Math.abs(out[0].lat - 34.74) < 0.2, '여수 위도: ' + out[0].lat);
  out.forEach((c) => {
    assert.strictEqual('tier' in c, false, 'tier 가 남아 있다');
    assert.strictEqual('feature_code' in c, false, 'feature_code 가 남아 있다');
  });
});

test('실제 Open-Meteo: 부산·돌산읍·서울 목동 (선택)', async (t) => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let busan, dolsan, mokdong;
  try {
    busan = await om.geocode('부산', 'ko', 5);
    await wait(1100);                       // Nominatim 예절 (초당 1회)
    dolsan = await om.geocode('돌산읍', 'ko', 5);
    await wait(1100);
    mokdong = await om.geocode('서울 목동', 'ko', 5);
  } catch (e) {
    t.skip('네트워크 없음: ' + e.message);
    return;
  }

  assert.ok(busan.length >= 1, '부산 결과 없음');
  assert.ok(busan[0].name.indexOf('부산') >= 0, '부산 1순위: ' + busan[0].name);
  assert.ok(Math.abs(busan[0].lat - 35.1) < 0.5, '부산광역시 좌표: ' + busan[0].lat);
  // 같은 도시가 다른 표기로 두 번 나오지 않는다
  const nearBusan = busan.filter((c) => Math.abs(c.lat - busan[0].lat) < 0.1 && Math.abs(c.lon - busan[0].lon) < 0.1);
  assert.strictEqual(nearBusan.length, 1, '중복: ' + nearBusan.map((c) => c.name).join(', '));

  assert.ok(dolsan.length >= 1 && dolsan[0].name.indexOf('돌산') >= 0, '돌산읍: ' + JSON.stringify(dolsan[0]));
  assert.ok(Math.abs(dolsan[0].lat - 34.6377) < 0.3, '돌산읍 좌표: ' + dolsan[0].lat);

  assert.ok(mokdong.length >= 1, '서울 목동 결과 없음');
  const first = mokdong[0];
  assert.ok(first.name.indexOf('목동') >= 0 || (first.admin1 || '').indexOf('양천') >= 0, '목동: ' + JSON.stringify(first));
  assert.ok(Math.abs(first.lat - 37.53) < 0.2, '목동 좌표: ' + first.lat);
});
