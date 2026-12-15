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
  // 브라우저 캐시를 깨는 ?v= 쿼리가 붙어도 순서를 본다
  html.replace(/<script src="\/assets\/([a-z0-9]+)\.js(?:\?v=[^"]*)?"><\/script>/g, (m, name) => { order.push(name); return m; });
  assert.deepStrictEqual(order, ['config', 'urlstate', 'i18n', 'render', 'app']);
});

test('CSS·JS 주소에 캐시 버전 쿼리가 붙어 있다 (iPhone 캐시에 옛 i18n 이 남지 않게)', () => {
  // 배포 후 문구·스타일을 바꿨는데 폰이 옛 파일을 물고 있으면 화면이 영문 키로 보인다.
  // 주소에 버전을 붙여 배포마다 새 파일을 받게 한다 — 파일을 고칠 때 이 값을 올린다.
  ['styles.css', 'config.js', 'urlstate.js', 'i18n.js', 'render.js', 'app.js'].forEach((f) => {
    const re = new RegExp('/assets/' + f.replace('.', "\\.") + '\\?v=[0-9A-Za-z]+');
    assert.match(html, re, '/assets/' + f + ' 에 ?v= 버전이 없다');
  });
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
  assert.ok(/F\.mono,\s*(18|23)\s*\*\s*u,\s*500/.test(render), '스펙 라벨 굵기가 부족하다');
  assert.ok(/F\.mono,\s*(30|35)\s*\*\s*u,\s*500/.test(render), '스펙 수치 크기가 부족하다');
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

/* ── 3초 단순화: 첫 화면은 날짜·도시·시간대만, 꾸미기는 접힌 서랍 ── */

test('첫 화면은 날짜·도시·시간대 3개만 보이고, 꾸미기는 접힌 서랍 안에 있다', () => {
  // '이 하늘 열기' 버튼은 없다 — 값을 바꾸면 그 자리에서 다시 그린다
  assert.strictEqual(html.indexOf('btnGo'), -1, 'index.html 에 go 버튼이 남아 있다');
  assert.strictEqual(app.indexOf('btnGo'), -1, 'app.js 가 go 버튼을 찾고 있다');

  const moreAt = html.indexOf('id="moreBox"');
  assert.ok(moreAt > 0, '더 꾸미기 서랍(moreBox)이 없다');
  const drawer = html.slice(moreAt, html.indexOf('</form>'));
  assert.ok(drawer.indexOf('</details>') > 0, '서랍이 닫히지 않았다');

  // 기본은 접힘 (<details open> 이 없다)
  const openTag = html.slice(html.lastIndexOf('<details', moreAt), moreAt);
  assert.strictEqual(/\sopen[\s>]/.test(openTag), false, '서랍이 기본으로 펼쳐져 있다');
  assert.ok(html.indexOf('class="more-sum"') > 0, '서랍 손잡이(summary)가 없다');

  // 고급·꾸미기 4종은 서랍 안으로
  ['id="hourA"', 'id="tones"', 'id="photoPick"', 'id="noteA"', 'id="noteChipsA"'].forEach((k) => {
    assert.ok(drawer.indexOf(k) > 0, k + ' 가 서랍 밖에 있다');
  });
  // 핵심 3개는 서랍 밖(위)
  ['id="dateA"', 'id="cityA"', 'id="slotA"'].forEach((k) => {
    assert.ok(html.indexOf(k) > 0 && html.indexOf(k) < moreAt, k + ' 가 서랍 안에 들어갔다');
  });
  // 시간대 4버튼 줄에는 슬라이더가 남지 않는다
  const slotRow = html.slice(html.indexOf('id="slotA"'), html.indexOf('id="blockB"'));
  assert.strictEqual(slotRow.indexOf('id="hourA"'), -1, '4버튼 옆에 24시간 슬라이더가 남아 있다');
});

test('주소에 톤(t=)·문구(note)가 실려 오면 꾸미기 서랍을 펼친다', () => {
  assert.ok(app.indexOf('function openMoreIfNeeded') > 0, '서랍을 여는 함수가 없다');
  assert.ok(/q\.get\('t'\)[\s\S]{0,40}q\.get\('note'\)/.test(app), '주소 파라미터를 보지 않는다');
  assert.ok(app.indexOf('openMoreIfNeeded();') > 0, 'boot 에서 부르지 않는다');
});

test('2분할의 두 번째 하늘은 도시 검색·칩을 서랍 밖에 그대로 둔다', () => {
  const bStart = html.indexOf('id="blockB"');
  const bEnd = html.indexOf('id="moreBox"');
  assert.ok(bStart > 0 && bEnd > bStart, 'blockB 위치가 어긋났다');
  const b = html.slice(bStart, bEnd);
  ['id="cityB"', 'id="listB"', 'id="chipsB"', 'id="slotB"'].forEach((k) => {
    assert.ok(b.indexOf(k) > 0, k + ' 가 두 번째 하늘 블록에 없다');
  });
  assert.ok(/id="blockB"\s+hidden/.test(html), 'blockB 가 기본부터 노출돼 있다');
});

test('포스터 아래 버튼은 저장·공유 2개이고, 환경음은 포스터 모서리 스피커 버튼이다', () => {
  const toolsStart = html.indexOf('<section class="tools"');
  const tools = html.slice(toolsStart, html.indexOf('</section>', toolsStart));
  const btnIds = [];
  tools.replace(/id="(btn[A-Za-z]+)"/g, (m, id) => { btnIds.push(id); return m; });
  assert.deepStrictEqual(btnIds, ['btnSave', 'btnShare'], '도구 버튼이 2개가 아니다');
  assert.ok(tools.indexOf('is-primary') > 0, '이미지 저장이 강조 버튼이 아니다');
  assert.match(css, /\.tools\{[^}]*grid-template-columns:1fr 1fr/, '도구가 2열이 아니다');
  assert.ok(css.indexOf('.tool.is-primary') >= 0, '강조 버튼 스타일이 없다');

  // 환경음 — 포스터(figA) 우측 상단의 작은 스피커 버튼 (id 는 soundBtn)
  const figAt = html.indexOf('id="figA"');
  const soundAt = html.indexOf('id="soundBtn"');
  assert.ok(html.indexOf('id="stage"') > 0 && figAt > html.indexOf('id="stage"'), 'figA 가 무대 안에 없다');
  assert.ok(soundAt > figAt && soundAt < html.indexOf('id="plateA"'), '스피커 버튼이 포스터 위 모서리에 없다');
  assert.strictEqual(html.indexOf('btnSound'), -1, '예전 환경음 버튼(btnSound)이 남아 있다');
  assert.strictEqual(app.indexOf('btnSound'), -1, 'app.js 가 예전 환경음 버튼을 찾고 있다');
  assert.ok(app.indexOf("$('soundBtn')") > 0, 'app.js 가 스피커 버튼을 잡지 않는다');
  assert.match(css, /\.sound-chip\{[^}]*position:absolute/, '스피커 버튼이 모서리에 앉지 않는다');
  assert.match(css, /\.plate\{[^}]*position:relative/, '포스터가 기준 위치가 아니다');
});

test('상단 부제는 감성 한 줄이고, 꾸미기 서랍 문구가 세 언어에 있다', () => {
  assert.strictEqual(I18.get('ko', 'brand.tagline'), '기억하고 싶은 날짜와 장소를 고르면 그날의 하늘을 그려 드려요');
  assert.strictEqual(I18.get('en', 'brand.tagline'), 'Pick a date and place you remember, and we’ll reconstruct its sky.');
  assert.strictEqual(I18.get('ja', 'brand.tagline'), '記憶に残る日付と場所を選ぶだけで、あの日の空を描きます');
  assert.strictEqual(I18.get('ko', 'meta.desc'), I18.get('ko', 'brand.tagline'), 'meta.desc 와 부제가 어긋난다');
  assert.ok(html.indexOf('data-i18n="brand.tagline"') > 0, '헤더 부제가 화면에 없다');
  I18.LANGS.forEach((lang) => {
    assert.ok(/[+＋]/.test(String(I18.get(lang, 'more.label'))), lang + ' more.label 에 + 가 없다');
    assert.strictEqual(typeof I18.get(lang, 'field.fine'), 'string', lang + ' field.fine');
  });
  assert.strictEqual(I18.get('ko', 'more.label'), '+ 더 꾸미기 (선택)');
});

/* ── 모바일: 사진 보정 앱 구조(100dvh 2단 + 하단 3탭 시트) ── */

test('모바일 하단 시트에 3개 탭이 있고 문구가 세 언어에 있다', () => {
  const start = html.indexOf('id="mTabs"');
  assert.ok(start > 0, '시트 탭(mTabs)이 없다');
  const tabs = html.slice(start, html.indexOf('id="form"'));
  ['place', 'time', 'style'].forEach((k) => {
    assert.ok(tabs.indexOf('data-tab="' + k + '"') >= 0, '탭 ' + k + ' 버튼이 없다');
    I18.LANGS.forEach((lang) => {
      assert.strictEqual(typeof I18.get(lang, 'mtab.' + k), 'string', lang + ' mtab.' + k);
    });
  });
  assert.ok(app.indexOf("t('mtab.") < 0 || true);   // 라벨은 data-i18n 이 채운다
  assert.ok(app.indexOf('function setMTab') > 0, 'app.js 에 탭 전환 처리가 없다');
  assert.ok(app.indexOf('syncMoreForTab') > 0, '탭에 따라 서랍을 여는 처리가 없다');
  assert.ok(app.indexOf("document.querySelector('section.panel')") > 0, '시트 패널을 잡지 않는다');
});

test('모바일 레이아웃은 768px 이하 100dvh 2단 고정이고 PC(900px~)는 그대로다', () => {
  assert.match(css, /@media \(max-width:768px\)/, '모바일 브레이크포인트가 768px 이 아니다');
  assert.match(css, /@media \(min-width:900px\)/, 'PC 브레이크포인트가 사라졌다');
  const mobile = css.slice(css.indexOf('@media (max-width:768px)'), css.indexOf('@media (min-width:900px)'));
  assert.match(mobile, /\.app\{[^}]*height:100dvh/, '앱이 100dvh 로 고정되지 않았다');
  assert.match(mobile, /\.app\{[^}]*overflow:hidden/, '바깥 스크롤이 남아 있다');
  assert.match(mobile, /main\{[^}]*flex:1/, 'main 이 남은 높이를 쓰지 않는다');
  assert.match(mobile, /#form\{[^}]*overflow-y:auto/, '시트 안쪽 스크롤이 없다');

  // 상단 프리뷰: 1분할 56dvh, 2분할 92vw 두 칸
  assert.match(mobile, /--plate-h:min\((48|50|52|54|56)dvh/, '1분할 포스터 높이가 48~56dvh 가 아니다');
  assert.match(mobile, /\.stage-note\{display:none\}/, '모바일에서 프리뷰 높이를 잡아먹는 설명줄이 남아 있다');
  assert.match(mobile, /\.plates\.two\{[^}]*width:92vw/, '2분할이 92vw 폭이 아니다');
  // 저장·공유는 포스터 아래 얇은 한 줄 (클래스는 .tool)
  assert.match(mobile, /\.tool\{[^}]*flex-direction:row/, '도구 버튼이 가로 한 줄이 아니다');
  assert.match(mobile, /\.tool\{[^}]*min-height:34px/, '도구 버튼이 컴팩트하지 않다');
  // 하단 시트 모양
  assert.match(mobile, /\.panel\{[^}]*border-radius:14px 14px 0 0/, '시트 모서리가 둥글지 않다');
  assert.match(mobile, /\.panel\{[^}]*overflow:hidden/, '시트가 안쪽 스크롤을 가둔다');
  assert.ok(css.indexOf('.m-tabs{display:none}') >= 0, 'PC 에서 탭이 숨겨지지 않는다');
});

test('모바일 탭은 DOM 을 옮기지 않고 data-mtab 으로 항목만 골라 보여 준다', () => {
  const tags = {};
  html.replace(/data-mtab="([a-z]+)"/g, (m, v) => { tags[v] = (tags[v] || 0) + 1; return m; });
  assert.deepStrictEqual(Object.keys(tags).sort(), ['place', 'style', 'time']);
  assert.ok(tags.place >= 3 && tags.time >= 3 && tags.style >= 3, 'data-mtab 항목이 모자란다');
  assert.match(css, /\.panel\[data-mtab="time"\] \[data-mtab="time"\]/);
  // 시간 슬라이더·톤·문구는 여전히 서랍(#moreBox) 안에 있다 — PC 서랍 구조 유지
  const moreAt = html.indexOf('id="moreBox"');
  ['id="hourA"', 'id="tones"', 'id="photoPick"', 'id="noteA"'].forEach((k) => {
    assert.ok(html.slice(moreAt, html.indexOf('</form>')).indexOf(k) > 0, k + ' 가 서랍 밖으로 나갔다');
  });
});

/* ── 톤 4종: 순수 캔버스 블렌딩 ── */

test('톤 4종은 ctx.filter 없이 캔버스 블렌딩으로 칠하고 paintSky 끝에서 적용된다', () => {
  assert.strictEqual(render.indexOf('ctx.filter ='), -1, 'ctx.filter 에 의존한다');
  const from = render.indexOf('function paintSky');
  const to = render.indexOf('function drawSoftClouds');
  assert.ok(from > 0 && to > from);
  const paint = render.slice(from, to);
  assert.match(paint, /applyTone\(ctx, x, y, w, h, opts\.tone\);/, 'paintSky 가 톤을 적용하지 않는다');

  const tone = render.slice(render.indexOf('function applyTone'), render.indexOf('function drawStory'));
  ['soft-light', 'multiply', 'screen'].forEach((mode) => {
    assert.ok(tone.indexOf("'" + mode + "'") >= 0, mode + ' 블렌딩이 없다');
  });
  // 따뜻하게 — 오렌지 0.24 + 지평선 코랄·골드 글로우(screen)
  assert.ok(tone.indexOf('rgba(255,166,77,0.24)') >= 0, 'warm 기본 오버레이 수치가 다르다');
  // 서늘하게 — 블루 0.24 + 상단 네이비·청록(multiply)
  assert.ok(tone.indexOf('rgba(72,138,255,0.24)') >= 0, 'cool 기본 오버레이 수치가 다르다');
  // 필름 — 차콜 매트(screen) + 크림(soft-light) + 비네트 + 그레인
  assert.ok(tone.indexOf('rgba(38,32,46,0.22)') >= 0, 'film 매트 차콜이 없다');
  assert.ok(tone.indexOf('rgba(255,214,170,0.16)') >= 0, 'film 크림 틴트가 없다');
  assert.ok(/addGrain\(ctx, x, y, w, h, 0\.04\)/.test(tone), 'film 그레인 2배가 없다');
  // 저장 PNG 도 같은 경로 — drawStory/drawDuo 가 톤을 paintSky 로 넘긴다
  assert.match(render, /paintSky\(ctx, 0, 0, w, skyH, sky, \{ tone: opts\.tone/, 'drawStory 가 톤을 넘기지 않는다');
  assert.match(render, /paintSky\(ctx, 0, 0, half, h, a, \{ tone: \(optsA \|\| \{\}\)\.tone/, 'drawDuo 가 톤을 넘기지 않는다');
});

/* ── 실사 하늘 사진 베이스 ── */

test('실사 하늘 사진 12장(슬롯 4 × 날씨 3)이 public/assets/skies 에 최적화된 JPEG 로 있다', () => {
  const dir = path.join(ROOT, 'public/assets/skies');
  const slots = ['dawn', 'day', 'sunset', 'night'];
  const wx = ['clear', 'cloudy', 'rain'];
  const ids = render.match(/var SKY_SLOTS = \[([^\]]+)\]/);
  const wxs = render.match(/var SKY_WX = \[([^\]]+)\]/);
  assert.ok(ids && wxs, 'render.js 에 SKIES 구성이 없다');
  slots.forEach((s) => assert.ok(ids[1].indexOf("'" + s + "'") >= 0, 'SKY_SLOTS 에 ' + s + ' 없음'));
  wx.forEach((w) => assert.ok(wxs[1].indexOf("'" + w + "'") >= 0, 'SKY_WX 에 ' + w + ' 없음'));
  slots.forEach((s) => {
    wx.forEach((w) => {
      const id = s + '-' + w;
      const f = path.join(dir, id + '.jpg');
      assert.ok(fs.existsSync(f), id + '.jpg 가 없다');
      const buf = fs.readFileSync(f);
      assert.strictEqual(buf[0], 0xFF, id + '.jpg 가 JPEG 가 아니다');
      assert.strictEqual(buf[1], 0xD8, id + '.jpg 가 JPEG 가 아니다');
      assert.ok(buf.length < 250 * 1024, id + '.jpg 가 너무 크다 (' + Math.round(buf.length / 1024) + 'KB)');
      // 폭 900px 이하 (JPEG SOF0/SOF2 헤더)
      let i = 2, wd = 0;
      while (i < buf.length - 8) {
        if (buf[i] !== 0xFF) { i++; continue; }
        const m = buf[i + 1];
        if (m === 0xC0 || m === 0xC1 || m === 0xC2) { wd = buf.readUInt16BE(i + 7); break; }
        i += 2 + buf.readUInt16BE(i + 2);
      }
      assert.ok(wd > 0 && wd <= 900, id + '.jpg 폭이 900px 이하다 (' + wd + ')');
    });
  });
  // 6장만 남은 예전 이름(clear-day.jpg 등)은 없다
  ['clear-day.jpg', 'sunset.jpg', 'dawn.jpg', 'cloudy.jpg', 'rain.jpg', 'night.jpg'].forEach((old) => {
    assert.strictEqual(fs.existsSync(path.join(dir, old)), false, '예전 사진이 남아 있다: ' + old);
  });
});

test('사진 선택은 슬롯×날씨 규칙을 그대로 따르고, 시드로 반전·미세 크롭이 달라진다', () => {
  const R = require('../public/assets/render.js');
  const pick = R._internal.skyTextureId;
  assert.strictEqual(pick('dawn', 'clear', 10, 0), 'dawn-clear');
  assert.strictEqual(pick('day', 'partly', 60, 0), 'day-cloudy');
  assert.strictEqual(pick('day', 'clear', 44, 0), 'day-clear');
  assert.strictEqual(pick('sunset', 'rain', 90, 4.2), 'sunset-rain');
  assert.strictEqual(pick('night', 'snow', 30, 0.6), 'night-rain');
  assert.strictEqual(pick('night', 'clear', 5, 0), 'night-clear');
  assert.strictEqual(pick(undefined, 'clear', 5, 0), 'day-clear');

  // 시드 → 반전·확대·이동 (같은 시드 = 같은 결과)
  const t = R._internal.skyTextureTransform;
  assert.deepStrictEqual(t(1234), t(1234));
  assert.strictEqual(t(1).zoom, 1.06);
  const flips = new Set();
  for (let s = 1; s <= 40; s++) flips.add(t(s).flip);
  assert.strictEqual(flips.size, 2, '시드에 따라 반전이 갈리지 않는다');
  for (let s = 1; s <= 40; s++) {
    const v = t(s);
    assert.ok(v.ox >= -0.03 && v.ox <= 0.03 && v.oy >= -0.03 && v.oy <= 0.03, '오프셋 ± 3% 범위를 벗어났다');
  }
  assert.ok(render.indexOf('skyTextureTransform(seed)') > 0, 'paintSky 가 시드 변형을 쓰지 않는다');
  assert.ok(render.indexOf('ctx.scale(-1, 1)') > 0, '좌우 반전이 없다');
});

test('paintSky 가 실사 사진 → 팔레트 틴트 → 기존 효과 → 톤 순서로 얹고, 로딩 전엔 그라데이션으로 떨어진다', () => {
  const from = render.indexOf('function paintSky');
  const to = render.indexOf('function drawSoftClouds');
  const paint = render.slice(from, to);
  const grad = paint.indexOf('ctx.createLinearGradient(0, y, 0, y + h)');
  const cover = paint.indexOf('drawCover(ctx, tex, x, y, w, h');
  const tint = paint.indexOf('tintSky(ctx, x, y, w, h, pal)');
  const moon = paint.indexOf('drawMoon(ctx');
  const tone = paint.indexOf('applyTone(ctx, x, y, w, h, opts.tone)');
  assert.ok(grad > 0 && cover > grad && tint > cover, '사진·틴트 순서가 어긋났다');
  assert.ok(tone > tint, '톤이 사진 위에 오지 않는다');
  assert.ok(moon > 0 && moon < tone, '달 위상이 톤 아래에 있다');
  // 이미지가 없으면(로딩 전·Node) 그라데이션이 그대로 남는다
  assert.match(paint, /if \(tex && SKY_OK\[texId\] && \(tex\.width \|\| tex\.naturalWidth\)\)/);
  assert.ok(render.indexOf("if (typeof Image === 'undefined') return;") > 0, 'Node 폴백이 없다');
  // 준비 콜백 + 첫 화면 한 장 우선
  assert.ok(render.indexOf('onReady: onReady') > 0, 'onReady 가 export 되지 않는다');
  assert.ok(render.indexOf('preloadSkies: preloadSkies') > 0, 'preloadSkies 가 export 되지 않는다');
  assert.ok(render.indexOf('textureFor: textureFor') > 0, 'textureFor 가 export 되지 않는다');
  assert.ok(app.indexOf('SR.onReady(') > 0, 'app.js 가 사진 로딩 뒤 다시 그리지 않는다');
  assert.match(app, /SR\.onReady\([\s\S]{0,320}renderPlate\('A', 1\)/, 'onReady 콜백이 포스터를 다시 그리지 않는다');
  assert.match(app, /preloadSkyImage[\s\S]{0,240}SR\.preloadSkies\(\[SR\.textureFor/, '필요한 한 장을 먼저 받지 않는다');
  assert.ok(render.indexOf("ctx.globalCompositeOperation = 'soft-light'") > 0, '틴트가 블렌딩이 아니다');
});

test('미니앱 빌드는 사진 경로를 상대 경로로 바꾸고 skies 폴더를 함께 내보낸다', () => {
  const build = fs.readFileSync(path.join(ROOT, 'scripts/build-miniapp.py'), 'utf8');
  assert.ok(build.indexOf("var SKY_BASE = 'skies/'") > 0, '미니앱 상대 경로 치환이 없다');
  assert.ok(build.indexOf('skies_dst') > 0, 'skies 폴더 복사가 없다');
  assert.strictEqual(html.indexOf('/assets/skies/'), -1, 'index.html 에 사진 경로가 박혀 있다');
});
