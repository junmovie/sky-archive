'use strict';
/* SkyArchive — 공유 링크(URL) 상태
 * 2분할(우리의 하늘) 링크를 열었을 때 b* 파라미터가 복원되고 지워지지 않는지 본다.
 */
const test = require('node:test');
const assert = require('node:assert');

require('../public/assets/urlstate.js');
const U = globalThis.SkyUrl;

// 실제 사용자가 신고한 형태의 2분할 공유 링크
const SHARED = '?d=1974-03-21&m=2&ala=37.5665&alo=126.978&anm=Seoul&act=South%20Korea' +
  '&atz=Asia%2FSeoul&ah=16.82&bla=48.8566&blo=2.3522&bnm=Paris&bct=France&btz=Europe%2FParis&bh=12.52';

test('2분할 공유 링크: mode·A·B 를 모두 읽는다', () => {
  const u = U.parse(SHARED);
  assert.ok(u, 'parse 실패');
  assert.strictEqual(u.date, '1974-03-21');
  assert.strictEqual(u.mode, 'two');
  assert.strictEqual(u.A.lat, 37.5665);
  assert.strictEqual(u.A.lon, 126.978);
  assert.strictEqual(u.A.name, 'Seoul');
  assert.strictEqual(u.A.country, 'South Korea');
  assert.strictEqual(u.A.tz, 'Asia/Seoul');
  assert.strictEqual(u.A.hour, 16.82);
  assert.strictEqual(u.B.lat, 48.8566);
  assert.strictEqual(u.B.lon, 2.3522);
  assert.strictEqual(u.B.name, 'Paris');
  assert.strictEqual(u.B.tz, 'Europe/Paris');
  assert.strictEqual(u.B.hour, 12.52);
  assert.strictEqual(U.hasSecond(u), true);
});

test('2분할 공유 링크: 다시 쓰는 주소에 bla·bnm 이 남는다 (잘리지 않음)', () => {
  const u = U.parse(SHARED);
  const round = U.build({
    date: u.date,
    mode: u.mode,
    tone: u.tone,
    A: { city: { lat: u.A.lat, lon: u.A.lon, tz: u.A.tz }, hour: u.A.hour, name: u.A.name, country: u.A.country },
    B: { city: { lat: u.B.lat, lon: u.B.lon, tz: u.B.tz }, hour: u.B.hour, name: u.B.name, country: u.B.country }
  });
  const s = round.toString();
  assert.ok(s.indexOf('m=2') >= 0, s);
  assert.ok(s.indexOf('bla=48.8566') >= 0, s);
  assert.ok(s.indexOf('bnm=Paris') >= 0, s);
  assert.ok(s.indexOf('bh=12.52') >= 0, s);
  assert.strictEqual(round.get('bct'), 'France');
  assert.strictEqual(round.get('btz'), 'Europe/Paris');
});

test('두 번째 하늘이 아직 안 와도(로딩 중) 좌표는 지켜진다', () => {
  const p = U.build({
    date: '2026-12-15',
    mode: 'two',
    tone: 'natural',
    A: { city: { lat: 37.5665, lon: 126.978, tz: 'Asia/Seoul' }, hour: 9.5, name: '서울', country: '대한민국' },
    B: { city: { lat: 35.6762, lon: 139.6503, tz: 'Asia/Tokyo' }, hour: null, name: '도쿄', country: '일본' }
  });
  assert.strictEqual(p.get('bla'), '35.6762');
  assert.strictEqual(p.get('bnm'), '도쿄');
  assert.strictEqual(p.get('bh'), null);      // 시각이 없으면 시간은 생략
  assert.strictEqual(p.get('t'), null);       // 기본 톤은 주소에 쓰지 않는다
  assert.strictEqual(p.get('ala'), '37.5665');
});

test('주소 상태 없음·잘못된 날짜는 null (기본 화면을 지킨다)', () => {
  assert.strictEqual(U.parse(''), null);
  assert.strictEqual(U.parse(null), null);
  assert.strictEqual(U.parse('?m=2'), null);
  assert.strictEqual(U.parse('?d=1974-3-21'), null);
  assert.strictEqual(U.parse('?d=2026-12-15').mode, 'one');
  assert.strictEqual(U.hasSecond(U.parse('?d=2026-12-15')), false);
});

test('톤·시각이 있으면 주소에 실린다', () => {
  const p = U.build({
    date: '2026-12-15',
    mode: 'one',
    tone: 'film',
    A: { city: { lat: 37.5665, lon: 126.978, tz: 'Asia/Seoul' }, hour: 21.25, name: '서울', country: '대한민국' }
  });
  assert.strictEqual(p.get('t'), 'film');
  assert.strictEqual(p.get('ah'), '21.25');
  assert.strictEqual(p.get('m'), null);
});
