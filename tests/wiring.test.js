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

test('카드(무대)와 도구 버튼이 한 칼럼에 묶여 겹치지 않는 구조다', () => {
  // 2분할에서 카드가 커져도 .tools 버튼을 덮지 않도록 stage 와 tools 가 .left-col 안에 있다
  const leftStart = html.indexOf('<div class="left-col">');
  const stageAt = html.indexOf('id="stage"');
  const toolsAt = html.indexOf('class="tools"');
  const panelAt = html.indexOf('<section class="panel">');
  assert.ok(leftStart > 0, '.left-col 이 없다');
  assert.ok(leftStart < stageAt && stageAt < toolsAt, 'stage·tools 가 .left-col 순서가 아니다');
  assert.ok(toolsAt < panelAt, '.tools 가 .left-col 밖에 있다');
  assert.ok(html.slice(leftStart, panelAt).lastIndexOf('</div>') > 0, '.left-col 닫는 태그가 없다');

  assert.match(css, /\.left-col\{[^}]*flex-direction:column/, '.left-col 이 세로 흐름이 아니다');
  // sticky 였을 때 카드가 스크롤 중 버튼 위로 올라탔다 — 데스크톱에서 sticky 를 다시 쓰지 않는다
  const desktop = css.slice(css.indexOf('@media (min-width:900px)'));
  assert.strictEqual(/\.stage\{[^}]*position:sticky/.test(desktop), false, '데스크톱에서 .stage 가 다시 sticky 다');
});

test('PC에서 포스터 글씨가 뭉개지지 않게 스무딩·최소 글자 크기를 갖춘다', () => {
  assert.match(css, /image-rendering:auto/, '.plate-canvas 에 image-rendering 이 없다');
  assert.ok(css.indexOf('text-rendering:optimizeLegibility') >= 0, '본문 text-rendering 이 빠졌다');
  assert.ok(render.indexOf('imageSmoothingEnabled = true') >= 0, 'render.js 스무딩 설정이 빠졌다');
  assert.ok(render.indexOf("imageSmoothingQuality = 'high'") >= 0, 'render.js 스무딩 품질 설정이 빠졌다');
  assert.ok(app.indexOf('SR.prepareCtx') >= 0, 'app.js 가 스무딩 준비를 부르지 않는다');
  // 하단 작은 모노 글씨가 다시 작아지지 않게 (1080px 기준 크기·굵기 500)
  assert.ok(render.indexOf('var provSize = 20 * u') >= 0, '출처 글씨가 너무 작다');
  assert.ok(render.indexOf('var wmSize = 19 * u') >= 0, '워터마크 글씨가 너무 작다');
  assert.ok(render.indexOf('F.mono, 18 * u, 500') >= 0, '스펙 라벨 굵기가 부족하다');
  assert.ok(render.indexOf('F.mono, 30 * u, 500') >= 0, '스펙 수치 크기가 부족하다');
});

test('화면 캔버스는 표시 크기×DPR 로 그리고, 저장은 1080×1920 오프스크린으로 한다', () => {
  assert.ok(app.indexOf('devicePixelRatio') >= 0, 'DPR 을 쓰지 않는다');
  assert.ok(app.indexOf('cvs.clientWidth') >= 0, '표시 크기를 읽지 않는다');
  assert.ok(/setTransform\(W \/ 1080/.test(app), '논리 좌표 1080 기준 스케일이 없다');
  assert.ok(app.indexOf('var target = exportCanvas(1)') >= 0, '저장 캔버스가 화면 캔버스를 재사용한다');
  assert.strictEqual(app.indexOf("($('plateA')) : exportCanvas(1)"), -1, '화면 캔버스를 저장에 쓰고 있다');
  assert.ok(app.indexOf("window.addEventListener('resize', onResize)") >= 0, '창 크기 변경 대응이 없다');
});

test('포스터 문구 예시 칩이 입력창 아래에 있고, 세 언어 문구가 모두 있다', () => {
  assert.ok(html.indexOf('id="noteChipsA"') >= 0, 'noteA 예시 칩이 없다');
  assert.ok(html.indexOf('id="noteChipsB"') >= 0, 'noteB 예시 칩이 없다');
  assert.ok(app.indexOf('buildNoteChips') >= 0, 'app.js 가 칩을 만들지 않는다');
  assert.ok(app.indexOf('function applyNoteChip') >= 0, '칩 클릭 처리기가 없다');
  assert.ok(/applyNoteChip[\s\S]{0,400}renderPlate\(which, 1\)/.test(app.slice(app.indexOf('function applyNoteChip'))), '칩을 누르면 다시 그리지 않는다');
  ['born', 'met', 'wed', 'trip'].forEach((k) => {
    I18.LANGS.forEach((lang) => {
      assert.strictEqual(typeof I18.get(lang, 'notechip.' + k), 'string', lang + ' notechip.' + k);
      assert.strictEqual(typeof I18.get(lang, 'notechip.' + k + 'Text'), 'string', lang + ' notechip.' + k + 'Text');
    });
  });
  // 포스터 문구 라벨·플레이스홀더 (KO/EN/JA)
  assert.strictEqual(I18.get('ko', 'field.note'), '포스터에 새길 한 줄');
  assert.strictEqual(I18.get('en', 'field.note'), 'Title on Poster');
  assert.strictEqual(I18.get('ja', 'field.note'), 'ポスターに刻む一言');
  assert.strictEqual(I18.get('ko', 'placeholder.note'), '예: 지우가 태어난 날');
  assert.strictEqual(I18.get('ko', 'placeholder.noteB'), '예: 같은 날, 다른 하늘 아래 우리');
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
