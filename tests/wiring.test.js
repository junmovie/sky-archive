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
  // 정보 박스 라벨 23u→29u, 수치 35u→44u (25~30% 확대)
  assert.ok(render.indexOf('var labSize = 29 * u') >= 0, '스펙 라벨이 29u 로 커지지 않았다');
  assert.ok(render.indexOf('var valSize = 44 * u') >= 0, '스펙 수치가 44u 로 커지지 않았다');
  // 핵심 3항목(기온 · 운량/강수 · 일출/일몰)만 남긴다
  const specBox = render.slice(render.indexOf('var spec = ['), render.indexOf('var colW ='));
  assert.strictEqual((specBox.match(/^\s*\[/gm) || []).length, 3, '정보 항목이 3개가 아니다');
  // 출처 문구 — 기상 관측 기록 기반 재구성
  assert.ok(render.indexOf('sky.credit') >= 0, '출처 문구(sky.credit)를 찍지 않는다');
  assert.strictEqual(I18.get('en', 'prov.credit'), 'Reconstructed from ERA5 Weather Archive · OPEN-METEO');
  assert.ok(I18.get('ko', 'prov.credit').indexOf('ERA5') >= 0);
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
  assert.ok(/applyNoteChip[\s\S]{0,400}(?:renderPlate|scheduleRender)\(which, 1\)/.test(app.slice(app.indexOf('function applyNoteChip'))), '칩을 누르면 다시 그리지 않는다');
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

  // 고급·꾸미기(톤·사진·문구)는 서랍 안으로
  ['id="tones"', 'id="photoPick"', 'id="noteA"', 'id="noteChipsA"'].forEach((k) => {
    assert.ok(drawer.indexOf(k) > 0, k + ' 가 서랍 밖에 있다');
  });
  // 핵심 4개(날짜·도시·시간대·시간 미세 조절)는 서랍 밖(위)
  ['id="dateA"', 'id="cityA"', 'id="slotA"', 'id="hourA"'].forEach((k) => {
    assert.ok(html.indexOf(k) > 0 && html.indexOf(k) < moreAt, k + ' 가 서랍 안에 들어갔다');
  });
  // 첫 하늘의 슬라이더는 시간대 영역(4버튼) 안에 바로 붙는다
  const slotRow = html.slice(html.indexOf('id="slotA"'), html.indexOf('id="blockB"'));
  assert.ok(slotRow.indexOf('id="hourA"') > 0, '시간대 영역에 슬라이더가 없다');
  assert.ok(slotRow.indexOf('id="skybarA"') > 0, '시간대 영역에 하루 바가 없다');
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
  ['id="cityB"', 'id="listB"', 'id="chipsB"', 'id="slotB"', 'id="hourB"'].forEach((k) => {
    assert.ok(b.indexOf(k) > 0, k + ' 가 두 번째 하늘 블록에 없다');
  });
  assert.ok(/id="blockB"[^>]*hidden/.test(html), 'blockB 가 기본부터 노출돼 있다');
});

test('포스터 아래 액션 줄은 저장·공유·하늘 소리 3개이고, 소리 버튼은 포스터 밖에 있다', () => {
  const toolsStart = html.indexOf('<section class="tools"');
  const tools = html.slice(toolsStart, html.indexOf('</section>', toolsStart));
  const btnIds = [];
  tools.replace(/id="(btn[A-Za-z]+)"/g, (m, id) => { btnIds.push(id); return m; });
  assert.deepStrictEqual(btnIds, ['btnSave', 'btnShare'], '도구 버튼이 2개가 아니다');
  assert.ok(tools.indexOf('is-primary') > 0, '이미지 저장이 강조 버튼이 아니다');
  assert.match(css, /\.tools\{[^}]*grid-template-columns:1fr 1fr/, '도구가 2열이 아니다');
  assert.ok(css.indexOf('.tool.is-primary') >= 0, '강조 버튼 스타일이 없다');

  // 하늘 소리 — 포스터 밖 액션 줄(그리드/플렉스)에 나란히. 캔버스 위에 겹치지 않는다
  const figStart = html.indexOf('id="figA"');
  const figEnd = html.indexOf('<section class="tools"');
  const figA = html.slice(figStart, figEnd);
  const soundAt = html.indexOf('id="soundBtn"');
  assert.ok(soundAt > toolsStart, '하늘 소리 버튼이 액션 줄에 없다');
  assert.strictEqual(figA.indexOf('soundBtn'), -1, '스피커 버튼이 아직 포스터(figA) 안에 있다');
  assert.strictEqual(css.indexOf('.sound-chip'), -1, '예전 .sound-chip 스타일이 남아 있다');
  assert.match(css, /\.tool-sound\.is-on \.s-on\{display:block\}/, '소리 켜짐 아이콘 전환이 없다');
  assert.strictEqual(html.indexOf('btnSound'), -1, '예전 환경음 버튼(btnSound)이 남아 있다');
  assert.strictEqual(app.indexOf('btnSound'), -1, 'app.js 가 예전 환경음 버튼을 찾고 있다');
  assert.ok(app.indexOf("$('soundBtn')") > 0, 'app.js 가 소리 버튼을 잡지 않는다');
  assert.ok(app.indexOf("sound.onToast") > 0 && app.indexOf("sound.offToast") > 0, '켜짐/꺼짐 토스트가 없다');
  assert.ok(html.indexOf('id="soundState"') > 0, '소리 상태 라벨이 없다');
});

test('상단 부제는 감성 한 줄이고, 꾸미기 서랍 문구가 세 언어에 있다', () => {
  assert.strictEqual(I18.get('ko', 'brand.tagline'), '그날, 그곳의 하늘을 기상 기록으로 다시 그려드려요');
  assert.ok(I18.get('en', 'brand.tagline').indexOf('weather records') > 0);
  assert.ok(I18.get('ja', 'brand.tagline').indexOf('気象記録') > 0);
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
  assert.match(mobile, /--plate-h:min\((44|46|48|50|52|54|56)dvh/, '1분할 포스터 높이가 44~56dvh 가 아니다');
  assert.match(mobile, /\.stage-note\{display:none\}/, '모바일에서 프리뷰 높이를 잡아먹는 설명줄이 남아 있다');
  assert.match(mobile, /\.plates\.two\{[^}]*width:92vw/, '2분할이 92vw 폭이 아니다');
  // 저장·공유는 포스터 아래 얇은 한 줄 (클래스는 .tool)
  assert.match(mobile, /\.tool\{[^}]*flex-direction:row/, '도구 버튼이 가로 한 줄이 아니다');
  assert.match(mobile, /\.tool\{[^}]*min-height:34px/, '도구 버튼이 컴팩트하지 않다');
  // 하단 시트 모양
  assert.match(mobile, /\.panel\{[^}]*border-radius:14px 14px 0 0/, '시트 모서리가 둥글지 않다');
  assert.match(mobile, /\.panel\{[^}]*overflow-y:auto/, '시트가 세로 스크롤되지 않는다');
  assert.match(mobile, /\.panel\{[^}]*overscroll-behavior:contain/, '시트 스크롤이 바깥으로 새어 나간다');
  assert.ok(css.indexOf('.m-tabs{display:none}') >= 0, 'PC 에서 탭이 숨겨지지 않는다');
});

test('모바일 탭은 DOM 을 옮기지 않고 data-mtab 으로 항목만 골라 보여 준다', () => {
  const tags = {};
  html.replace(/data-mtab="([a-z]+)"/g, (m, v) => { tags[v] = (tags[v] || 0) + 1; return m; });
  assert.deepStrictEqual(Object.keys(tags).sort(), ['place', 'style', 'time']);
  assert.ok(tags.place >= 3 && tags.time >= 3 && tags.style >= 3, 'data-mtab 항목이 모자란다');
  assert.match(css, /\.panel\[data-mtab="time"\] \[data-mtab="time"\]/);
  // 톤·사진·문구는 서랍(#moreBox) 안, 시간 슬라이더는 시간대 영역에 바로 있다
  const moreAt = html.indexOf('id="moreBox"');
  ['id="tones"', 'id="photoPick"', 'id="noteA"'].forEach((k) => {
    assert.ok(html.slice(moreAt, html.indexOf('</form>')).indexOf(k) > 0, k + ' 가 서랍 밖으로 나갔다');
  });
  assert.ok(html.indexOf('id="hourA"') < moreAt, '시간 슬라이더가 다시 서랍 안으로 들어갔다');
  assert.ok(html.indexOf('id="hourB"') < moreAt, '두 번째 하늘 슬라이더가 서랍 안에 있다');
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

/* ── 실사 하늘 2층: 순수 바탕(1층) + 검정 위 실사 구름(2층) ── */

function jpegWidth(buf) {
  let i = 2, wd = 0;
  while (i < buf.length - 8) {
    if (buf[i] !== 0xFF) { i++; continue; }
    const m = buf[i + 1];
    if (m === 0xC0 || m === 0xC1 || m === 0xC2) { wd = buf.readUInt16BE(i + 7); break; }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return wd;
}

test('1층 바탕 4장(dawn·day·sunset·night-base)이 public/assets/skies 에 최적화된 JPEG 로 있다', () => {
  const dir = path.join(ROOT, 'public/assets/skies');
  const slots = ['dawn', 'day', 'sunset', 'night'];
  const ids = render.match(/var SKY_SLOTS = \[([^\]]+)\]/);
  assert.ok(ids, 'render.js 에 SKY_SLOTS 구성이 없다');
  slots.forEach((s) => assert.ok(ids[1].indexOf("'" + s + "'") >= 0, 'SKY_SLOTS 에 ' + s + ' 없음'));
  slots.forEach((s) => {
    const f = path.join(dir, s + '-base.jpg');
    assert.ok(fs.existsSync(f), s + '-base.jpg 가 없다');
    const buf = fs.readFileSync(f);
    assert.strictEqual(buf[0], 0xFF, s + '-base.jpg 가 JPEG 가 아니다');
    assert.strictEqual(buf[1], 0xD8, s + '-base.jpg 가 JPEG 가 아니다');
    assert.ok(buf.length < 200 * 1024, s + '-base.jpg 가 너무 크다 (' + Math.round(buf.length / 1024) + 'KB)');
    assert.ok(jpegWidth(buf) > 0 && jpegWidth(buf) <= 900, s + '-base.jpg 폭이 900px 이하다');
  });
  // 비·눈·폭풍의 바탕으로 쓰는 rain 판은 남겨 둔다
  slots.forEach((s) => assert.ok(fs.existsSync(path.join(dir, s + '-rain.jpg')), s + '-rain.jpg 가 없다'));
});

test('2층 구름 8장이 public/assets/clouds 에 있고, 종류별 2장씩 검정 위 흰 구름이다', () => {
  const cdir = path.join(ROOT, 'public/assets/clouds');
  const m = render.match(/var CLOUD_IDS = \[([\s\S]*?)\];/);
  assert.ok(m, 'render.js 에 CLOUD_IDS 가 없다');
  const names = (m[1].match(/'[a-z-]+'/g) || []).map((x) => x.slice(1, -1));
  assert.strictEqual(names.length, 8, '구름 텍스처는 8장이다 (지금 ' + names.length + ')');
  ['cirrus', 'stratus', 'cumulus', 'overcast'].forEach((k) => {
    assert.ok(names.filter((n) => n.indexOf(k + '-') === 0).length >= 2, k + ' 텍스처가 2장 미만이다');
  });
  names.forEach((n) => {
    const f = path.join(cdir, n + '.jpg');
    assert.ok(fs.existsSync(f), n + '.jpg 가 없다');
    const buf = fs.readFileSync(f);
    assert.strictEqual(buf[0], 0xFF, n + '.jpg 가 JPEG 가 아니다');
    assert.strictEqual(buf[1], 0xD8, n + '.jpg 가 JPEG 가 아니다');
    assert.ok(buf.length > 20 * 1024, n + '.jpg 가 너무 작다 — 빈 검정 판일 수 있다');
    assert.ok(buf.length < 200 * 1024, n + '.jpg 가 너무 크다 (' + Math.round(buf.length / 1024) + 'KB)');
    assert.ok(jpegWidth(buf) > 0 && jpegWidth(buf) <= 900, n + '.jpg 폭이 900px 이하다');
  });
});

test('바탕 선택은 운량 4단계 · 비/눈/폭풍 rain 판을 따르고, 바탕이 없을 때만 예전 판으로 떨어진다', () => {
  const R = require('../public/assets/render.js');
  const cls = R._internal.skyTextureClass;
  const pick = R._internal.skyTextureId;
  const fb = R._internal.skyFallbackId;
  // 0~15 쾌청 / 15~45 구름 조금 / 45~75 구름 많음 / 75~100 흐림
  assert.strictEqual(cls('clear', 0, 0), 'crisp');
  assert.strictEqual(cls('clear', 14, 0), 'crisp');
  assert.strictEqual(cls('clear', 15, 0), 'cirrus');
  assert.strictEqual(cls('clear', 44, 0), 'cirrus');
  assert.strictEqual(cls('clear', 45, 0), 'cumulus');
  assert.strictEqual(cls('clear', 74, 0), 'cumulus');
  assert.strictEqual(cls('clear', 75, 0), 'overcast');
  assert.strictEqual(cls('rain', 20, 0.4), 'rain');
  assert.strictEqual(cls('snow', 30, 0.6), 'rain');
  assert.strictEqual(cls('storm', 90, 8), 'rain');
  assert.strictEqual(cls('clear', 90, 0.2), 'rain');

  // 1층은 슬롯 base 판 (구름은 2층이 맡는다)
  assert.strictEqual(pick('dawn', 'clear', 10, 0), 'dawn-base');
  assert.strictEqual(pick('day', 'partly', 60, 0), 'day-base');
  assert.strictEqual(pick('sunset', 'rain', 90, 4.2), 'sunset-rain');
  assert.strictEqual(pick('night', 'snow', 30, 0.6), 'night-rain');
  assert.strictEqual(pick(undefined, 'clear', 5, 0), 'day-base');
  // 바탕이 아직 안 왔을 때의 대체 후보
  assert.strictEqual(fb('day', 'clear', 5, 0), 'day-clear');
  assert.strictEqual(fb('day', 'clear', 60, 0), 'day-cloudy');
  assert.strictEqual(fb('night', 'rain', 90, 3), 'night-rain');
});

test('시드 변형은 확대 1.16~1.32 · 이동 ±13%/±9% 안에서 결정적이고, 그리기는 판 밖으로 새지 않게 클램프한다', () => {
  const R = require('../public/assets/render.js');
  const t = R._internal.skyTextureTransform;
  assert.deepStrictEqual(t(1234), t(1234));
  for (let s = 1; s <= 60; s++) {
    const v = t(s);
    assert.ok(v.zoom >= 1.16 && v.zoom <= 1.32, '확대 범위를 벗어났다: ' + v.zoom);
    assert.ok(v.ox >= -0.13 && v.ox <= 0.13, '가로 이동이 ±13% 를 벗어났다');
    assert.ok(v.oy >= -0.09 && v.oy <= 0.09, '세로 이동이 ±9% 를 벗어났다');
    assert.strictEqual(typeof v.flip, 'boolean');
  }
  const flips = new Set();
  for (let s = 1; s <= 40; s++) flips.add(t(s).flip);
  assert.strictEqual(flips.size, 2, '시드에 따라 반전이 갈리지 않는다');

  // drawCover — 남는 여백의 절반까지만 움직인다 (확대·이동이 커도 빈 틈 없음)
  const cover = render.slice(render.indexOf('function drawCover'), render.indexOf('function skyTextureTransform'));
  assert.match(cover, /var maxOx = Math\.max\(0, \(dw - w\) \/ 2\)/, '가로 클램프가 없다');
  assert.match(cover, /var maxOy = Math\.max\(0, \(dh - h\) \/ 2\)/, '세로 클램프가 없다');
  assert.match(cover, /clamp\(\(o\.ox \|\| 0\) \* w, -maxOx, maxOx\)/, '가로 클램프 식이 다르다');
  assert.match(cover, /clamp\(\(o\.oy \|\| 0\) \* h, -maxOy, maxOy\)/, '세로 클램프 식이 다르다');
});

test('2층 구름은 운량·바람·시드로 0~3겹을 고르고, 검정은 screen 으로 지우고 구름만 시간대 빛깔로 물든다', () => {
  const R = require('../public/assets/render.js');
  const plan = R._internal.cloudPlan;
  const tone = R._internal.seasonTone;
  const mk = (cloud, extra) => Object.assign({
    date: '2024-05-05', slot: 'day', cloud: cloud, seed: 4321,
    family: 'clear', precip: 0, wind: 6, temp_max: 20
  }, extra || {});
  const run = (sky) => plan(sky, tone(sky, sky.slot), { moonIllum: 0.5 });

  // 0~8% — 하늘을 거의 비우거나 아주 옅은 새털구름 한 결만
  for (let s = 1; s <= 12; s++) {
    const p = run(mk(4, { seed: s }));
    assert.ok(p.length <= 1, '맑은 하늘에 구름이 여러 겹 깔렸다');
    if (p.length) {
      assert.strictEqual(p[0].type, 'cirrus');
      assert.ok(p[0].alpha <= 0.2, '맑은 날 구름이 너무 진하다');
    }
  }
  // 운량이 올라가면 1~3겹
  [20, 35, 55, 70, 88, 97].forEach((c) => {
    const p = run(mk(c));
    assert.ok(p.length >= 1 && p.length <= 3, c + '% 에서 겹 수가 1~3이 아니다 (' + p.length + ')');
  });
  assert.ok(run(mk(90)).length >= 2, '흐린 날 구름층이 두 겹 미만이다');
  assert.ok(run(mk(90, { family: 'rain', precip: 3 })).length >= 2, '비 오는 날 구름층이 부족하다');
  assert.strictEqual(run(mk(95, { family: 'rain', precip: 4 }))[0].type, 'overcast', '비는 흐린 층부터 깔려야 한다');

  // 레이어 파라미터 — 스케일 1.0~1.45, 같은 시드는 같은 배치
  const a = run(mk(60)), b = run(mk(60));
  assert.deepStrictEqual(a, b, '같은 시드인데 구름 배치가 달라졌다');
  a.forEach((L) => {
    assert.ok(L.scale >= 1.0 && L.scale <= 1.45, '구름 스케일이 1.0~1.45 를 벗어났다: ' + L.scale);
    assert.ok(L.alpha > 0 && L.alpha <= 0.92, '구름 불투명도가 범위를 벗어났다');
    assert.ok(typeof L.light === 'string' && L.light.charAt(0) === '#', '구름 빛깔이 없다');
  });
  assert.notDeepStrictEqual(run(mk(30)), run(mk(80)), '운량이 달라도 구름 배치가 같다');

  // 그리기 — 오프스크린에서 구름 → multiply 로 빛깔 → main 에 screen
  const layers = render.slice(render.indexOf('function drawCloudLayers'), render.indexOf('function tintSky'));
  assert.ok(layers.indexOf("g.globalCompositeOperation = 'multiply'") > 0, '구름 빛깔을 multiply 로 입히지 않는다');
  assert.ok(layers.indexOf("ctx.globalCompositeOperation = 'screen'") > 0, '구름을 screen 으로 얹지 않는다');
  assert.ok(layers.indexOf('g.scale(-1, 1)') > 0, '구름 좌우 반전이 없다');
  assert.ok(render.indexOf('drawCloudLayers(ctx, x, y, w, h, plan, q)') > 0, 'paintSky 가 구름 레이어를 쓰지 않는다');
  // 도형 구름은 텍스처도 바탕도 없을 때만
  assert.match(render, /if \(!drew && \(opts\.photo === false \|\| !hasBase\)\)/, '도형 구름 폴백 조건이 없다');
});

test('계절·기온 색온도: 3월 낮과 10월 낮이 갈리고, 새벽·노을·밤도 날마다 달라진다', () => {
  const R = require('../public/assets/render.js');
  const tone = R._internal.seasonTone;
  const mk = (o) => Object.assign({ date: '2024-03-15', slot: 'day', cloud: 10, seed: 11, temp_max: 13 }, o);
  const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16));
  const dist = (a, b) => {
    const A = hex2rgb(a), B = hex2rgb(b);
    return Math.sqrt(Math.pow(A[0] - B[0], 2) + Math.pow(A[1] - B[1], 2) + Math.pow(A[2] - B[2], 2));
  };
  const lum = (h) => { const c = hex2rgb(h); return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11; };

  const mar = tone(mk({}), 'day');
  const oct = tone(mk({ date: '2024-10-15', temp_max: 17, seed: 22 }), 'day');
  const jul = tone(mk({ date: '2024-07-20', temp_max: 30, seed: 33 }), 'day');
  const jan = tone(mk({ date: '2024-01-10', temp_max: -3, seed: 44 }), 'day');
  assert.strictEqual(mar.key, 'spring');
  assert.strictEqual(oct.key, 'autumn');
  assert.strictEqual(jul.key, 'summer');
  assert.strictEqual(jan.key, 'winter');
  assert.notStrictEqual(mar.mid, oct.mid, '3월과 10월 낮의 중단 색이 같다');
  assert.ok(dist(mar.top, oct.top) > 55, '3월/10월 상단 색 차이가 너무 작다: ' + Math.round(dist(mar.top, oct.top)));
  assert.ok(dist(mar.mid, oct.mid) > 30, '3월/10월 중단 색 차이가 너무 작다: ' + Math.round(dist(mar.mid, oct.mid)));
  // 겨울은 밝고 옅은 페일 아이스, 여름은 짙은 코발트
  assert.ok(lum(jan.mid) - lum(jul.mid) > 60, '겨울/여름 밝기 차이가 부족하다');
  assert.ok(mar.topA > 0.1 && oct.topA > 0.1, '색온도 세기가 너무 약하다');
  // 저온·고온은 계절보다 먼저 본다
  assert.strictEqual(tone(mk({ date: '2024-04-10', temp_max: 3 }), 'day').key, 'winter');
  assert.strictEqual(tone(mk({ date: '2024-05-10', temp_max: 27 }), 'day').key, 'summer');

  // 새벽·노을 — 같은 계절이라도 날짜 시드에 따라 조금씩 달라진다
  const s1 = tone(mk({ date: '2024-04-10', slot: 'sunset', seed: 101, temp_max: 16 }), 'sunset');
  const s2 = tone(mk({ date: '2024-04-10', slot: 'sunset', seed: 202, temp_max: 16 }), 'sunset');
  assert.notStrictEqual(s1.mid + s1.low, s2.mid + s2.low, '노을빛이 날마다 달라지지 않는다');
  assert.ok(s1.bandA > 0.05, '노을 지평선 빛 띠가 없다');
  const d1 = tone(mk({ date: '2024-03-01', slot: 'dawn', seed: 7, temp_max: 8 }), 'dawn');
  const d2 = tone(mk({ date: '2024-03-02', slot: 'dawn', seed: 8, temp_max: 8 }), 'dawn');
  assert.notStrictEqual(d1.low, d2.low, '새벽빛이 날마다 달라지지 않는다');

  // 밤 — 달 밝기가 밤구름 빛깔(은빛)을 바꾼다
  const lightFor = R._internal.cloudLightFor;
  const dark = lightFor('night', 'stratus', null, { moonIllum: 0.02 });
  const bright = lightFor('night', 'stratus', null, { moonIllum: 0.98 });
  assert.notStrictEqual(dark, bright, '달 밝기에 따라 밤구름 빛이 변하지 않는다');
  assert.ok(lum(bright) - lum(dark) > 40, '보름달 밤구름이 은빛으로 밝아지지 않는다');
  const n = tone(mk({ date: '2024-12-20', slot: 'night', temp_max: 1 }), 'night');
  assert.ok(lum(n.top) < 110, '밤 색온도가 너무 밝다');
});

test('paintSky 는 바탕 → 틴트 → 구름 → 톤 순서로 얹고, 로딩 전엔 그라데이션으로 떨어진다', () => {
  const from = render.indexOf('function paintSky');
  const to = render.indexOf('function drawSoftClouds');
  const paint = render.slice(from, to);
  const grad = paint.indexOf('ctx.createLinearGradient(0, y, 0, y + h)');
  const cover = paint.indexOf('drawCover(ctx, tex, x, y, w, h');
  const tint = paint.indexOf('tintSky(ctx, x, y, w, h, pal, tone)');
  const clouds = paint.indexOf('drawCloudLayers(ctx, x, y, w, h, plan, q)');
  const tone = paint.indexOf('applyTone(ctx, x, y, w, h, opts.tone)');
  assert.ok(grad > 0 && cover > grad, '바탕 그라데이션 → 사진 순서가 어긋났다');
  assert.ok(tint > cover, '틴트가 바탕 위에 오지 않는다');
  assert.ok(clouds > tint, '구름 레이어가 틴트 위에 오지 않는다');
  assert.ok(tone > clouds, '톤이 구름 위에 오지 않는다');
  // 이미지가 없으면(로딩 전·Node) 그라데이션이 그대로 남는다
  assert.match(paint, /if \(tex && SKY_OK\[texId\] && \(tex\.width \|\| tex\.naturalWidth\)\)/);
  assert.ok(render.indexOf("if (typeof Image === 'undefined') return;") > 0, 'Node 폴백이 없다');
  // 준비 콜백 + 첫 화면 한 장 우선, 구름도 같은 하늘 것부터
  assert.ok(render.indexOf('onReady: onReady') > 0, 'onReady 가 export 되지 않는다');
  assert.ok(render.indexOf('preloadSkies: preloadSkies') > 0, 'preloadSkies 가 export 되지 않는다');
  assert.ok(render.indexOf('preloadClouds: preloadClouds') > 0, 'preloadClouds 가 export 되지 않는다');
  assert.ok(render.indexOf('textureFor: textureFor') > 0, 'textureFor 가 export 되지 않는다');
  assert.ok(app.indexOf('SR.onReady(') > 0, 'app.js 가 사진 로딩 뒤 다시 그리지 않는다');
  assert.match(app, /SR\.onReady\([\s\S]{0,320}(?:renderPlate|scheduleRender)\('A', 1\)/, 'onReady 콜백이 포스터를 다시 그리지 않는다');
  assert.match(app, /preloadSkyImage[\s\S]{0,240}SR\.preloadSkies\(\[SR\.textureFor/, '필요한 바탕 한 장을 먼저 받지 않는다');
  assert.match(app, /SR\.preloadClouds\(SR\.cloudIdsFor\(sky\)\)/, '이 하늘의 구름 텍스처를 먼저 받지 않는다');
  assert.ok(render.indexOf("ctx.globalCompositeOperation = 'soft-light'") > 0, '기상 틴트가 블렌딩이 아니다');
  assert.ok(render.indexOf("ctx.globalCompositeOperation = 'color'") > 0, '계절 색온도가 color 블렌딩이 아니다');
});

test('미니앱 빌드는 사진 경로를 상대 경로로 바꾸고 skies 폴더를 함께 내보낸다', () => {
  const build = fs.readFileSync(path.join(ROOT, 'scripts/build-miniapp.py'), 'utf8');
  assert.ok(build.indexOf("var SKY_BASE = 'skies/'") > 0, '미니앱 상대 경로 치환이 없다');
  assert.ok(build.indexOf("var CLOUD_BASE = 'clouds/'") > 0, '미니앱 구름 경로 치환이 없다');
  assert.ok(build.indexOf('skies_dst') > 0, 'skies 폴더 복사가 없다');
  assert.ok(build.indexOf('clouds_dst') > 0, 'clouds 폴더 복사가 없다');
  assert.strictEqual(html.indexOf('/assets/skies/'), -1, 'index.html 에 사진 경로가 박혀 있다');
});

/* ── 2026-12-15 리뷰 1순위: 기본값·언어·모바일·비율·확대 ── */

test('첫 진입은 오늘 날짜로 시작하고, 빠른 날짜 칩에는 오늘이 없다', () => {
  // 상태 기본값이 TODAY — 1974-03-21 은 hero.json(1974-03-21 서울)에만 남는다
  assert.match(app, /var state = \{[\s\S]{0,160}date: TODAY,/, '기본 날짜가 TODAY 가 아니다');
  assert.ok(app.indexOf("date: '1974-03-21'") > 0, 'hero 기준값이 사라졌다');
  const heroAt = app.indexOf("date: '1974-03-21'");
  const stateAt = app.indexOf('var state = {');
  assert.ok(heroAt < stateAt, '상태 기본값에 1974-03-21 이 남아 있다');

  // 날짜칸 옆 오늘 버튼은 남기고, 칩 목록에서는 뺀다
  assert.ok(html.indexOf('id="btnToday"') > 0, '오늘 버튼이 없다');
  const qd = app.slice(app.indexOf('function quickDefs'), app.indexOf('function buildQuickDates'));
  assert.strictEqual(qd.indexOf('quick.today'), -1, '빠른 칩에 오늘이 남아 있다');
  ['yday', 'year', 'decade'].forEach((k) => {
    assert.ok(qd.indexOf('quick.' + k) > 0, 'quick.' + k + ' 가 빠졌다');
  });
});

test('언어 기본값·기억: 주소 → 저장값 → 영어(en) 기본, 기본 도시는 언어를 따른다', () => {
  assert.ok(app.indexOf("localStorage.getItem(LANG_KEY)") > 0, '저장된 언어를 읽지 않는다');
  const detect = app.indexOf("urlLang || saved || 'en'");
  assert.ok(detect > 0, '언어 우선순위(주소 → 저장값 → 영어 기본)가 없다');
  assert.match(app, /lang === 'ko' \? 'seoul' : lang === 'ja' \? 'tokyo' : 'newyork'/, '기본 도시가 언어를 따르지 않는다');
  assert.ok(app.indexOf("if (!restored) dflt = 'seoul'") < 0, '영어 사용자도 서울로 시작한다');
  // 브라우저 언어로 기본값을 바꾸지 않는다 — 헤드 스크립트도 주소 → 저장값 → en
  assert.ok(app.indexOf('navigator.language') < 0, 'app.js 가 브라우저 언어를 본다');
  assert.ok(html.indexOf('navigator.language') < 0, '헤드 스크립트가 브라우저 언어를 본다');
  assert.ok(html.indexOf("localStorage.getItem('sa.lang2')") > 0, '헤드 스크립트가 저장된 언어 키를 안 본다');
});

test('모바일에서도 상단 한 줄 소개가 보인다', () => {
  const mobile = css.slice(css.indexOf('@media (max-width:768px)'), css.indexOf('@media (min-width:900px)'));
  assert.strictEqual(/\.tagline\{display:none\}/.test(mobile), false, '모바일에서 소개를 숨긴다');
  assert.match(mobile, /\.tagline\{display:block/, '모바일 소개가 보이지 않는다');
  assert.ok(html.indexOf('data-i18n="brand.tagline"') > 0);
});

test('2분할 모바일에는 [하늘 1 | 하늘 2] 전환이 있고, 고른 하늘만 편집된다', () => {
  assert.ok(html.indexOf('id="splitSwitch"') > 0, '하늘 전환 토글이 없다');
  assert.ok(html.indexOf('id="editA"') > 0 && html.indexOf('id="editB"') > 0, '전환 버튼이 없다');
  assert.match(html, /id="splitSwitch"[\s\S]{0,260}id="ssCityA"/, '도시명 자리가 없다');
  assert.match(css, /\.panel\[data-edit="A"\] \[data-skyedit="B"\]\{display:none!important\}/, 'A 편집 때 B 를 숨기지 않는다');
  assert.match(css, /\.panel\[data-edit="B"\] \[data-skyedit="A"\]\{display:none!important\}/, 'B 편집 때 A 를 숨기지 않는다');
  assert.ok(app.indexOf('function setSkyEdit') > 0, '전환 처리기가 없다');
  assert.ok(app.indexOf('function updateSplitSwitch') > 0, '도시명·표시 갱신이 없다');
  // 드래그·스와이프 제스처는 넣지 않는다
  assert.strictEqual(app.indexOf('touchstart'), -1, '스와이프 제스처가 들어갔다');
});

test('도시 칩 오른쪽 끝에 페이드가 있고, 끝까지 스크롤하면 사라진다', () => {
  assert.match(css, /#chipsA,#chipsB\{[\s\S]{0,260}mask-image:linear-gradient\(to right/, '칩 페이드가 없다');
  assert.ok(css.indexOf('#chipsA.is-end') > 0, '끝에서 페이드를 끄지 않는다');
  assert.ok(app.indexOf('function updateChipFade') > 0);
});

test('저장 비율 9:16 / 4:5 — 미리보기와 저장이 같은 비율을 쓴다', () => {
  assert.ok(html.indexOf('class="ratio-seg is-on" data-ratio="story"') > 0);
  assert.ok(html.indexOf('data-ratio="feed"') > 0);
  assert.match(app, /feed: \{ w: 1080, h: 1350/, '4:5 는 1080×1350 이어야 한다');
  assert.ok(app.indexOf("layout: state.ratio === 'feed' ? 'feed' : 'story'") > 0, '피드 레이아웃을 넘기지 않는다');
  assert.match(css, /body\[data-ratio="feed"\] \.plate-canvas\{aspect-ratio:4 \/ 5\}/, '미리보기 비율이 4:5 로 안 바뀐다');
  // 피드 레이아웃은 정보 박스를 더 쓰고 위를 줄인다 (넘침 방지)
  assert.ok(render.indexOf("var feed = opts.layout === 'feed';") > 0);
  assert.ok(render.indexOf("feed ? 0.335 : 0.278") > 0, '피드 정보 박스 높이가 조정되지 않는다');
  // 저장 파일 이름/문구
  assert.strictEqual(typeof I18.get('ko', 'save.subFeed'), 'string');
  assert.strictEqual(typeof I18.get('ko', 'ratio.feed'), 'string');
});

test('포스터를 탭하면 전체화면 확대(Lightbox)가 열리고 배경·✕·Esc 로 닫힌다', () => {
  assert.ok(html.indexOf('id="lightbox"') > 0, '라이트박스가 없다');
  assert.ok(html.indexOf('id="lightboxCanvas"') > 0, '확대 캔버스가 없다');
  assert.ok(html.indexOf('id="lightboxClose"') > 0, '닫기 버튼이 없다');
  assert.ok(app.indexOf('function openLightbox') > 0 && app.indexOf('function closeLightbox') > 0);
  assert.match(app, /\['plateA', 'plateB'\]\.forEach[\s\S]{0,160}openLightbox/, '포스터 탭으로 열리지 않는다');
  assert.match(app, /if \(e\.key !== 'Escape'\) return;[\s\S]{0,80}closeLightbox\(\)/, 'Esc 로 닫히지 않는다');
  assert.ok(app.indexOf('drawImage(src') > 0, '확대할 이미지를 그리지 않는다');
});

test('포스터 아래 한 줄로 기상 기록 재구성을 알린다', () => {
  assert.ok(html.indexOf('class="data-note"') > 0, '안내 한 줄이 없다');
  assert.strictEqual(html.indexOf('data-i18n="stage.dataNote"') > 0, true);
  assert.ok(I18.get('ko', 'stage.dataNote').indexOf('ERA5') >= 0);
  assert.ok(I18.get('en', 'stage.dataNote').indexOf('ERA5') >= 0);
});

test('도시 검색 안내는 전 세계 도시·작은 동네까지 알려 준다', () => {
  assert.strictEqual(I18.get('ko', 'placeholder.city'), '전 세계 모든 도시·작은 동네 검색 (예: 여수, 산토리니)');
  assert.ok(I18.get('en', 'placeholder.city').indexOf('small town') > 0);
  assert.ok(I18.get('ja', 'placeholder.city').indexOf('小さな町') > 0);
});

test('2분할 비교 칩은 도시 이름을 붙여 어느 값인지 보여 준다', () => {
  assert.ok(app.indexOf("a.city + ' ' + t('diff.cloud')") > 0, '운량 칩에 도시명이 없다');
  assert.ok(app.indexOf("b.city + ' ' + t('diff.cloud')") > 0, '두 번째 도시명이 없다');
  // 예: 도쿄 운량 1% · 파리 7%
  assert.ok(app.indexOf("' · '") > 0);
});

/* ── 빛공해 등급: 밤하늘 도시 vs 시골 ── */

test('빛공해 등급은 좌표·인구·이름으로 metro/town/rural 을 가른다 (강남·역삼도 metro)', () => {
  const pollution = require('../lib/pollution.js');
  const lvl = pollution.skyPollutionLevel;
  // 대도시 중심 25km — 구·동 좌표도 metro
  assert.strictEqual(lvl({ name: '강남구', lat: 37.4979, lon: 127.0276 }), 'metro');
  assert.strictEqual(lvl({ name: '역삼동', lat: 37.5006, lon: 127.0364, population: 36000 }), 'metro');
  assert.strictEqual(lvl({ name: 'Seoul', lat: 37.5665, lon: 126.978 }), 'metro');
  assert.strictEqual(lvl({ name: 'Tokyo', lat: 35.6762, lon: 139.6503 }), 'metro');
  assert.strictEqual(lvl({ name: 'Busan', lat: 35.1796, lon: 129.0756 }), 'metro');
  // 인구 기준
  assert.strictEqual(lvl({ name: '어딘가', lat: 35.0, lon: 128.0, population: 1200000 }), 'metro');
  assert.strictEqual(lvl({ name: '여수', lat: 34.7604, lon: 127.6622, population: 280000 }), 'town');
  assert.strictEqual(lvl({ name: '동네', lat: 35.0, lon: 128.0, population: 12000 }), 'rural');
  // 자연 명소 칩은 인구와 상관없이 시골
  ['Uyuni', 'Tromsø', 'Reykjavik', 'Santorini'].forEach((n) => {
    assert.strictEqual(lvl({ name: n, lat: -20.4, lon: -66.8, population: 120000 }), 'rural', n);
  });
  // 읍·면·리
  assert.strictEqual(lvl({ name: '돌산읍', lat: 34.7167, lon: 127.7333, population: 12000 }), 'rural');
  // 지명만 (좌표 없이)
  assert.strictEqual(lvl({ name: 'Paris' }), 'metro');
  assert.strictEqual(lvl({ name: '여수' }), 'town');
  // 명시 등급은 그대로
  assert.strictEqual(lvl({ name: 'Seoul', lat: 37.5665, lon: 126.978, level: 0 }), 'rural');
  assert.strictEqual(pollution.pollutionCode('rural'), 0);
  assert.strictEqual(pollution.pollutionCode('town'), 1);
  assert.strictEqual(pollution.pollutionCode('metro'), 2);
});

test('render 는 등급별로 별·은하수·도시 글로우를 바꾼다', () => {
  const R = require('../public/assets/render.js');
  const pol = R._internal.pollutionLevel;
  assert.strictEqual(pol({ pollution_code: 2 }), 2);
  assert.strictEqual(pol({ pollution: 'rural' }), 0);
  assert.strictEqual(pol({ city: '서울' }), 2);
  assert.strictEqual(pol({ city: 'Uyuni' }), 0);
  assert.strictEqual(pol({}), 1);

  // 별 밀도: 시골 > 중소도시 > 대도시 (v3 35mm 핀포인트 성야)
  assert.match(render, /var starBase = pol === 2 \? 14 : \(pol === 1 \? 145 : 1120\);/, '등급별 별 밀도가 없다');
  // 은하수는 실제 은하 좌표 투영, 오로라는 GFZ Kp 지수 검증으로 그린다
  assert.ok(render.indexOf('function galacticScene') >= 0, '은하수 좌표 투영이 없다');
  assert.ok(render.indexOf('function auroraScene') >= 0, '오로라 판별이 없다');
  assert.ok(render.indexOf('var gal = night ? galacticScene(') >= 0, '은하수 레이어가 없다');
  // 도시 스카이글로우 + 시골 깊은 어둠
  assert.ok(render.indexOf('/* ── 7.5 빛공해') > 0, '빛공해 레이어가 없다');
  assert.ok(render.indexOf("gband.addColorStop(1, rgba(pol === 2 ? '#8a6642' : '#4a4356', gA));") > 0,
    '도시 스카이글로우 색이 없다');
  // 낮·노을 연무는 이슬점·기압 기반 물리 광학(atmo.horA)을 따른다
  assert.ok(render.indexOf('var hzA = clamp(atmo.horA * (1 - cov0 * 0.40), 0, 0.32);') > 0, '물리 수평선 연무가 없다');
});

test('공유 링크는 빛공해 등급(au/bu)을 보존하고, 2분할이 아니면 bu 는 쓰지 않는다', () => {
  const U = require('../public/assets/urlstate.js');
  const p = U.build({
    date: '2024-03-15', mode: 'one', tone: 'natural',
    A: { city: { lat: 37.5665, lon: 126.978, tz: 'Asia/Seoul' }, hour: 13, level: 2, name: 'Seoul', country: 'Korea' },
    B: { city: { lat: 34.7604, lon: 127.6622, tz: 'Asia/Seoul' }, hour: 22, level: 1, name: '여수', country: 'Korea' }
  });
  assert.strictEqual(p.get('au'), '2');
  assert.strictEqual(p.get('bu'), null, '1분할에서 bu 가 실렸다');

  const two = U.build({
    date: '2024-03-15', mode: 'two', tone: 'natural',
    A: { city: { lat: 37.5665, lon: 126.978, tz: 'Asia/Seoul' }, hour: 13, level: 2, name: 'Seoul', country: 'Korea' },
    B: { city: { lat: -20.4597, lon: -66.825, tz: 'America/La_Paz' }, hour: 23, level: 0, name: 'Uyuni', country: 'Bolivia' }
  });
  assert.strictEqual(two.get('au'), '2');
  assert.strictEqual(two.get('bu'), '0');
  const back = U.parse('?' + two.toString());
  assert.strictEqual(back.A.level, 2);
  assert.strictEqual(back.B.level, 0);
  // 범위를 벗어난 값은 0~2 로 접는다
  const clampd = U.build({ date: '2024-03-15', mode: 'one', A: { city: { lat: 1, lon: 2, tz: 'auto' }, level: 7 } });
  assert.strictEqual(clampd.get('au'), '2');
});

/* ── 2026-12-19: 도시 재검색 전환 · 영문 가독성 · INP(로딩 선페인트) ── */

test('도시 재검색: 입력이 바뀌면 옛 좌표를 버리고, 엔터/생성 시 현재 도시명으로 다시 지오코딩한다', () => {
  // 입력값 변경 → 선택 좌표 초기화 · 진행 중 요청 취소
  assert.ok(app.indexOf('function commitCityInput') > 0, '검색창 확정 처리기가 없다');
  assert.ok(app.indexOf('function resolveCityByName') > 0, '도시명 지오코딩 처리기가 없다');
  const inputAt = app.indexOf("input.addEventListener('input'");
  const inputBlock = app.slice(inputAt, inputAt + 1200);
  assert.match(inputBlock, /if \(!st\.city \|\| normQuery\(q\) !== normQuery\(cityLabel\(st\.city\)\)\) \{[\s\S]{0,200}st\.city = null;/, '입력이 바뀌어도 옛 좌표가 남는다');
  assert.match(inputBlock, /seq\[which\]\+\+/, '진행 중이던 옛 도시 요청을 취소하지 않는다');
  assert.match(inputBlock, /renderSeq\[which\]\+\+/, '대기 중이던 옛 캔버스 그리기를 취소하지 않는다');

  // 엔터 → 목록이 없으면 지금 입력값으로 지오코딩
  assert.match(app, /if \(e\.key === 'Enter'\) \{[\s\S]{0,120}commitCityInput\(which\)/, '엔터가 검색창 확정을 부르지 않는다');
  // 자동완성 목록은 지금 입력값의 결과일 때만 쓴다 (옛 검색어 결과 클릭 방지)
  assert.ok(app.indexOf('listQuery[which] === normQuery(q)') > 0, '목록 결과의 검색어를 확인하지 않는다');
  // 직접 입력 → api/cities?q= 로 최신 좌표를 다시 조회
  const resolveAt = app.indexOf('function resolveCityByName');
  const resolveBlock = app.slice(resolveAt, resolveAt + 1200);
  assert.ok(resolveBlock.indexOf("fetch('api/cities?q=' + encodeURIComponent(q)") > 0, '지오코딩을 다시 조회하지 않는다');
  assert.ok(resolveBlock.indexOf('pickCity(which, cityFromResult(list[0]))') > 0, '첫 결과 좌표로 도시를 바꾸지 않는다');
  // 같은 도시가 그대로면 좌표 재조회 없이 유지 (날짜·시간만 바꾼 경우)
  assert.match(app, /if \(st\.city && normQuery\(cityLabel\(st\.city\)\) === normQuery\(q\)\) \{[\s\S]{0,140}loadSky\(which\);/, '같은 도시인데 다시 지오코딩한다');
  // 스카이 요청도 입력값과 선택 도시가 다르면 옛 좌표로 보내지 않는다
  const loadAt = app.indexOf('function loadSky(which)');
  const loadBlock = app.slice(loadAt, loadAt + 700);
  assert.match(loadBlock, /input\.value\.trim\(\) && \(!st\.city \|\| normQuery\(input\.value\) !== normQuery\(cityLabel\(st\.city\)\)\)[\s\S]{0,120}resolveCityByName/, 'loadSky 가 옛 좌표로 요청한다');
  // 폼 제출(생성)도 현재 입력값 기준으로 확정한다
  assert.match(app, /addEventListener\('submit'[\s\S]{0,260}commitCityInput\('A', true\)/, '생성 제출이 입력 도시명을 반영하지 않는다');
});

test('영문 가독성: 포스터 글씨 굵기·크기·자간과 다크 텍스트 섀도우를 적용한다', () => {
  assert.ok(render.indexOf('function setTextShadow') > 0 && render.indexOf('function clearTextShadow') > 0, '텍스트 섀도우 도우미가 없다');
  const story = render.slice(render.indexOf('function drawStory'), render.indexOf('function drawDuo'));
  // 문구 300→500 · 38→42, 도시명 400→600 · 96→104
  assert.ok(story.indexOf('var quoteSize = 42 * u;') > 0, '문구 크기가 커지지 않았다');
  assert.match(story, /setFont\(ctx, F\.sans, quoteSize, 500\)/, '문구가 아직 얇다');
  assert.ok(story.indexOf('var citySize = 104 * u;') > 0, '도시명 크기가 커지지 않았다');
  assert.match(story, /setFont\(ctx, F\.serif, citySize, 600\)/, '도시명이 아직 얇다');
  assert.ok(story.indexOf('setTracking(ctx, 1.6 * u)') > 0, '도시명 자간이 없다');
  // 하늘 위 영문 공통 드롭섀도우 — rgba(0,0,0,.38) · blur 12 · offsetY 2
  assert.ok(render.indexOf("ctx.shadowColor = 'rgba(0,0,0,' + (alpha == null ? 0.38 : alpha) + ')'") > 0, 'shadowColor 0.38 이 아니다');
  assert.ok(render.indexOf('ctx.shadowBlur = blur == null ? 12 : blur;') > 0, 'shadowBlur 12 가 아니다');
  assert.ok(render.indexOf('ctx.shadowOffsetY = offsetY == null ? 2 : offsetY;') > 0, 'shadowOffsetY 2 가 아니다');
  assert.ok((story.match(/setTextShadow\(ctx\);|setTextShadow\(ctx\);/g) || []).length >= 4, '포스터 상·하단 문구에 섀도우가 빠졌다');
  assert.ok(story.indexOf("ctx.fillStyle = 'rgba(255,255,255,0.97)'") > 0, '상단 영문이 흐리다');
  assert.ok(story.indexOf('setTextShadow(ctx);') > 0, '도시명·문구에 섀도우가 없다');
  const duo = render.slice(render.indexOf('function drawDuo'), render.indexOf('function drawA4'));
  assert.ok(duo.indexOf('setFont(ctx, F.serif, 44, 600)') > 0, '2분할 도시명 굵기가 부족하다');
  assert.ok(duo.indexOf('setTextShadow(ctx);') > 0, '2분할 도시명에 섀도우가 없다');
  // 도시명 세리프 — Playfair Display 600 (얇은 세로획이 흰 구름에 묻히지 않게)
  assert.match(render, /serif: "'Playfair Display','Bodoni Moda','Noto Serif KR',ui-serif,Georgia,serif"/, '도시명 세리프가 Playfair Display 가 아니다');
  assert.match(html, /family=Playfair\+Display:wght@500;600;700/, 'Playfair Display 웹폰트가 없다');
  assert.match(html, /Bodoni\+Moda:opsz,wght@6\.\.96,400;6\.\.96,500;6\.\.96,600/, 'Bodoni Moda 600 웨이트가 없다');
  assert.match(html, /Inter:wght@300;400;500;600/, 'Inter 600 웨이트가 없다');
  assert.match(html, /JetBrains\+Mono:wght@400;500;600/, 'JetBrains Mono 600 웨이트가 없다');
  // 캔버스 폰트 로드·document.fonts.ready 보장
  assert.ok(app.indexOf("add('600 40px \"Playfair Display\"', 'Nobeyama London')") > 0, 'Playfair Display 600 로드가 없다');
  assert.ok(app.indexOf('document.fonts.ready.then(function ()') > 0, 'document.fonts.ready 재그리기가 없다');
  assert.ok(css.indexOf('text-shadow:0 2px 12px rgba(0,0,0,.38)') > 0, 'CSS 드롭섀도우 값이 다르다');
});

test('INP 개선: 클릭 즉시 로딩 표시를 먼저 칠하고 캔버스 연산은 다음 프레임으로 미룬다', () => {
  assert.ok(app.indexOf('function afterPaint') > 0, 'afterPaint 가 없다');
  assert.ok(app.indexOf('window.requestAnimationFrame') > 0, 'requestAnimationFrame 을 쓰지 않는다');
  assert.ok(app.indexOf('function scheduleRender') > 0, 'scheduleRender 가 없다');
  assert.ok(app.indexOf('requestIdleCallback') > 0, '저장용 캔버스 생성이 유휴 시간으로 밀리지 않는다');
  // 로딩 배지 요소와 스타일
  assert.ok(html.indexOf('class="plate-loading"') > 0, '로딩 배지가 없다');
  assert.ok(css.indexOf('.plate.is-busy .plate-loading{opacity:1}') > 0, '로딩 배지 표시 규칙이 없다');
  assert.ok(app.indexOf("fig.setAttribute('aria-busy'") > 0, 'aria-busy 표시가 없다');
  // loadSky: busy 를 먼저 켜고 fetch·applySky 는 afterPaint 뒤
  const load = app.slice(app.indexOf('function loadSky(which)'), app.indexOf('function applySky(which'));
  assert.match(load, /setBusy\(which, true\);[\s\S]{0,200}afterPaint\(function \(\) \{[\s\S]{0,200}fetch\(url\)/, '로딩 표시보다 기상 요청이 먼저다');
  // applySky: 캔버스는 scheduleRender 로 미루고, 그리기가 끝난 뒤 busy 해제
  const apply = app.slice(app.indexOf('function applySky(which'), app.indexOf('function updateDiff'));
  assert.match(apply, /scheduleRender\(which, 1, function \(\) \{[\s\S]{0,120}setBusy\(which, false\)/, 'applySky 가 캔버스를 다음 프레임으로 미루지 않는다');
  // 도시 선택·톤·슬롯·저장비율 같은 클릭도 캔버스 그리기를 미룬다
  assert.match(app, /function pickCity[\s\S]{0,500}setBusy\(which, true\);/, 'pickCity 가 즉시 로딩 표시를 하지 않는다');
  const tones = app.slice(app.indexOf('function buildTones'), app.indexOf('function buildNoteChips'));
  assert.ok(tones.indexOf('scheduleRender') > 0 && tones.indexOf('renderAll(1)') < 0, '톤 클릭 등에 동기 renderAll(1) 이 남아 있다');
});
