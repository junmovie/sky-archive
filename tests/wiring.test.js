'use strict';
/* SkyArchive — 화면 연결 점검
 * app.js 가 찾는 id 가 index.html 에 실제로 있는지, data-i18n 키가
 * 세 언어 모두에 있는지 확인한다. (브라우저 없이 잡을 수 있는 실수들)
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'public/assets/app.js'), 'utf8');
const render = fs.readFileSync(path.join(ROOT, 'public/assets/render.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public/assets/styles.css'), 'utf8');

require('../public/assets/i18n.js');
const I18 = globalThis.SkyI18n;

const ids = new Set();
html.replace(/\sid="([^"]+)"/g, (m, id) => { ids.add(id); return m; });

test('app.js 가 찾는 모든 id 가 index.html 에 있다', () => {
  const missing = [];
  const re = /\$\('([A-Za-z0-9_-]+)'\)/g;
  let m;
  while ((m = re.exec(app)) !== null) {
    if (!ids.has(m[1])) missing.push(m[1]);
  }
  assert.deepStrictEqual([...new Set(missing)], []);
});

test('index.html 의 data-i18n 키가 세 언어 모두에 있다', () => {
  const bad = [];
  const re = /data-i18n(?:-ph|-aria|-title)?="([^"]+)"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    const key = m[1];
    I18.LANGS.forEach((lang) => {
      const v = I18.get(lang, key);
      if (typeof v !== 'string') bad.push(lang + ':' + key);
    });
  }
  assert.deepStrictEqual([...new Set(bad)], []);
});

test('app.js 가 쓰는 t() 키가 세 언어 모두에 있다', () => {
  const bad = [];
  const re = /\bt\('([a-z0-9_.]+)'/g;
  let m;
  while ((m = re.exec(app)) !== null) {
    const key = m[1];
    if (key === 'share.tpl') continue; // 변수 치환용
    I18.LANGS.forEach((lang) => {
      const v = I18.get(lang, key);
      if (typeof v !== 'string') bad.push(lang + ':' + key);
    });
  }
  assert.deepStrictEqual([...new Set(bad)], []);
});

test('슬롯 id 와 톤 id 가 서로 맞는다', () => {
  ['dawn', 'day', 'sunset', 'night'].forEach((s) => {
    I18.LANGS.forEach((l) => assert.strictEqual(typeof I18.get(l, 'slot.' + s), 'string'));
  });
  ['natural', 'warm', 'cool', 'film'].forEach((s) => {
    I18.LANGS.forEach((l) => assert.strictEqual(typeof I18.get(l, 'tone.' + s), 'string'));
  });
  const tonesInRender = render.match(/var TONES = \[(.*?)\]/);
  assert.ok(tonesInRender);
  ['natural', 'warm', 'cool', 'film'].forEach((s) => {
    assert.ok(tonesInRender[1].indexOf("'" + s + "'") >= 0, 'render.js TONES 에 ' + s + ' 없음');
  });
});

test('index.html 이 부르는 스크립트 순서: config → urlstate → i18n → render → app', () => {
  const order = [];
  html.replace(/<script src="\/assets\/([a-z0-9]+)\.js"><\/script>/g, (m, name) => { order.push(name); return m; });
  assert.deepStrictEqual(order, ['config', 'urlstate', 'i18n', 'render', 'app']);
});

test('html 이 참조하는 클래스가 styles.css 에 정의돼 있다', () => {
  const used = new Set();
  html.replace(/class="([^"]+)"/g, (m, cls) => {
    cls.split(/\s+/).forEach((c) => { if (c) used.add(c); });
    return m;
  });
  const missing = [...used].filter((c) => css.indexOf('.' + c) < 0);
  assert.deepStrictEqual(missing, []);
});

test('상단 좌측 여백 변수(--chrome-left)가 준비돼 있다', () => {
  assert.ok(css.indexOf('--chrome-left') >= 0);
  assert.ok(app.indexOf('--chrome-left') >= 0);
});

test('추천 도시 칩과 /api/cities 기본 목록이 같은 도시·같은 순서다', () => {
  const fallback = require('../api/cities.js').FALLBACK;
  assert.ok(Array.isArray(fallback) && fallback.length >= 6);

  const chips = [];
  const re = /id: '([a-z]+)', names: \{ en: '([^']+)', ko: '([^']+)', ja: '([^']+)' \}[^}]*?}\)*[^\n]*?lat: (-?\d+(?:\.\d+)?), lon: (-?\d+(?:\.\d+)?), tz: '([^']+)' \}/g;
  let m;
  while ((m = re.exec(app)) !== null) {
    chips.push({ id: m[1], en: m[2], ko: m[3], ja: m[4], lat: +m[5], lon: +m[6], tz: m[7] });
  }
  assert.strictEqual(chips.length, fallback.length, '칩 개수와 기본 목록 개수가 다르다');

  chips.forEach((c, i) => {
    const f = fallback[i];
    ['en', 'ko', 'ja'].forEach((lang) => {
      assert.strictEqual(c[lang], f.names[lang], i + '번째 ' + lang + ' 이름');
    });
    assert.strictEqual(c.lat, f.lat, c.id + ' lat');
    assert.strictEqual(c.lon, f.lon, c.id + ' lon');
    assert.strictEqual(c.tz, f.tz, c.id + ' tz');
  });
});

test('추천 칩에 국내 지역(여수·부산)이 남아 있지 않다', () => {
  const fallback = require('../api/cities.js').FALLBACK;
  const names = fallback.map((c) => c.names.ko + '/' + c.names.en).join(',');
  ['여수', '부산', 'Yeosu', 'Busan', 'Kyoto'].forEach((n) => {
    assert.strictEqual(names.indexOf(n) < 0, true, n + ' 가 기본 목록에 남아 있다');
  });
  assert.strictEqual(app.indexOf('여수'), -1);
});

test('유료 결제 UI 가 화면에 없다 (미니멀 화면 유지)', () => {
  ['btnPack', 'packBuy', 'packSave', 'packA4', 'packLock', 'id="sheet"', '$7'].forEach((k) => {
    assert.strictEqual(html.indexOf(k), -1, html.indexOf(k) >= 0 ? k + ' 가 index.html 에 남아 있다' : k);
  });
  ['LEMON_SQUEEZY', 'openPack', 'refreshPackButton', 'savePreview', "t('pack"].forEach((k) => {
    assert.strictEqual(app.indexOf(k), -1, k + ' 가 app.js 에 남아 있다');
  });
  ['pack.kicker', 'pack.price', 'pack.cta'].forEach((k) => {
    I18.LANGS.forEach((lang) => assert.strictEqual(undefined, I18.get(lang, k), lang + ' ' + k));
  });
  assert.strictEqual(css.indexOf('.tool-buy'), -1);
});

test('저장 이미지 워터마크에 사이트 주소가 들어간다', () => {
  assert.ok(app.indexOf('watermarkText') >= 0);
  assert.ok(app.indexOf("'SkyArchive · '") >= 0);
  assert.ok(render.indexOf('sky.watermark') >= 0, 'render.js 가 워터마크 문구를 쓰지 않는다');
  assert.ok(render.indexOf('DATA · OPEN-METEO') >= 0, 'Open-Meteo 표기(CC BY) 가 빠졌다');
});

test('공유 썸네일(og) 메타태그와 1200×630 og.png 가 있다', () => {
  assert.ok(html.indexOf('property="og:image"') >= 0);
  assert.ok(html.indexOf('name="twitter:image"') >= 0);
  assert.ok(/twitter:card"\s+content="summary_large_image"/.test(html));
  const png = fs.readFileSync(path.join(ROOT, 'public/assets/og.png'));
  assert.strictEqual(png.slice(1, 4).toString(), 'PNG');
  assert.strictEqual(png.readUInt32BE(16), 1200, 'og.png 너비');
  assert.strictEqual(png.readUInt32BE(20), 630, 'og.png 높이');
});

test('화면 문구에 IANA 타임존 문자열이 새지 않는다', () => {
  // tz 는 API 요청/주소 파라미터로만 쓰이고, 포스터·카드 문구에는 쓰지 않는다
  assert.strictEqual(render.indexOf('timezone'), -1);
  assert.strictEqual(render.indexOf('Asia/'), -1);
  assert.strictEqual(html.indexOf('Asia/'), -1);
});
