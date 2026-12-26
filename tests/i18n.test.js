'use strict';
/* SkyArchive — 번역·정적 파일 점검
 * 3개 언어의 키가 서로 어긋나면 여기서 잡힌다.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

require('../public/assets/i18n.js');
const I18 = globalThis.SkyI18n;

function keys(obj, prefix) {
  let out = [];
  Object.keys(obj).forEach((k) => {
    const v = obj[k];
    const key = prefix ? prefix + '.' + k : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) out = out.concat(keys(v, key));
    else out.push(key);
  });
  return out.sort();
}

test('i18n: 세 언어의 키 집합이 같다', () => {
  const base = keys(I18.DICT.en);
  ['ko', 'ja'].forEach((lang) => {
    const other = keys(I18.DICT[lang]);
    const missing = base.filter((k) => other.indexOf(k) < 0);
    const extra = other.filter((k) => base.indexOf(k) < 0);
    assert.deepStrictEqual(missing, [], lang + ' 에 없는 키: ' + missing.join(', '));
    assert.deepStrictEqual(extra, [], lang + ' 에만 있는 키: ' + extra.join(', '));
  });
});

test('i18n: 빈 문자열이 없다', () => {
  I18.LANGS.forEach((lang) => {
    keys(I18.DICT[lang]).forEach((k) => {
      const v = I18.get(lang, k);
      if (Array.isArray(v)) assert.ok(v.length > 0, lang + ':' + k);
      else assert.ok(String(v).trim().length > 0, lang + ':' + k + ' 가 비었다');
    });
  });
});

test('i18n: 문구는 가족별 5개씩 (인용구 인덱스가 안전하다)', () => {
  const fams = ['clear', 'partly', 'cloud', 'fog', 'rain', 'snow', 'storm'];
  I18.LANGS.forEach((lang) => {
    fams.forEach((f) => {
      const arr = I18.get(lang, 'quotes.' + f);
      assert.strictEqual(arr.length, f === 'clear' ? 10 : 5, lang + ' quotes.' + f);
    });
  });
});

test('i18n: WMO 코드 27개가 세 언어 모두 있다', () => {
  const codes = [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99];
  I18.LANGS.forEach((lang) => {
    codes.forEach((c) => {
      const v = I18.get(lang, 'wmo.' + c);
      assert.ok(typeof v === 'string' && v.length > 0, lang + ' wmo.' + c);
    });
  });
});

test('i18n: 기본 언어는 영어(en) 하나 — 브라우저 언어 자동 감지를 하지 않는다', () => {
  // 2026-12-23: 기본 언어 영어 통일 — 감지 함수 자체를 걷어냈다
  assert.strictEqual(I18.detect, undefined);
  assert.deepStrictEqual(I18.LANGS, ['en', 'ko', 'ja']);
});

test('i18n: {t} 치환과 인용구 선택', () => {
  const q = I18.quote('ko', 'clear', 0);
  assert.ok(q.indexOf('{t}') >= 0);
  assert.ok(q.replace('{t}', '노을').indexOf('노을') >= 0);
  assert.strictEqual(I18.quote('en', 'rain', 9) !== '', true);
});

test('정적 파일: index.html 이 참조하는 자산이 모두 있다', () => {
  const root = path.join(__dirname, '..', 'public');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const refs = [];
  const re = /(?:src|href)="(\/assets\/[^"]+|\/favicon\.svg)"/g;
  let m;
  while ((m = re.exec(html)) !== null) refs.push(m[1].split('?')[0]);  // ?v= 캐시 버전은 뗀다
  assert.ok(refs.length >= 5);
  refs.forEach((r) => {
    const p = path.join(root, r.replace(/^\//, ''));
    assert.ok(fs.existsSync(p), '없음: ' + r);
  });
});

test('정적 파일: hero.json 은 1974-03-21 서울 노을', () => {
  const hero = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'public/assets/hero.json'), 'utf8'));
  assert.strictEqual(hero.ok, true);
  assert.strictEqual(hero.date, '1974-03-21');
  assert.strictEqual(hero.palette.length, 4);
  assert.strictEqual(hero.timeline.length, 13);
  assert.ok(hero.quote_index >= 0 && hero.quote_index < 5);
});
