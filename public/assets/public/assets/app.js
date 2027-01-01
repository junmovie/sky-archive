/*!
 * SkyArchive — 앱 로직
 * 상태·통신·UI·환경음·내보내기를 한 곳에서 다룬다.
 */
(function () {
  'use strict';

  var SR = window.SkyRender;
  var I18 = window.SkyI18n;
  var CFG = window.SkyConfig || {};

  /* 본인 테스트 트래픽 제외 — ?notrack=1 로 저장된 sa_notrack 또는 자동화 브라우저(navigator.webdriver) */
  var NOTRACK = (function () {
    try {
      if (window.__saNotrack === true) return true;
      if (navigator.webdriver === true) return true;
      return localStorage.getItem('sa_notrack') === '1';
    } catch (e) { return false; }
  })();
  var NOTRACK_SOURCE = (function () {
    if (window.__saNotrackSource) return window.__saNotrackSource;
    try { if (navigator.webdriver === true) return 'webdriver'; } catch (e) { /* noop */ }
    try { if (localStorage.getItem('sa_notrack') === '1') return 'flag'; } catch (e) { /* noop */ }
    return '';
  })();

  var LANG_KEY = 'sa.lang2';
  var TODAY = (function () {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  })();

  /* 도시 칩 — 언어별 이름을 함께 갖는다 (대도시 10 + 하늘 명소 5, 총 15곳 CHIPS 는 /api/cities FALLBACK 과 같은 순서) */
  var CHIPS = [
    { id: 'newyork', names: { en: 'New York', ko: '뉴욕', ja: 'ニューヨーク' }, country: { en: 'United States', ko: '미국', ja: 'アメリカ' }, admin: { en: 'New York', ko: '뉴욕주', ja: 'ニューヨーク州' }, lat: 40.7128, lon: -74.006, tz: 'America/New_York' },
    { id: 'paris', names: { en: 'Paris', ko: '파리', ja: 'パリ' }, country: { en: 'France', ko: '프랑스', ja: 'フランス' }, admin: { en: 'Île-de-France', ko: '일드프랑스', ja: 'イル・ド・フランス' }, lat: 48.8566, lon: 2.3522, tz: 'Europe/Paris' },
    { id: 'tokyo', names: { en: 'Tokyo', ko: '도쿄', ja: '東京' }, country: { en: 'Japan', ko: '일본', ja: '日本' }, admin: { en: 'Tokyo', ko: '도쿄도', ja: '東京都' }, lat: 35.6762, lon: 139.6503, tz: 'Asia/Tokyo' },
    { id: 'santorini', names: { en: 'Santorini', ko: '산토리니', ja: 'サントリーニ' }, country: { en: 'Greece', ko: '그리스', ja: 'ギリシャ' }, admin: { en: 'South Aegean', ko: '남에게해', ja: '南エーゲ' }, lat: 36.3932, lon: 25.4615, tz: 'Europe/Athens' },
    { id: 'tromso', names: { en: 'Tromsø', ko: '트롬쇠', ja: 'トロムソ' }, country: { en: 'Norway', ko: '노르웨이', ja: 'ノルウェー' }, admin: { en: 'Troms', ko: '트롬스', ja: 'トロムス' }, lat: 69.6492, lon: 18.9553, tz: 'Europe/Oslo' },
    { id: 'seoul', names: { en: 'Seoul', ko: '서울', ja: 'ソウル' }, country: { en: 'South Korea', ko: '대한민국', ja: '韓国' }, admin: { en: 'Seoul', ko: '서울특별시', ja: 'ソウル特別市' }, lat: 37.5665, lon: 126.978, tz: 'Asia/Seoul' },
    { id: 'london', names: { en: 'London', ko: '런던', ja: 'ロンドン' }, country: { en: 'United Kingdom', ko: '영국', ja: 'イギリス' }, admin: { en: 'England', ko: '잉글랜드', ja: 'イングランド' }, lat: 51.5074, lon: -0.1278, tz: 'Europe/London' },
    { id: 'uyuni', names: { en: 'Uyuni', ko: '우유니', ja: 'ウユニ' }, country: { en: 'Bolivia', ko: '볼리비아', ja: 'ボリビア' }, admin: { en: 'Potosí', ko: '포토시', ja: 'ポトシ' }, lat: -20.4597, lon: -66.825, tz: 'America/La_Paz' },
    { id: 'hongkong', names: { en: 'Hong Kong', ko: '홍콩', ja: '香港' }, country: { en: 'Hong Kong', ko: '홍콩', ja: '香港' }, admin: { en: 'Hong Kong', ko: '홍콩', ja: '香港' }, lat: 22.3193, lon: 114.1694, tz: 'Asia/Hong_Kong' },
    { id: 'reykjavik', names: { en: 'Reykjavik', ko: '레이캬비크', ja: 'レイキャビク' }, country: { en: 'Iceland', ko: '아이슬란드', ja: 'アイスランド' }, admin: { en: 'Capital Region', ko: '수도권', ja: '首都圏' }, lat: 64.1466, lon: -21.9426, tz: 'Atlantic/Reykjavik' },
    { id: 'losangeles', names: { en: 'Los Angeles', ko: '로스앤젤레스', ja: 'ロサンゼルス' }, country: { en: 'United States', ko: '미국', ja: 'アメリカ' }, admin: { en: 'California', ko: '캘리포니아', ja: 'カリフォルニア' }, lat: 34.0522, lon: -118.2437, tz: 'America/Los_Angeles' },
    { id: 'marrakech', names: { en: 'Marrakech', ko: '마라케시', ja: 'マラケシュ' }, country: { en: 'Morocco', ko: '모로코', ja: 'モロッコ' }, admin: { en: 'Marrakesh-Safi', ko: '마라케시사피', ja: 'マラケシュ＝サフィ' }, lat: 31.6295, lon: -7.9811, tz: 'Africa/Casablanca' },
    { id: 'sydney', names: { en: 'Sydney', ko: '시드니', ja: 'シドニー' }, country: { en: 'Australia', ko: '호주', ja: 'オーストラリア' }, admin: { en: 'New South Wales', ko: '뉴사우스웨일스', ja: 'ニューサウスウェールズ' }, lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney' },
    { id: 'rome', names: { en: 'Rome', ko: '로마', ja: 'ローマ' }, country: { en: 'Italy', ko: '이탈리아', ja: 'イタリア' }, admin: { en: 'Lazio', ko: '라치오', ja: 'ラツィオ' }, lat: 41.9028, lon: 12.4964, tz: 'Europe/Rome' },
    { id: 'singapore', names: { en: 'Singapore', ko: '싱가포르', ja: 'シンガポール' }, country: { en: 'Singapore', ko: '싱가포르', ja: 'シンガポール' }, admin: { en: 'Singapore', ko: '싱가포르', ja: 'シンガポール' }, lat: 1.3521, lon: 103.8198, tz: 'Asia/Singapore' }
  ];

  var HERO = {
    date: '1974-03-21', lat: 37.5665, lon: 126.9780, tz: 'Asia/Seoul',
    name: 'Seoul', slot: 'sunset'
  };

  /* 저장 비율 — 9:16(스토리·배경) / 4:5(인스타 피드). 높이만 다르고 폭은 1080 그대로다 */
  var RATIOS = {
    story: { w: 1080, h: 1920, label: 'save.sub' },
    feed: { w: 1080, h: 1350, label: 'save.subFeed' }
  };

  var state = {
    lang: 'en',
    mode: 'one',
    date: TODAY,
    tone: 'natural',
    ratio: 'story',
    edit: 'A',
    A: { city: null, hour: null, slot: null, note: '', level: null },
    B: { city: null, hour: null, slot: null, note: '', level: null },
    skyA: null,
    skyB: null,
    photo: null,
    sound: false,
    busy: { A: false, B: false },
    ready: null,
    heroUsed: false,
    mtab: 'place'
  };

  var seq = { A: 0, B: 0 };
  var renderSeq = { A: 0, B: 0 };
  var timers = {};

  /* ---------------------------------------------------------- 기본 유틸 */

  function $(id) { return document.getElementById(id); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function t(key, vars) { return I18.t(state.lang, key, vars); }
  function logErr(e) { if (window.console && console.warn) console.warn('[sky]', e); }
  /** Microsoft Clarity 커스텀 이벤트 — 스크립트가 없거나(광고차단·미니앱) 실패해도 조용히 넘어간다.
   *  NOTRACK(본인 테스트 트래픽 제외)이면 이벤트를 보내지 않는다. */
  function trackEvent(name) {
    if (NOTRACK) return;
    try {
      if (typeof window.clarity === 'function') window.clarity('event', name);
    } catch (e) { /* noop */ }
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ratioSpec() { return RATIOS[state.ratio] || RATIOS.story; }

  /* 클릭 즉시 로딩 표시를 먼저 페인트한 뒤 무거운 캔버스·기상 연산을 돌린다 (INP 지연 방지) */
  var rafFn = (typeof window !== 'undefined' && window.requestAnimationFrame)
    ? function (fn) { return window.requestAnimationFrame(fn); }
    : function (fn) { return setTimeout(fn, 16); };
  function afterPaint(fn) {
    rafFn(function () { setTimeout(fn, 0); });
  }
  /* 청크 렌더 조각을 다음 태스크로 넘긴다 — 한 태스크를 짧게 유지해 입력 지연(INP)을 막는다 */
  function nextSlice(fn) { setTimeout(fn, 0); }
  function nextIdleSlice(fn) {
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(function () { fn(); }, { timeout: 16 });
    } else {
      setTimeout(fn, 0);
    }
  }
  function nowMs() {
    return (window.performance && window.performance.now) ? window.performance.now() : Date.now();
  }
  function normQuery(s) {
    return String(s == null ? '' : s).trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function hhmm(h) {
    var m = Math.round(((h % 24) + 24) % 24 * 60) % 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  function parseHHMM(s) {
    if (!s || typeof s !== 'string' || s.indexOf(':') < 0) return null;
    var p = s.split(':');
    var h = parseInt(p[0], 10), m = parseInt(p[1], 10);
    if (isNaN(h) || isNaN(m)) return null;
    return h * 60 + m;
  }
  function hexToRgb(h) {
    h = String(h || '#000000').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
  }
  function rgbToHex(r, g, b) {
    function s(v) { var x = Math.round(clamp(v, 0, 255)).toString(16); return x.length < 2 ? '0' + x : x; }
    return '#' + s(r) + s(g) + s(b);
  }
  function lerpHex(a, b, x) {
    var A = hexToRgb(a), B = hexToRgb(b);
    return rgbToHex(A[0] + (B[0] - A[0]) * x, A[1] + (B[1] - A[1]) * x, A[2] + (B[2] - A[2]) * x);
  }
  function fmtTemp(v) { return SR.fmtTemp(v); }
  function fmtNum(v, d) { return SR.fmtNum(v, d); }

    function cityLabel(c) {
    if (!c) return '';
    if (c.chip) return c.chip.names[state.lang] || c.chip.names.en;
    return tidyName(c);
  }
  function tidyName(c) {
    var v = String(c.name || '').replace(/([A-Za-z])-si(?![A-Za-z])/g, '$1');
    if (!/^(south korea|korea|대한민국|한국)$/i.test(String(c.country || '').trim())) return v;
    return v.replace(/^([가-힣]{2,}?)(특별자치시|특별시|광역시|시)$/, '$1');
  }
  function countryLabel(c) {
    if (!c) return '';
    if (c.chip) return c.chip.country[state.lang] || c.chip.country.en;
    return c.country || '';
  }

  var DATE_FMT = {};
  function dateFull(iso) {
    var y = +iso.slice(0, 4), m = +iso.slice(5, 7), d = +iso.slice(8, 10);
    if (!DATE_FMT[state.lang]) {
      try {
        DATE_FMT[state.lang] = new Intl.DateTimeFormat(state.lang, {
          year: 'numeric', month: 'long', day: 'numeric', weekday: 'long'
        });
      } catch (e) { DATE_FMT[state.lang] = null; }
    }
    if (DATE_FMT[state.lang]) {
      try { return DATE_FMT[state.lang].format(new Date(y, m - 1, d)); } catch (e) { /* noop */ }
    }
    return iso;
  }
  function dateLabel(iso) {
    return iso.slice(0, 4) + '. ' + iso.slice(5, 7) + '. ' + iso.slice(8, 10);
  }

  /* ------------------------------------------------------------ 저장 */

  function store(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { logErr(e); } }
  function load(k) { try { var s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch (e) { return null; } }

  function persist() {
    store('sa.mode', state.mode);
    store('sa.date', state.date);
    store('sa.tone', state.tone);
    store('sa.a', { city: state.A.city, hour: state.A.hour, slot: state.A.slot, note: state.A.note, level: state.A.level });
    store('sa.b', { city: state.B.city, hour: state.B.hour, slot: state.B.slot, note: state.B.note, level: state.B.level });
    store('sa.photo', state.photo ? state.photo.palette : null);
  }

  /* ------------------------------------------------------------ 알림 */

  var toastTimer = null;
  function toast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3000);
  }

  /** 추적 제외 상태 확인 — 콘솔에는 현재 상태를 한 번만 남기고,
   *  ?notrack=1 / ?notrack=0 으로 상태가 바뀐 그 순간에만 작은 토스트를 띄운다. */
  function logNotrackState() {
    var notice = window.__saNotrackNotice;
    try {
      if (NOTRACK) {
        var why = NOTRACK_SOURCE === 'webdriver'
          ? 'automation (navigator.webdriver)'
          : 'sa_notrack=1';
        if (window.console && console.info) console.info('[sky] notrack: analytics disabled for this browser — ' + why);
        if (notice === 'on') toast(t('notrack.on'));
      } else if (notice === 'off') {
        if (window.console && console.info) console.info('[sky] notrack: analytics re-enabled for this browser');
        toast(t('notrack.off'));
      }
    } catch (e) { /* noop */ }
  }

  /* --------------------------------------------------- 하늘 → 화면 모델 */

  var SLOT_IDS = ['dawn', 'day', 'sunset', 'night'];

  function numOr(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function timelinePalette(sky, hour) {
    var tl = sky.timeline;
    if (!tl || tl.length < 2) return sky.palette;
    var h = clamp(hour, 0, 24);
    var idx = Math.min(Math.floor(h / 2), tl.length - 2);
    var x = (h - tl[idx].h) / 2;
    var a = tl[idx].pal, b = tl[idx + 1].pal;
    return [lerpHex(a[0], b[0], x), lerpHex(a[1], b[1], x), lerpHex(a[2], b[2], x), lerpHex(a[3], b[3], x)];
  }

  /**
   * 그 시각의 실제 기상값과 팔레트 — 서버가 준 hourly 24개 사이를 보간한다.
   * 슬라이더를 움직일 때 서버를 다시 부르지 않고 바로 이 값을 쓴다.
   */
  function hourlyAt(sky, hour) {
    var hl = sky && sky.hourly;
    if (!hl || hl.length < 2) return null;
    var h = clamp(hour, 0, 24);
    var i0 = Math.min(Math.floor(h), hl.length - 1);
    var i1 = Math.min(i0 + 1, hl.length - 1);
    var t = h - i0;
    var a = hl[i0], b = hl[i1];
    var near = t < 0.5 ? a : b;
    function mix(key, digits) {
      var m = Math.pow(10, digits || 0);
      var x = numOr(a[key]), y = numOr(b[key]);
      return Math.round((x + (y - x) * t) * m) / m;
    }
    var pal = sky.palette;
    if (a.pal && b.pal && a.pal.length >= 4 && b.pal.length >= 4) {
      pal = [lerpHex(a.pal[0], b.pal[0], t), lerpHex(a.pal[1], b.pal[1], t),
        lerpHex(a.pal[2], b.pal[2], t), lerpHex(a.pal[3], b.pal[3], t)];
    }
    return {
      code: near.code == null ? sky.weather_code : near.code,
      family: near.family || sky.family || 'clear',
      cloud: mix('cloud', 0),
      precip: mix('precip', 1),
      temp: mix('temp', 1),
      wind: mix('wind', 1),
      dew: a.dew != null && b.dew != null ? mix('dew', 1) : null,
      rh: a.rh != null && b.rh != null ? mix('rh', 0) : null,
      pres: a.pres != null && b.pres != null ? mix('pres', 1) : null,
      cl_low: a.cl_low != null && b.cl_low != null ? mix('cl_low', 0) : null,
      cl_mid: a.cl_mid != null && b.cl_mid != null ? mix('cl_mid', 0) : null,
      cl_high: a.cl_high != null && b.cl_high != null ? mix('cl_high', 0) : null,
      pal: pal
    };
  }

  function dataSourceLabel(sky) {
    var id = sky && sky.data_source_id;
    if (id === 'era5') return t('src.era5');
    if (id === 'icon') return t('src.icon');
    if (sky && sky.data_source) return String(sky.data_source);
    if (sky && (sky.source === 'forecast' || sky.source === 'forecast-auto')) return t('src.icon');
    return t('src.era5');
  }

  /** 포스터·미리보기 아래에 붙는 관측 근거 문장 */
  function provenanceText(sky, hour, view) {
    if (!sky) return '';
    var key = 'prov.tpl';
    if (!sky.hourly || sky.hourly_source === 'derived' || sky.hour_derived === true) key = 'prov.daily';
    else if (sky.hourly_source !== 'era5') key = 'prov.fcst';
    return t(key, {
      src: dataSourceLabel(sky),
      hour: hhmm(hour),
      cloud: (view && view.cloud != null) ? Math.round(view.cloud) : '—',
      precip: (view && view.precip != null) ? fmtNum(view.precip, 1) : '—'
    });
  }

  function slotAtHour(hour, sky) {
    var sr = sky.sunrise_min, ss = sky.sunset_min;
    if (sr == null || ss == null) return 'day';
    if (hour < sr / 60 - 1 || hour > ss / 60 + 1) return 'night';
    if (hour <= sr / 60 + 1.2) return 'dawn';
    if (hour >= ss / 60 - 1.6) return 'sunset';
    return 'day';
  }

  /* 아직 오지 않은 시간의 하늘은 보여 주지 않는다 — 그 도시의 지금까지만 */
  function nowInTz(tz) {
    var opt = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
    var parts;
    try {
      if (tz && tz !== 'auto') opt.timeZone = tz;
      parts = new Intl.DateTimeFormat('en-US', opt).formatToParts(new Date());
    } catch (e) {
      delete opt.timeZone;
      parts = new Intl.DateTimeFormat('en-US', opt).formatToParts(new Date());
    }
    var p = {};
    for (var i = 0; i < parts.length; i++) p[parts[i].type] = parts[i].value;
    return { date: p.year + '-' + p.month + '-' + p.day, hour: Number(p.hour) + Number(p.minute) / 60 };
  }
  function maxHour(sky) {
    var n = nowInTz(sky.timezone || sky.tz);
    if (sky.date < n.date) return 24;
    return sky.date === n.date ? n.hour : 0;
  }

  function resolvedSky(which) {
    var sky = which === 'A' ? state.skyA : state.skyB;
    if (!sky) return null;
    var st = which === 'A' ? state.A : state.B;
    var hour = Math.min((st.hour == null) ? (sky.hour == null ? 12 : sky.hour) : st.hour, maxHour(sky));
    var now = hourlyAt(sky, hour);
    var pal;
    if (which === 'A' && state.photo && state.photo.palette) pal = state.photo.palette;
    else pal = now ? now.pal : timelinePalette(sky, hour);

    var out = {};
    for (var k in sky) if (Object.prototype.hasOwnProperty.call(sky, k)) out[k] = sky[k];
    out.palette = pal;
    out.hour = hour;
    out.hour_label = hhmm(hour);
    out.slot = slotAtHour(hour, sky);
    out.slot_label = t('slot.' + out.slot);
    // 그 시각의 실제 구름·강수·기온 (슬라이더를 움직이면 즉시 바뀐다)
    if (now) {
      out.weather_code = now.code;
      out.family = now.family;
      out.cloud = now.cloud;
      out.precip = now.precip;
      out.wind = now.wind;
      out.hour_temp = now.temp;
      if (now.dew != null) out.dew = now.dew;
      if (now.rh != null) out.rh = now.rh;
      if (now.pres != null) out.pres = now.pres;
      if (now.cl_low != null) out.cl_low = now.cl_low;
      if (now.cl_mid != null) out.cl_mid = now.cl_mid;
      if (now.cl_high != null) out.cl_high = now.cl_high;
    } else {
      out.hour_temp = null;
    }
    out.weather = I18.weather(state.lang, out.weather_code, out.family);
    out.source_label = t('source.' + (sky.source === 'archive' ? 'archive' : 'forecast'));
    out.provenance = provenanceText(sky, hour, out);
    out.watermark = watermarkText();
    out.credit = t('prov.credit');
    out.city = cityLabel(st.city) || sky.city || '';
    out.country = countryLabel(st.city) || sky.country || '';
    out.admin1 = (st.city && st.city.admin1) || sky.admin1 || '';
    out.population = (st.city && st.city.population) || sky.population || 0;
    /* 천문 계산(달 출몰·위치·기울기)에 쓰는 관측자 좌표·타임존은
       서버 응답·로컬 상태·hero 어느 쪽이 와도 빠지지 않게 여기서 보장한다 */
    var clat = (st.city && st.city.lat != null) ? Number(st.city.lat) : NaN;
    var clon = (st.city && st.city.lon != null) ? Number(st.city.lon) : NaN;
    if (!isFinite(Number(out.lat)) || out.lat === null) out.lat = isFinite(clat) ? clat : HERO.lat;
    if (!isFinite(Number(out.lon)) || out.lon === null) out.lon = isFinite(clon) ? clon : HERO.lon;
    out.lat = Number(out.lat);
    out.lon = Number(out.lon);
    out.tz = out.tz || out.timezone || (st.city && st.city.tz) || 'auto';
    out.date_label = dateLabel(sky.date);
    out.date_full = dateFull(sky.date);
    // 문구도 그 시각의 날씨를 따라간다 (맑은 시각에 비 문구가 나오지 않도록)
    /* 밤에는 낮 얘기("파랗다" 등)를 하지 않는다 — 비·눈·안개 문구는 그대로 */
    var mood = (out.slot === 'night' && (out.family === 'clear' || out.family === 'partly' || out.family === 'cloud')) ? 'night' : out.family;
    var q = I18.quote(state.lang, mood, sky.quote_index == null ? 0 : sky.quote_index);
    out.quote = String(q || '').replace(/\{t\}/g, out.slot_label.toLowerCase());
    /* 사진을 쓰는 하늘이면, 그곳에서 찍은 게 아니라고 카드에 적는다 */
    out.photo_note = window.SkyRender.usesPhoto(out)
      ? t(window.SkyRender.isRealShot(out) ? 'prov.photoReal' : 'prov.photo') : '';
    return out;
  }

  function specLabels() {
    return {
      high: t('spec.high').toUpperCase(), low: t('spec.low').toUpperCase(),
      temp: t('spec.temp').toUpperCase(),
      cloud: t('spec.cloud').toUpperCase(), precip: t('spec.precip').toUpperCase(),
      wind: t('spec.wind').toUpperCase(), sun: t('spec.sun').toUpperCase(),
      highlow: t('spec.highlow').toUpperCase(), cloudprecip: t('spec.cloudprecip').toUpperCase(),
      coord: t('spec.coord').toUpperCase(), source: t('spec.source').toUpperCase()
    };
  }

  /* ---------------------------------------------------------------- 렌더 */

  /**
   * 화면 미리보기 — 1080×1920 을 CSS 로 줄이지 않고, 화면에 보이는 크기(9:16)에
   * devicePixelRatio 를 곱한 픽셀에 직접 그린다. (PC 1x 화면에서도 글씨가 1:1 로 선명)
   * 저장은 exportCanvas(1080×1920)가 맡는다.
   */
  function renderPlate(which, quality) {
    var cvs = $(which === 'A' ? 'plateA' : 'plateB');
    if (!cvs) return;
    var sky = resolvedSky(which);
    var full = !quality || quality >= 1;
    var ctx0 = cvs.getContext('2d');
    if (!sky) {
      ctx0.setTransform(1, 0, 0, 1, 0, 0);
      ctx0.clearRect(0, 0, cvs.width, cvs.height);
      return;
    }
    // 초안(드래그 중)은 더 낮은 해상도, 떼면 최소 2배 슈퍼샘플링으로(PC dpr=1 에서도 2분할 글씨가 또렷하게)
    var dpr = full ? Math.min(Math.max(window.devicePixelRatio || 1, 2), 2.5) : 0.45;
    var spec = ratioSpec();
    var cssW = Math.round(cvs.clientWidth || 0);
    var cssH = Math.round(cvs.clientHeight || 0);
    if (!cssW || !cssH) { cssW = 360; cssH = Math.round(360 * spec.h / spec.w); }   // 아직 화면에 없거나 숨김
    var W = Math.max(1, Math.round(cssW * dpr));
    var H = Math.max(1, Math.round(cssH * dpr));
    if (cvs.width !== W || cvs.height !== H) { cvs.width = W; cvs.height = H; }
    var ctx = cvs.getContext('2d');
    // 이 시점부터 render.js 는 논리 좌표 1080×(1920|1350) 으로 그린다
    ctx.setTransform(W / 1080, 0, 0, H / spec.h, 0, 0);
    if (SR.prepareCtx) SR.prepareCtx(ctx);
    /* 드래그 초안은 저해상도·저스무딩 — 풀 품질(q>=1)은 기존대로 high */
    if (!full) { try { ctx.imageSmoothingQuality = 'low'; } catch (e) { /* noop */ } }
    var st = which === 'A' ? state.A : state.B;
    var opts = {
      note: st.note, watermark: true, tone: state.tone, draft: !full,
      layout: state.ratio === 'feed' ? 'feed' : 'story',
      L: specLabels()
    };
    if (which === 'A' && state.photo) opts.tag = t('stage.fromPhoto');
    SR.drawStory(ctx, 1080, spec.h, sky, opts);
    if (which === 'A') paintDataNote(sky);
    preloadSkyImage(which);
  }

  /** 포스터 아래 한 줄 — 사진을 쓴 하늘과 그려 낸 하늘(맑은 밤 등)을 다르게 알린다 */
  function paintDataNote(sky) {
    var el = document.querySelector('.data-note');
    if (!el) return;
    var key = SR.usesPhoto(sky) ? 'stage.dataNote' : 'stage.dataNoteDrawn';
    el.setAttribute('data-i18n', key);
    el.textContent = t(key);
  }

  /** 화면 미리보기 캔버스를 재사용할 스테이징 캔버스 — 청크 풀렌더가 완성되면 한 번에 복사한다 */
  var stageCanvas = {};
  function getStageCanvas(which, W, H) {
    var c = stageCanvas[which];
    if (!c) { c = document.createElement('canvas'); stageCanvas[which] = c; }
    /* width/height 대입은 픽셀을 비우고 컨텍스트 상태(저장 스택·클립)까지 초기화한다 */
    c.width = W; c.height = H;
    return c;
  }

  /** 지금 하늘에 필요한 실사 사진만 먼저 받는다 (슬롯·날씨가 바뀌면 그 장도) */
  function preloadSkyImage(which) {
    if (!SR.preloadSkies || !SR.textureFor) return;
    var sky = resolvedSky(which);
    if (!sky) return;
    try { SR.preloadSkies([SR.textureFor(sky)]); } catch (e) { logErr(e); }
    /* 이 하늘에 얹힐 구름 텍스처 1~3장만 먼저 받는다 */
    try {
      if (SR.preloadClouds && SR.cloudIdsFor) SR.preloadClouds(SR.cloudIdsFor(sky));
    } catch (e) { logErr(e); }
  }

  /** 화면 크기가 바뀌면(PC 창 조절·회전·모드 전환) 해상도를 다시 맞춘다 */
  var resizeTimer = null;
  function onResize() {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      // PC↔모바일 경계를 넘으면 시트 탭 상태를 다시 맞힌다 (서랍 열림/닫힘 포함)
      if (isMobile()) setMTab(state.mtab);
      if (state.skyA) scheduleRender('A', 1);
      if (state.mode === 'two' && state.skyB) scheduleRender('B', 1);
    }, 160);
  }

  function renderAll(q) {
    renderPlate('A', q);
    if (state.mode === 'two') renderPlate('B', q);
  }

  var pendingDone = { A: null, B: null };
  var fullRun = { A: null, B: null };
  /**
   * 풀 품질 미리보기를 단계(청크)별로 그린다 — 스테이징 캔버스에 그린 뒤 완성되면 화면 캔버스로 복사한다.
   * 한 태스크가 짧아(≈9ms 예산) 메인 스레드를 오래 붙잡지 않는다. 완성 전에 새 렌더가 요청되면 중간에 멈춘다.
   */
  function startFullRender(which, token) {
    var cvs = $(which === 'A' ? 'plateA' : 'plateB');
    if (!cvs) { finishFullRender(which); return; }
    var sky = resolvedSky(which);
    var ctx0 = cvs.getContext('2d');
    if (!sky) {
      ctx0.setTransform(1, 0, 0, 1, 0, 0);
      ctx0.clearRect(0, 0, cvs.width, cvs.height);
      finishFullRender(which);
      return;
    }
    var dpr = Math.min(Math.max(window.devicePixelRatio || 1, 2), 2.5);
    var spec = ratioSpec();
    var cssW = Math.round(cvs.clientWidth || 0);
    var cssH = Math.round(cvs.clientHeight || 0);
    if (!cssW || !cssH) { cssW = 360; cssH = Math.round(360 * spec.h / spec.w); }
    var W = Math.max(1, Math.round(cssW * dpr));
    var H = Math.max(1, Math.round(cssH * dpr));
    var stage = getStageCanvas(which, W, H);
    var sctx = stage.getContext('2d');
    if (SR.prepareCtx) SR.prepareCtx(sctx);
    sctx.setTransform(W / 1080, 0, 0, H / spec.h, 0, 0);
    var st = which === 'A' ? state.A : state.B;
    var opts = {
      note: st.note, watermark: true, tone: state.tone, draft: false,
      layout: state.ratio === 'feed' ? 'feed' : 'story',
      L: specLabels()
    };
    if (which === 'A' && state.photo) opts.tag = t('stage.fromPhoto');
    if (which === 'A') paintDataNote(sky);
    preloadSkyImage(which);
    var steps = SR.buildStorySteps(sctx, 1080, spec.h, sky, opts);
    fullRun[which] = SR.runStepsChunked(steps, nextSlice, function () {
      if (token !== renderSeq[which]) return;
      if (cvs.width !== W || cvs.height !== H) { cvs.width = W; cvs.height = H; }
      var dctx = cvs.getContext('2d');
      dctx.setTransform(1, 0, 0, 1, 0, 0);
      dctx.globalCompositeOperation = 'source-over';
      dctx.globalAlpha = 1;
      dctx.clearRect(0, 0, W, H);
      dctx.drawImage(stage, 0, 0);
      finishFullRender(which);
    }, function () { return token !== renderSeq[which]; }, 9);
  }
  function finishFullRender(which) {
    var cb = pendingDone[which];
    pendingDone[which] = null;
    if (cb) cb();
  }
  /** 무거운 캔버스 그리기를 다음 페인트 뒤로 미룬다 — 같은 판에 겹쳐 부르면 마지막 것만 그린다.
   *  · 풀 품질(1 이상): 단계별 청크 렌더(startFullRender) — 긴 태스크 없이 그린다
   *  · 초안(<1): 가벼운 저해상도 초안을 한 번에 그린다 (슬라이더 드래그 중)
   *  뒤에 예약된 그리기가 앞의 콜백(로딩 해제 등)을 잃지 않도록 pendingDone 에 모아 둔다. */
  function scheduleRender(which, quality, done) {
    if (done) pendingDone[which] = done;
    var id = ++renderSeq[which];
    var full = !quality || quality >= 1;
    if (full) {
      afterPaint(function () {
        if (id !== renderSeq[which]) return;
        try {
          startFullRender(which, id);
        } catch (e) {
          logErr(e);
          finishFullRender(which);
        }
      });
    } else {
      /* 드래그 중 초안은 ~60ms 간격으로 합쳐서 그린다 — 손가락을 따라오는 반응은 유지하면서 프레임 작업을 줄인다 */
      var dm = draftMeta[which];
      if (dm.timer) { clearTimeout(dm.timer); dm.timer = null; }
      var waitDraft = Math.max(0, 60 - (nowMs() - dm.last));
      var runDraft = function () {
        dm.timer = null;
        if (id !== renderSeq[which]) return;
        dm.last = nowMs();
        afterPaint(function () {
          if (id !== renderSeq[which]) return;
          try {
            renderPlate(which, quality);
          } catch (e) {
            logErr(e);
          } finally {
            finishFullRender(which);
          }
        });
      };
      if (waitDraft > 0) dm.timer = setTimeout(runDraft, waitDraft);
      else runDraft();
    }
    return id;
  }
  var draftMeta = { A: { last: 0, timer: null }, B: { last: 0, timer: null } };

  /* ------------------------------------------------------------ 하루 바 */

  /* 하늘·언어가 그대로면 그라데이션·일출일몰 눈금 DOM 을 다시 만들지 않는다 (슬라이더 드래그 중 DOM 비용 제거) */
  var barCache = { A: {}, B: {} };
  function updateBar(which) {
    var sky = which === 'A' ? state.skyA : state.skyB;
    var st = which === 'A' ? state.A : state.B;
    var fill = $(which === 'A' ? 'barFillA' : 'barFillB');
    var now = $(which === 'A' ? 'barNowA' : 'barNowB');
    var ticks = $(which === 'A' ? 'barTicksA' : 'barTicksB');
    var sun = $(which === 'A' ? 'sunlineA' : 'sunlineB');
    var range = $(which === 'A' ? 'hourA' : 'hourB');
    var lab = $(which === 'A' ? 'hourLabelA' : 'hourLabelB');
    if (!fill || !sky) return;
    var cache = barCache[which] || (barCache[which] = {});

    if (cache.sky !== sky || cache.lang !== state.lang) {
      if (sky.timeline && sky.timeline.length > 1) {
        var stops = [];
        for (var i = 0; i < sky.timeline.length; i++) {
          stops.push(sky.timeline[i].pal[2] + ' ' + Math.round(i / (sky.timeline.length - 1) * 100) + '%');
        }
        fill.style.background = 'linear-gradient(90deg,' + stops.join(',') + ')';
      }
      var sr = parseHHMM(sky.sunrise), ss = parseHHMM(sky.sunset);
      var html = '';
      if (sr != null && ss != null) {
        html += '<b style="left:' + (sr / 1440 * 100) + '%"></b><span style="left:' + (sr / 1440 * 100) + '%">' + t('sun.rise') + '</span>';
        html += '<b style="left:' + (ss / 1440 * 100) + '%"></b><span style="left:' + (ss / 1440 * 100) + '%">' + t('sun.set') + '</span>';
        if (sun) {
          var txt = t('sun.rise') + ' ' + sky.sunrise + ' · ' + t('sun.set') + ' ' + sky.sunset;
          if (sky.sunrise_min != null && sky.sunset_min != null) {
            var mins = sky.sunset_min - sky.sunrise_min;
            if (mins > 0) {
              var hh = Math.floor(mins / 60), mm = mins % 60;
              txt += ' · ' + t('sun.day') + ' ' +
                (state.lang === 'en' ? (hh + t('sun.h') + (mm ? ' ' + mm + t('sun.m') : ''))
                                     : (hh + t('sun.h') + ' ' + pad2(mm) + t('sun.m')));
            }
          }
          sun.textContent = txt;
        }
      } else if (sun) sun.textContent = '';
      if (ticks) ticks.innerHTML = html;
      cache.sky = sky; cache.lang = state.lang;
    }

    var hour = (st.hour == null) ? (sky.hour || 12) : st.hour;
    var pct = clamp(hour / 24 * 100, 0, 100);
    if (cache.pct !== pct) { if (now) now.style.left = pct + '%'; cache.pct = pct; }
    var labTxt = hhmm(hour);
    if (lab && cache.lab !== labTxt) { lab.textContent = labTxt; cache.lab = labTxt; }
    var rangeVal = String(Math.round(hour * 60));
    if (range && cache.rangeVal !== rangeVal) { range.value = rangeVal; cache.rangeVal = rangeVal; }

    var bar = $(which === 'A' ? 'skybarA' : 'skybarB');
    var opa = (which === 'A' && state.photo) ? '0.4' : '1';
    if (bar && cache.opa !== opa) { bar.style.opacity = opa; cache.opa = opa; }
  }

  /* ------------------------------------------------------------ 시간대 */

  function sunriseHour(sky) { var m = parseHHMM(sky.sunrise); return m == null ? 6 : m / 60; }
  function sunsetHour(sky) { var m = parseHHMM(sky.sunset); return m == null ? 18 : m / 60; }
  function slotHour(sky, id) {
    var sr = sunriseHour(sky), ss = sunsetHour(sky);
    if (id === 'dawn') return Math.max(0.1, sr + 0.18);
    if (id === 'day') return clamp(sr + (ss - sr) * 0.62, 12.2, 16.5);
    if (id === 'sunset') return Math.max(0.1, ss - 0.22);
    var anti = ((ss + 24 + sr) / 2) % 24;
    return (anti >= 0 && anti <= 4.2) ? Math.max(0.25, anti) : 23.65;
  }

  function buildSlots(which) {
    var host = $(which === 'A' ? 'slotA' : 'slotB');
    if (!host) return;
    host.innerHTML = '';
    SLOT_IDS.forEach(function (id) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'seg';
      b.textContent = t('slot.' + id);
      b.setAttribute('data-slot', id);
      b.addEventListener('click', function () {
        var st = which === 'A' ? state.A : state.B;
        st.slot = id;
        var sky = which === 'A' ? state.skyA : state.skyB;
        st.hour = sky ? Math.min(slotHour(sky, id), maxHour(sky)) : null;
        markSlots(which);
        if (sky) { updateBar(which); scheduleRender(which, 1); updateSoundState(); persist(); syncUrl(); }
        else loadSky(which);
      });
      host.appendChild(b);
    });
    markSlots(which);
  }

  function markSlots(which) {
    var sky = which === 'A' ? state.skyA : state.skyB;
    var st = which === 'A' ? state.A : state.B;
    var host = $(which === 'A' ? 'slotA' : 'slotB');
    if (!host) return;
    var active = st.slot;
    if (!active && sky && st.hour != null) active = slotAtHour(st.hour, sky);
    var kids = host.children;
    for (var i = 0; i < kids.length; i++) {
      var on = kids[i].getAttribute('data-slot') === active;
      var cls = 'seg' + (on ? ' is-on' : '');
      if (kids[i].className !== cls) kids[i].className = cls;
      kids[i].disabled = !!sky && slotHour(sky, kids[i].getAttribute('data-slot')) > maxHour(sky);
    }
  }

  /* --------------------------------------------------------------- 톤 */

  function buildTones() {
    var host = $('tones');
    if (!host) return;
    host.innerHTML = '';
    (SR.TONES || ['natural']).forEach(function (id) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'tone' + (state.tone === id ? ' is-on' : '');
      b.textContent = t('tone.' + id);
      b.addEventListener('click', function () {
        state.tone = id;
        buildTones();
        scheduleRender('A', 1);
        if (state.mode === 'two') scheduleRender('B', 1);
        persist();
        syncUrl();
      });
      host.appendChild(b);
    });
  }

  /* -------------------------------------------------------------- 칩 */

  /** 포스터 문구 예시 칩 — 누르면 입력창에 바로 채우고 포스터를 다시 그린다 */
  var NOTE_CHIPS = ['born', 'met', 'wed', 'trip'];

  function buildNoteChips(which) {
    var host = $(which === 'A' ? 'noteChipsA' : 'noteChipsB');
    if (!host) return;
    host.innerHTML = '';
    NOTE_CHIPS.forEach(function (key) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = t('notechip.' + key);
      b.setAttribute('data-note', key);
      b.addEventListener('click', function () { applyNoteChip(which, key); });
      host.appendChild(b);
    });
  }

  function applyNoteChip(which, key) {
    var input = $(which === 'A' ? 'noteA' : 'noteB');
    var st = which === 'A' ? state.A : state.B;
    var text = String(t('notechip.' + key + 'Text') || '').slice(0, 24);
    st.note = text;
    if (input) input.value = text;
    scheduleRender(which, 1);
    persist();
  }

  function buildChips(which) {
    var host = $(which === 'A' ? 'chipsA' : 'chipsB');
    if (!host) return;
    host.innerHTML = '';
    CHIPS.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = c.names[state.lang] || c.names.en;
      b.setAttribute('data-chip', c.id);
      b.addEventListener('click', function () { pickCity(which, chipToCity(c)); });
      host.appendChild(b);
    });
    markChips(which);
  }

  function markChips(which) {
    var host = $(which === 'A' ? 'chipsA' : 'chipsB');
    var st = which === 'A' ? state.A : state.B;
    if (!host) return;
    var id = (st.city && st.city.chip) ? st.city.chip.id : null;
    var kids = host.children;
    for (var i = 0; i < kids.length; i++) {
      kids[i].className = 'chip' + (id && kids[i].getAttribute('data-chip') === id ? ' is-on' : '');
    }
  }

  function chipToCity(c) {
    return {
      chip: c,
      name: c.names[state.lang] || c.names.en,
      country: c.country[state.lang] || c.country.en,
      lat: c.lat, lon: c.lon, tz: c.tz
    };
  }

  function pickCity(which, c) {
    var st = which === 'A' ? state.A : state.B;
    st.city = c;
    st.level = null;          /* 도시가 바뀌면 빛공해 등급은 서버가 다시 정한다 */
    /* 이전 검색·불러오기가 뒤늦게 도착해 새 도시를 덮지 않게 취소한다 */
    clearTimeout(searchTimers[which]);
    searchSeq[which]++;
    hideList(which);
    var input = $(which === 'A' ? 'cityA' : 'cityB');
    if (input) input.value = cityLabel(c);
    markChips(which);
    updateSplitSwitch();
    setBusy(which, true);      /* 클릭 즉시 로딩 상태를 먼저 보여 준다 */
    loadSky(which);
  }

  /* --------------------------------------------------------- 도시 검색 */

  var searchTimers = {};
  var searchSeq = { A: 0, B: 0 };
  var listQuery = { A: '', B: '' };     /* 지금 목록이 어떤 검색어의 결과인지 */

  function hideList(which) {
    var el = $(which === 'A' ? 'listA' : 'listB');
    var inp = $(which === 'A' ? 'cityA' : 'cityB');
    if (el) { el.hidden = true; el.innerHTML = ''; }
    if (inp) inp.setAttribute('aria-expanded', 'false');
    listQuery[which] = '';
  }

  function cityFromResult(c) {
    return {
      chip: null, name: c.name, country: c.country || '', admin1: c.admin1 || '',
      lat: c.lat, lon: c.lon, tz: c.tz || 'auto', population: c.population || 0
    };
  }

  function renderList(which, items, q) {
    var el = $(which === 'A' ? 'listA' : 'listB');
    var inp = $(which === 'A' ? 'cityA' : 'cityB');
    if (!el) return;
    el.innerHTML = '';
    if (!items.length) {
      var d = document.createElement('div');
      d.className = 'c-empty';
      d.textContent = t('city.empty');
      el.appendChild(d);
    } else {
      items.forEach(function (c) {
        var b = document.createElement('button');
        b.type = 'button';
        var n = document.createElement('span');
        n.className = 'c-name';
          n.textContent = tidyName(c);
        var m = document.createElement('span');
        m.className = 'c-meta';
        m.textContent = [c.admin1 && c.admin1 !== c.name ? c.admin1 : '', c.country || ''].filter(Boolean).join(' · ');
        b.appendChild(n);
        b.appendChild(m);
        b.addEventListener('click', function () { pickCity(which, cityFromResult(c)); });
        el.appendChild(b);
      });
    }
    el.hidden = false;
    if (inp) inp.setAttribute('aria-expanded', 'true');
    listQuery[which] = normQuery(q);
  }

  function searchCities(which, q, tok) {
    fetch('api/cities?q=' + encodeURIComponent(q) + '&lang=' + state.lang)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (tok != null && tok !== searchSeq[which]) return;
        var inp = $(which === 'A' ? 'cityA' : 'cityB');
        if (inp && normQuery(inp.value) !== normQuery(q)) return;   /* 입력이 바뀌면 옛 결과를 버린다 */
        if (!j || !j.ok) throw new Error('search failed');
        renderList(which, j.results || [], q);
      })
      .catch(function (e) {
        if (tok != null && tok !== searchSeq[which]) return;
        logErr(e);
        renderList(which, [], q);
      });
  }

  /** 검색창에 직접 입력한 도시명으로 최신 지오코딩 좌표를 다시 조회해 첫 결과로 바꾼다 */
  function resolveCityByName(which, q) {
    var tok = ++searchSeq[which];
    clearTimeout(searchTimers[which]);
    hideList(which);
    setBusy(which, true);
    afterPaint(function () {
      if (tok !== searchSeq[which]) return;
      fetch('api/cities?q=' + encodeURIComponent(q) + '&lang=' + state.lang)
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (tok !== searchSeq[which]) return;
          var list = (j && j.results) || [];
          if (!j || !j.ok || !list.length) { setBusy(which, false); toast(t('city.empty')); return; }
          pickCity(which, cityFromResult(list[0]));
        })
        .catch(function (e) {
          if (tok !== searchSeq[which]) return;
          logErr(e);
          setBusy(which, false);
          toast(t('err.network'));
        });
    });
  }

  /**
   * 검색창의 현재 글자로 도시를 확정한다.
   *  1) 자동완성 목록이 지금 입력값의 결과면 첫 항목(명시적으로 고른 좌표)을 쓴다
   *  2) 이미 선택된 도시와 입력값이 정확히 같으면 좌표를 다시 묻지 않고 유지한다
   *  3) 직접 입력한 이름은 지오코딩을 새로 조회한다 (옛 lat/lon 캐시를 쓰지 않는다)
   */
  function commitCityInput(which, force) {
    var input = $(which === 'A' ? 'cityA' : 'cityB');
    var st = which === 'A' ? state.A : state.B;
    if (!input) return;
    var q = input.value.trim();
    if (!q) { hideList(which); toast(t('err.bad_coords')); setBusy(which, false); return; }
    var list = $(which === 'A' ? 'listA' : 'listB');
    if (list && !list.hidden && listQuery[which] === normQuery(q)) {
      var first = list.firstChild;
      if (first && typeof first.click === 'function' && first.className !== 'c-empty') {
        first.click();
        return;
      }
      hideList(which);
      toast(t('city.empty'));
      return;
    }
    if (st.city && normQuery(cityLabel(st.city)) === normQuery(q)) {
      hideList(which);
      if (force || !(which === 'A' ? state.skyA : state.skyB)) loadSky(which);
      return;
    }
    resolveCityByName(which, q);
  }

  /* ------------------------------------------------------------- 불러오기 */

  function setBusy(which, on) {
    state.busy[which] = on;
    var fig = $(which === 'A' ? 'figA' : 'figB');
    if (fig) {
      fig.className = 'plate' + (on ? ' is-busy' : '');
      fig.setAttribute('aria-busy', on ? 'true' : 'false');
    }
    var note = $('stageNote');
    if (note) {
      if (state.busy.A || state.busy.B) note.textContent = t('stage.loading');
      else note.textContent = stageNoteText();
    }
  }

  function stageNoteText() {
    if (state.mode === 'two') return t('stage.two');
    var sky = state.skyA;
    if (!sky) return '';
    if (state.heroUsed) return t('stage.archive');
    return '';
  }

  function loadSky(which) {
    var st = which === 'A' ? state.A : state.B;
    var input = $(which === 'A' ? 'cityA' : 'cityB');
    /* 검색창에 다른 도시명이 입력돼 있으면 옛 좌표로 그리지 않고 지오코딩부터 다시 한다 */
    if (input && input.value.trim() && (!st.city || normQuery(input.value) !== normQuery(cityLabel(st.city)))) {
      resolveCityByName(which, input.value.trim());
      return;
    }
    if (!st.city) { toast(t('err.bad_coords')); setBusy(which, false); return; }
    var hour = (st.hour == null) ? null : st.hour;
    var url = 'api/sky?date=' + encodeURIComponent(state.date) +
      '&lat=' + st.city.lat + '&lon=' + st.city.lon +
      '&tz=' + encodeURIComponent(st.city.tz || 'auto') +
      '&time_slot=' + encodeURIComponent(st.slot || 'day') +
      (hour == null ? '' : '&hour=' + hour.toFixed(2)) +
            '&name=' + encodeURIComponent(st.city.chip ? cityLabel(st.city) : st.city.name || '') +
      '&country=' + encodeURIComponent(countryLabel(st.city)) +
      /* 빛공해 등급 — 공유 링크로 받은 값(au/bu)이 있으면 그대로, 없으면 서버가 좌표·인구로 정한다 */
      (st.level == null ? '' : '&level=' + st.level) +
      (st.city.population ? '&pop=' + encodeURIComponent(st.city.population) : '');
    var token = ++seq[which];
    renderSeq[which]++;              /* 대기 중이던 옛 캔버스 그리기는 버린다 */
    setBusy(which, true);            /* 로딩 상태를 먼저 칠하고 */
    afterPaint(function () {         /* 다음 페인트 뒤에 기상 요청·캔버스 연산을 돌린다 */
      if (token !== seq[which]) return;
      fetch(url)
        .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
        .then(function (res) {
          if (token !== seq[which]) return;
          var j = res.body;
          if (!j || j.ok !== true) {
            var code = (j && j.error) || null;
            throw new Error(code ? t('err.' + code) : ((j && j.message) || t('err.generic')));
          }
          applySky(which, j, token);
        })
        .catch(function (e) {
          if (token !== seq[which]) return;
          logErr(e);
          setBusy(which, false);
          var msg = String(e && e.message || '');
          if (!msg || msg === 'Failed to fetch' || msg.indexOf('NetworkError') >= 0) msg = t('err.network');
          toast(msg.slice(0, 120));
        });
    });
  }

  function applySky(which, sky, token) {
    if (which === 'A') state.skyA = sky; else state.skyB = sky;
    var st = which === 'A' ? state.A : state.B;
    if (!st.city) {
      st.city = { chip: null, name: sky.city || '', country: sky.country || '', lat: sky.lat, lon: sky.lon, tz: sky.timezone };
    } else {
      st.city.lat = sky.lat; st.city.lon = sky.lon; st.city.tz = sky.timezone;
    }
    if (typeof sky.pollution_code === 'number') st.level = sky.pollution_code;
    if (st.slot && st.hour == null) st.hour = slotHour(sky, st.slot);
    else if (st.hour == null) st.hour = sky.hour == null ? 12 : sky.hour;
    st.hour = Math.min(st.hour, maxHour(sky));

    var input = $(which === 'A' ? 'cityA' : 'cityB');
    if (input && document.activeElement !== input) input.value = cityLabel(st.city);
    markChips(which);
    updateChipFade();
    updateSplitSwitch();
    markSlots(which);
    updateBar(which);
    /* 무거운 포스터 그리기는 다음 페인트 뒤로 — 로딩 표시가 먼저 화면에 찍힌다 */
    scheduleRender(which, 1, function () {
      if (token == null || token === seq[which]) setBusy(which, false);
    });
    if (which === 'A') {
      document.documentElement.style.setProperty('--accent', sky.accent || '#B08A4A');
      state.heroUsed = false;
    }
    var note = $('stageNote');
    if (note) note.textContent = stageNoteText();
    updateDiff();
    updateSoundState();
    persist();
    syncUrl();
    trackEvent('generate_sky');
  }

  function updateDiff() {
    var box = $('diff');
    if (!box) return;
    if (state.mode !== 'two' || !state.skyA || !state.skyB) {
      if (!box.hidden) box.hidden = true;
      if (box.innerHTML) box.innerHTML = '';
      return;
    }
    var a = resolvedSky('A'), b = resolvedSky('B');
    var parts = [];
    parts.push('<span><i style="background:' + a.palette[2] + '"></i>' + a.city + ' ' + fmtTemp(a.temp_max) + '</span>');
    parts.push('<span><i style="background:' + b.palette[2] + '"></i>' + b.city + ' ' + fmtTemp(b.temp_max) + '</span>');
    // 어느 숫자가 어느 도시 것인지 한눈에 — 도시 이름을 값 앞에 붙인다
    parts.push('<span>' + a.city + ' ' + t('diff.cloud') + ' ' + Math.round(a.cloud) + '% · ' +
      b.city + ' ' + t('diff.cloud') + ' ' + Math.round(b.cloud) + '%</span>');
    parts.push('<span>' + a.city + ' ' + fmtNum(a.precip, 1) + ' · ' +
      b.city + ' ' + fmtNum(b.precip, 1) + ' mm</span>');
    box.innerHTML = parts.join('');
    box.hidden = false;
  }

  /* ------------------------------------------------------------- 모드 */

  /** 2분할이면 body 에 is-two 를 단다 — PC(900px~)에서 카드 두 장이 들어가도록
   *  왼쪽 칼럼 폭을 넓히는 CSS 스위치 (1분할은 예전 그대로) */
  function syncModeClass() {
    if (typeof document === 'undefined' || !document.body) return;
    if (state.mode === 'two') document.body.classList.add('is-two');
    else document.body.classList.remove('is-two');
  }

  function setMode(m) {
    state.mode = m;
    var one = m === 'one';
    $('modeOne').className = 'mode-btn' + (one ? ' is-on' : '');
    $('modeTwo').className = 'mode-btn' + (one ? '' : ' is-on');
    $('modeOne').setAttribute('aria-pressed', one ? 'true' : 'false');
    $('modeTwo').setAttribute('aria-pressed', one ? 'false' : 'true');
    $('figB').hidden = one;
    $('blockB').hidden = one;
    if ($('noteBField')) $('noteBField').hidden = one;
    $('plates').className = 'plates' + (one ? '' : ' two');
    syncModeClass();
    updateSaveSub();
    $('stageNote').textContent = stageNoteText();
    updateDiff();
    updateSplitSwitch();
    if (!one) {
      if (!state.B.city) state.B.city = state.A.city;
      if (!state.skyB && state.B.city) { setBusy('B', true); loadSky('B'); }
      else if (state.skyB) { updateBar('B'); scheduleRender('B', 1); }
    }
    // 모드가 바뀌면 A 카드 크기도 달라진다 — 새 크기 해상도로 다시 그린다
    if (state.skyA) scheduleRender('A', 1);
    persist();
    syncUrl();
  }

  /* ------------------------------------------- 모바일 3탭 시트 */

  /* 하단 시트 탭 — 날짜·도시 / 시간대 / 톤·문구.
     DOM 은 PC 와 똑같이 두고, data-mtab 속성과 CSS 로 지금 탭의 항목만 보여 준다.
     시간 슬라이더(#hourA)와 톤·문구는 #moreBox 서랍 안에 있으므로,
     모바일에서는 서랍 손잡이를 숨기고 탭에 맞춰 자동으로 여닫는다. */
  var MTABS = ['place', 'time', 'style'];
  var mqMobile = (typeof window !== 'undefined' && window.matchMedia)
    ? window.matchMedia('(max-width: 768px)') : null;

  function isMobile() { return !!(mqMobile && mqMobile.matches); }

  function setMTab(id) {
    if (MTABS.indexOf(id) < 0) id = 'place';
    state.mtab = id;
    var panel = document.querySelector('section.panel');
    if (panel) panel.setAttribute('data-mtab', id);
    var host = $('mTabs');
    if (host) {
      var btns = host.querySelectorAll('.m-tab');
      for (var i = 0; i < btns.length; i++) {
        var on = btns[i].getAttribute('data-tab') === id;
        btns[i].className = 'm-tab' + (on ? ' is-on' : '');
        btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
      }
    }
    syncMoreForTab(id);
  }

  /** 탭이 서랍을 대신 연다 — 시간대·톤·문구는 펼친 채로 바로 보이게 (PC 에서는 손대지 않는다) */
  function syncMoreForTab(id) {
    if (!isMobile()) return;
    var box = $('moreBox');
    if (box) box.open = (id === 'time' || id === 'style');
  }

  /* -------------------------------------------------------------- 언어 */

  function setLang(lang, rerender) {
    if (I18.LANGS.indexOf(lang) < 0) lang = 'en';
    state.lang = lang;
    try { localStorage.setItem(LANG_KEY, lang); } catch (e) { /* noop */ }
    document.documentElement.lang = lang;
    document.title = t('meta.title');
    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', t('meta.desc'));
    I18.apply(document, lang);

    var btns = document.querySelectorAll('.lang-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].className = 'lang-btn' + (btns[i].getAttribute('data-lang') === lang ? ' is-on' : '');
    }
    // 동적 요소들
    buildChips('A'); buildChips('B');
    buildNoteChips('A'); buildNoteChips('B');
    buildSlots('A'); buildSlots('B');
    buildTones();
    buildQuickDates();
    var a = $('cityA'), b = $('cityB');
    if (a) a.value = state.A.city ? cityLabel(state.A.city) : '';
    if (b) b.value = state.B.city ? cityLabel(state.B.city) : '';
    updateSaveSub();
    updateSplitSwitch();
    updateChipFade();
    $('stageNote').textContent = stageNoteText();
    if (state.A.note === '' && $('noteA')) $('noteA').value = '';
    updateBar('A');
    if (state.skyB) updateBar('B');
    updateDiff();
    updateSoundState();
    if (rerender !== false) {
      scheduleRender('A', 1);
      if (state.mode === 'two') scheduleRender('B', 1);
    }
    syncUrl();
  }

  /* ------------------------------------------------------------ 사운드 */

  var Sound = (function () {
    var ctx = null, master = null, nodes = [], current = null;

    function supported() { return !!(window.AudioContext || window.webkitAudioContext); }
    function ensure() {
      if (!supported()) throw new Error('unsupported');
      if (!ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.0001;
        master.connect(ctx.destination);
      }
      if (ctx.state === 'suspended' && ctx.resume) ctx.resume();
      return ctx;
    }
    function noiseBuffer(seconds) {
      var len = Math.floor(ctx.sampleRate * seconds);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = buf.getChannelData(0);
      var last = 0;
      for (var i = 0; i < len; i++) {
        var w = Math.random() * 2 - 1;
        last = (last + 0.02 * w) / 1.02;
        d[i] = w * 0.55 + last * 0.9;
      }
      return buf;
    }
    function src() {
      var s = ctx.createBufferSource();
      s.buffer = noiseBuffer(4);
      s.loop = true;
      s.start(0);
      nodes.push(s);
      return s;
    }
    function lfo(rate, depth, target) {
      var o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = rate;
      g.gain.value = depth;
      o.connect(g);
      g.connect(target);
      o.start(0);
      nodes.push(o); nodes.push(g);
      return o;
    }
    function build(type) {
      var out = ctx.createGain();
      out.gain.value = 0.9;
      out.connect(master);
      var s, f, g, s2, f2, g2, o;
      if (type === 'rain') {
        s = src(); f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 0.55;
        g = ctx.createGain(); g.gain.value = 0.5;
        s.connect(f); f.connect(g); g.connect(out);
        s2 = src(); f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = 420;
        g2 = ctx.createGain(); g2.gain.value = 0.45;
        s2.connect(f2); f2.connect(g2); g2.connect(out);
        lfo(0.13, 0.12, g.gain);
      } else if (type === 'wind') {
        s = src(); f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 1.4;
        g = ctx.createGain(); g.gain.value = 0.55;
        s.connect(f); f.connect(g); g.connect(out);
        lfo(0.06, 300, f.frequency);
        lfo(0.09, 0.22, g.gain);
      } else if (type === 'night') {
        o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 98;
        g = ctx.createGain(); g.gain.value = 0.045;
        o.connect(g); g.connect(out); o.start(0); nodes.push(o); nodes.push(g);
        o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 147;
        g = ctx.createGain(); g.gain.value = 0.028;
        o.connect(g); g.connect(out); o.start(0); nodes.push(o); nodes.push(g);
        s = src(); f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 380; f.Q.value = 0.8;
        g = ctx.createGain(); g.gain.value = 0.16;
        s.connect(f); f.connect(g); g.connect(out);
        lfo(0.05, 0.09, g.gain);
      } else {
        s = src(); f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 780; f.Q.value = 0.7;
        g = ctx.createGain(); g.gain.value = 0.22;
        s.connect(f); f.connect(g); g.connect(out);
        lfo(0.11, 0.13, g.gain);
        s2 = src(); f2 = ctx.createBiquadFilter(); f2.type = 'highpass'; f2.frequency.value = 2600;
        g2 = ctx.createGain(); g2.gain.value = 0.05;
        s2.connect(f2); f2.connect(g2); g2.connect(out);
      }
      return out;
    }
    function stop() {
      if (!ctx) return;
      var n = nodes.slice();
      nodes = [];
      try {
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(master.gain.value || 0.0001, ctx.currentTime);
        master.gain.linearRampToValueAtTime(0.0001, ctx.currentTime + 0.25);
      } catch (e) { /* noop */ }
      setTimeout(function () {
        n.forEach(function (node) {
          try { if (node.stop) node.stop(0); if (node.disconnect) node.disconnect(); } catch (e) { /* noop */ }
        });
      }, 320);
      current = null;
    }
    function play(type) {
      try {
        ensure();
        if (current === type) return true;
        stop();
        current = type;
        build(type);
        master.gain.cancelScheduledValues(ctx.currentTime);
        master.gain.setValueAtTime(0.0001, ctx.currentTime);
        master.gain.linearRampToValueAtTime(0.34, ctx.currentTime + 0.6);
        return true;
      } catch (e) {
        logErr(e);
        current = null;
        return false;
      }
    }
    return { supported: supported, play: play, off: stop };
  })();

  var SOUND_KEY = { clear: 'sea', rain: 'rain', wind: 'wind', night: 'night' };

  function soundTypeAt(hour, sky) {
    var fam = sky.family || 'clear', p = sky.precip || 0;
    var sr = sunriseHour(sky), ss = sunsetHour(sky);
    var night = (hour < sr - 1 || hour > ss + 1);
    if (p >= 0.2 && (fam === 'rain' || fam === 'storm')) return 'rain';
    if (night) return 'night';
    if (fam === 'snow' || fam === 'cloud' || fam === 'fog') return 'wind';
    if ((sky.wind || 0) >= 25) return 'wind';
    return 'clear';
  }

  function updateSoundState() {
    var sky = resolvedSky('A');
    var btn = $('soundBtn');
    if (!btn) return;
    var type = sky ? soundTypeAt(sky.hour, sky) : 'clear';
    if (state.sound && sky) {
      if (!Sound.play(type)) {
        state.sound = false;
        soundPaint('sound.unsupported');
        toast(t('sound.unsupported'));
        return;
      }
    }
    soundPaint(state.sound ? t('sound.' + (SOUND_KEY[type] || 'sea')) : t('tool.soundOff'), state.sound);
  }

  /** 하늘 소리 버튼의 모양·설명글 — 켜져 있으면 파동, 꺼져 있으면 사선 */
  function soundPaint(sub, on) {
    var btn = $('soundBtn');
    if (!btn) return;
    btn.className = 'tool tool-sound' + (on ? ' is-on' : '');
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    var label = t('tool.sound') + ' · ' + sub;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    var st = $('soundState');
    if (st) st.textContent = sub;
  }

  function toggleSound() {
    if (!Sound.supported()) { toast(t('sound.unsupported')); return; }
    state.sound = !state.sound;
    if (!state.sound) Sound.off();
    updateSoundState();
    toast(state.sound ? t('sound.onToast') : t('sound.offToast'));
  }

  /* ------------------------------------------------------------ 내보내기 */

  function exportCanvas(q) {
    var a = resolvedSky('A');
    if (!a) return null;
    var s = q || 1;
    var spec = ratioSpec();
    var c = document.createElement('canvas');
    c.width = Math.round(spec.w * s);
    c.height = Math.round(spec.h * s);
    var ctx = c.getContext('2d');
    var L = specLabels();
    if (SR.prepareCtx) SR.prepareCtx(ctx);
    if (state.mode === 'two' && state.skyB) {
      var b = resolvedSky('B');
      SR.drawDuo(ctx, c.width, c.height, a, b,
        { note: state.A.note, tone: state.tone, layout: state.ratio === 'feed' ? 'feed' : 'story' },
        { note: state.B.note, tone: state.tone }, L);
    } else {
      var opts = {
        note: state.A.note, watermark: true, tone: state.tone,
        layout: state.ratio === 'feed' ? 'feed' : 'story', L: L
      };
      if (state.photo) opts.tag = t('stage.fromPhoto');
      SR.drawStory(ctx, c.width, c.height, a, opts);
    }
    return c;
  }

  function tapDownload(href, name, revoke) {
    var a = document.createElement('a');
    a.href = href;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      if (a.parentNode) document.body.removeChild(a);
      if (revoke && window.URL && URL.revokeObjectURL) URL.revokeObjectURL(href);
    }, 12000);
  }

  function download(canvas, name) {
    try {
      if (canvas.toBlob) {
        canvas.toBlob(function (blob) {
          if (blob && window.URL && URL.createObjectURL) {
            tapDownload(URL.createObjectURL(blob), name, true);
            toast(t('save.done'));
          } else {
            tapDownload(canvas.toDataURL('image/png'), name, false);
            toast(t('save.done'));
          }
        }, 'image/png');
      } else {
        tapDownload(canvas.toDataURL('image/png'), name, false);
        toast(t('save.done'));
      }
    } catch (e) {
      logErr(e);
      toast(t('save.fail'));
    }
  }

  function slug(s) {
    return String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/_+/g, '_').slice(0, 24) || 'sky';
  }

  function posterName(prefix) {
    var a = resolvedSky('A');
    return (prefix || 'SkyArchive') + '_' + state.date + '_' + slug(a ? a.city : '') +
      (state.mode === 'two' ? '_duo' : '') + (state.tone !== 'natural' ? '_' + state.tone : '') + '.png';
  }

  /** 저장용 1080×H 캔버스의 단계 목록 — 청크 저장과 동기 exportCanvas 가 같은 그림을 쓴다 */
  function exportSteps(c, q) {
    var a = resolvedSky('A');
    if (!a) return null;
    var s = q || 1;
    var spec = ratioSpec();
    var W = Math.round(spec.w * s), H = Math.round(spec.h * s);
    var ctx = c.getContext('2d');
    var L = specLabels();
    if (SR.prepareCtx) SR.prepareCtx(ctx);
    if (state.mode === 'two' && state.skyB && SR.buildDuoSteps) {
      var b = resolvedSky('B');
      return SR.buildDuoSteps(ctx, W, H, a, b,
        { note: state.A.note, tone: state.tone, layout: state.ratio === 'feed' ? 'feed' : 'story' },
        { note: state.B.note, tone: state.tone }, L);
    }
    if (!SR.buildStorySteps) return null;
    var opts = {
      note: state.A.note, watermark: true, tone: state.tone,
      layout: state.ratio === 'feed' ? 'feed' : 'story', L: L
    };
    if (state.photo) opts.tag = t('stage.fromPhoto');
    return SR.buildStorySteps(ctx, W, H, a, opts);
  }

  /**
   * 저장용 1080×H 캔버스를 단계(청크)로 그린다 — 유휴/다음 태스크마다 조금씩 그려 한 태스크가 짧다.
   * 완성되면 done(canvas, key) 를 부른다. (단계 목록을 못 만들 때만 동기 exportCanvas 폴백)
   */
  function buildExport(done, isCancelled) {
    if (!state.skyA) { if (done) done(null, ''); return null; }
    var key = posterKey();
    if (SR.buildStorySteps && SR.runStepsChunked) {
      var spec = ratioSpec();
      var c = document.createElement('canvas');
      c.width = spec.w; c.height = spec.h;
      var steps = exportSteps(c, 1);
      if (steps && steps.length) {
        return SR.runStepsChunked(steps, nextIdleSlice, function () {
          if (isCancelled && isCancelled()) return;
          if (done) done(c, key);
        }, isCancelled, 8);
      }
    }
    // 폴백: 단계 목록을 못 만들었을 때만 예전 동기 경로
    var target = exportCanvas(1);
    if (done) done(target, key);
    return null;
  }
  function posterKey() {
    var a = resolvedSky('A');
    if (!a) return '';
    var b = (state.mode === 'two' && state.skyB) ? resolvedSky('B') : null;
    return [state.mode, state.ratio, state.date, a.city, a.hour_label, state.A.note, state.B.note,
      state.tone, (state.photo ? 'p' : ''), (b ? b.city : ''), (b ? b.hour_label : '')].join('|');
  }

  function isInAppBrowser() {
    var ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    return /Instagram|KAKAOTALK|FBAN|FBAV|Line|NAVER|Threads/i.test(ua);
  }
  function isTouchMobile() {
    var ua = (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
    return /iPhone|iPad|iPod|Android/i.test(ua);
  }

  function openSaveModal(srcUrl, fromSave) {
    var box = $('saveModal'), img = $('savePreviewImg');
    if (!box || !img || !srcUrl) return false;
    if (!fromSave) trackEvent('save_image');   // 저장 버튼을 거치지 않고 모달이 열린 경우(공유 이미지 폴백 등)
    /* 이미지가 로드되기 전에 표시 상자를 먼저 잡아 둔다 — 늦게 뜨는 모달에서도 레이아웃 이동(CLS) 없음 */
    try {
      var rs = ratioSpec(), ar = rs.w / rs.h;
      var mw = window.innerWidth * 0.90, mh = window.innerHeight * 0.76;
      var sw = Math.min(mw, mh * ar), sh = sw / ar;
      img.style.width = Math.round(sw) + 'px';
      img.style.height = Math.round(sh) + 'px';
    } catch (e) { /* noop */ }
    img.src = srcUrl;
    box.hidden = false;
    document.body.style.overflow = 'hidden';
    return true;
  }
  function closeSaveModal() {
    var box = $('saveModal');
    if (!box) return;
    box.hidden = true;
    if ($('lightbox') && !$('lightbox').hidden) return;
    if ($('shareSheet') && !$('shareSheet').hidden) return;
    document.body.style.overflow = '';
  }

  var saveSeq = 0;
  var saving = false;
  /** 저장 중 피드백 — 버튼 모양·높이(44px)·글자 배치는 그대로 두고 상태 클래스만 토글한다 (레이아웃 이동 없음) */
  function setSavingUI(on) {
    var btn = $('btnSave');
    if (!btn) return;
    btn.setAttribute('aria-busy', on ? 'true' : 'false');
    if (on) btn.classList.add('is-saving'); else btn.classList.remove('is-saving');
  }
  function finishSaving() {
    saving = false;
    setSavingUI(false);
  }
  /** 모바일 파일 공유 — 성공하면 true (클릭 제스처 안에서 동기 호출) */
  function tryShareBlob(blob, name) {
    if (!blob || typeof File === 'undefined' || !navigator.share || !navigator.canShare) return false;
    try {
      var file = new File([blob], name || posterName(), { type: 'image/png' });
      if (!navigator.canShare({ files: [file] })) return false;
      navigator.share({ files: [file], title: 'SkyArchive' }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        var r = (state.ready && state.ready.url) ? state.ready : null;
        if (r) openSaveModal(r.url, true);
        else finishSaving();
      });
      finishSaving();
      return true;
    } catch (e) { logErr(e); return false; }
  }
  function deliverBlob(canvas, blob, key, name) {
    finishSaving();
    if (!blob) { toast(t('save.fail')); return; }
    var url = (window.URL && URL.createObjectURL) ? URL.createObjectURL(blob) : null;
    if (state.ready && state.ready.url && window.URL && URL.revokeObjectURL) URL.revokeObjectURL(state.ready.url);
    state.ready = url ? { blob: blob, url: url, key: key } : null;

    // 1) 인앱 브라우저(인스타·카톡 등) — 다운로드가 막히므로 길게 눌러 사진첩에 저장하는 실제 <img> 모달
    if (isInAppBrowser()) {
      if (url) openSaveModal(url, true); else toast(t('save.fail'));
      return;
    }
    // 2) 모바일 브라우저(iOS Safari / Android Chrome) — 파일 공유(가능하면) 아니면 길게 눌러 저장 모달
    if (isTouchMobile()) {
      if (blob && tryShareBlob(blob, name)) return;
      if (url) openSaveModal(url, true); else toast(t('save.fail'));
      return;
    }
    // 3) PC 데스크톱 — 파일 내려받기
    if (url) tapDownload(url, name, false);
    else tapDownload(canvas.toDataURL('image/png'), name, false);
    toast(t('save.done'));
  }

  function saveImage() {
    if (!state.skyA) { toast(t('err.bad_coords')); return; }
    if (saving) return;
    trackEvent('save_image');
    var name = posterName();
    var key = posterKey();
    var ready = (state.ready && state.ready.key === key) ? state.ready : null;

    // 이미 만들어 둔 파일이 있으면 그대로 — 무거운 연산 없는 빠른 경로
    if (ready) {
      if (isTouchMobile() && !isInAppBrowser() && ready.blob && tryShareBlob(ready.blob, name)) return;
      if (isInAppBrowser() || isTouchMobile()) {
        if (ready.url) { openSaveModal(ready.url, true); return; }
      } else if (ready.url) {
        tapDownload(ready.url, name, false);
        toast(t('save.done'));
        return;
      }
    }

    // 캐시가 없으면: 클릭 즉시 저장 중 피드백을 먼저 페인트하고, 실제 그리기·인코딩은 다음 태스크로 분리한다
    saving = true;
    setSavingUI(true);
    var token = ++saveSeq;
    afterPaint(function () {
      if (token !== saveSeq) return;
      try {
        buildExport(function (canvas, keyNow) {
          if (token !== saveSeq) return;
          if (!canvas) { finishSaving(); return; }
          try {
            if (canvas.toBlob) {
              canvas.toBlob(function (blob) {
                if (token !== saveSeq) return;
                deliverBlob(canvas, blob, keyNow, name);
              }, 'image/png');
            } else {
              deliverBlob(canvas, null, keyNow, name);
            }
          } catch (e) { logErr(e); finishSaving(); toast(t('save.fail')); }
        }, function () { return token !== saveSeq; });
      } catch (e) { logErr(e); finishSaving(); toast(t('save.fail')); }
    });
  }

  /* ------------------------------------------------------------- 공유 */

  /** 저장 이미지 하단 워터마크 — 사이트 주소가 같이 찍혀 바이럴 유입이 된다 */
  function siteHost() {
    var base = String(CFG.SITE_URL || '').trim();
    if (!base && typeof location !== 'undefined') base = location.host || '';
    return base.replace(/^https?:\/\//, '').replace(/\/$/, '');
  }

  function watermarkText() {
    var host = siteHost();
    return host ? 'SkyArchive · ' + host : 'SkyArchive';
  }

  function shareUrl() {
    var base = CFG.SITE_URL || (location.origin + location.pathname);
    var p = urlParams();
    return base.replace(/\/$/, '') + (p.toString() ? '?' + p.toString() : '');
  }

  function urlParams() {
    var pu = window.SkyUrl;
    if (!pu) return new URLSearchParams();
    function st(which) {
      var s = which === 'A' ? state.A : state.B;
      if (!s.city) return null;
      return {
        city: s.city,
        hour: s.hour,
        level: s.level,
        note: s.note,
        name: cityLabel(s.city),
        country: countryLabel(s.city)
      };
    }
    return pu.build({
      date: state.date,
      mode: state.mode,
      tone: state.tone,
      A: st('A'),
      B: st('B')
    });
  }

  function syncUrl() {
    try {
      var p = urlParams();
      var url = location.pathname + (p.toString() ? '?' + p.toString() : '');
      history.replaceState(null, '', url);
    } catch (e) { /* noop */ }
  }

  /** 설정에 적힌 핸들에서 앞의 @ 를 떼고 돌려준다 — 비었으면 '' */
  function handle(v) {
    return String(v || '').replace(/^\s*@+/, '').trim();
  }

  function shareCaption() {
    var a = resolvedSky('A');
    if (!a) return '';
    var b = (state.mode === 'two' && state.skyB) ? resolvedSky('B') : null;
    var cityTitle = b ? (a.city + ' & ' + b.city) : a.city;
    var weatherTitle = b ? (a.weather + ' / ' + b.weather) : a.weather;
    var line = t('share.tpl', {
      city: cityTitle, date: a.date_full, hour: a.hour_label, weather: weatherTitle,
      high: fmtTemp(a.temp_max), low: fmtTemp(a.temp_min)
    });
    if (!line || line === 'share.tpl') {
      line = cityTitle + ' · ' + a.date_full + ' ' + a.hour_label + ' — ' + weatherTitle;
    }
    var url = shareUrl();
    // 한 줄 태그: 브랜드 해시태그 + X 계정 + 인스타·스레드 계정(@ 는 코드가 붙인다)
    var tag = '#SkyArchive';
    var xh = handle(CFG.X_HANDLE);
    var ih = handle(CFG.IG_HANDLE);
    if (xh) tag += ' @' + xh;
    if (ih) tag += ' · IG/Threads @' + ih;
    return line + '\n' + url + '\n' + tag;
  }

  function openShare() {
    if (!state.skyA) { toast(t('err.bad_coords')); return; }
    var cap = shareCaption();
    $('shareCaption').textContent = cap;
    $('shareX').href = 'https://twitter.com/intent/tweet?text=' + encodeURIComponent(cap);
    $('shareSheet').hidden = false;
    document.body.style.overflow = 'hidden';
    var imgBtn = $('shareImage');
    if (imgBtn) imgBtn.hidden = !(navigator.canShare && window.File);
  }

  function copyText(text) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) { logErr(e); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(fallback);
    } else fallback();
  }

  function shareImageFile() {
    var name = posterName();
    var ready = (state.ready && state.ready.key === posterKey()) ? state.ready : null;
    if (ready && ready.blob && typeof File !== 'undefined' && navigator.share && navigator.canShare) {
      try {
        var file = new File([ready.blob], name, { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: 'SkyArchive', text: shareCaption() }).catch(function (e) {
            if (e && e.name === 'AbortError') return;
            logErr(e);
            if (ready.url) openSaveModal(ready.url);
          });
          return;
        }
      } catch (e) { logErr(e); }
    }
    if (ready && ready.url) { openSaveModal(ready.url); return; }
    // 캐시 없음 — 청크로 만든 뒤 모달 (클릭 핸들러를 막지 않는다)
    var token = ++saveSeq;
    afterPaint(function () {
      if (token !== saveSeq) return;
      buildExport(function (canvas, keyNow) {
        if (token !== saveSeq || !canvas) return;
        try {
          if (canvas.toBlob) {
            canvas.toBlob(function (blob) {
              if (token !== saveSeq || !blob) return;
              var url = (window.URL && URL.createObjectURL) ? URL.createObjectURL(blob) : null;
              if (url) {
                if (state.ready && state.ready.url && window.URL && URL.revokeObjectURL) URL.revokeObjectURL(state.ready.url);
                state.ready = { blob: blob, url: url, key: keyNow };
                openSaveModal(url);
              }
            }, 'image/png');
          } else openSaveModal(canvas.toDataURL('image/png'));
        } catch (e) { logErr(e); openSaveModal(canvas.toDataURL('image/png')); }
      }, function () { return token !== saveSeq; });
    });
  }

  function closeSheets() {
    $('shareSheet').hidden = true;
    document.body.style.overflow = '';
  }

  /* ------------------------------------------- 저장 비율 (9:16 · 4:5) */

  function updateSaveSub() {
    var el = $('saveSub');
    if (!el) return;
    var two = state.mode === 'two';
    var key = state.ratio === 'feed'
      ? (two ? 'save.subFeedDuo' : 'save.subFeed')
      : (two ? 'save.subDuo' : 'save.sub');
    el.textContent = t(key);
  }

  /** 9:16 스토리 · 4:5 인스타 피드 — 미리보기·저장이 같은 비율을 쓴다 */
  function setRatio(id) {
    if (!RATIOS[id]) id = 'story';
    state.ratio = id;
    if (document.body) document.body.setAttribute('data-ratio', id);
    var segs = document.querySelectorAll('.ratio-seg');
    for (var i = 0; i < segs.length; i++) {
      var on = segs[i].getAttribute('data-ratio') === id;
      segs[i].className = 'ratio-seg' + (on ? ' is-on' : '');
      segs[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    updateSaveSub();
    store('sa.ratio', id);
    scheduleRender('A', 1);
    if (state.mode === 'two') scheduleRender('B', 1);
  }

  /* ------------------------------------------- 포스터 전체화면 확대 */

  function openLightbox() {
    var box = $('lightbox'), cvs = $('lightboxCanvas');
    if (!box || !cvs || !state.skyA) return;
    var pad = 28;
    var maxW = Math.max(200, window.innerWidth - pad);
    var maxH = Math.max(200, window.innerHeight - pad);
    var spec = ratioSpec();
    var ar = spec.w / spec.h;
    var cssW = Math.min(maxW, maxH * ar);
    var cssH = cssW / ar;
    var dpr = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2.5);
    cvs.width = Math.max(1, Math.round(cssW * dpr));
    cvs.height = Math.max(1, Math.round(cssH * dpr));
    cvs.style.width = Math.round(cssW) + 'px';
    cvs.style.height = Math.round(cssH) + 'px';
    var ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    try {
      if (state.mode === 'two' && state.skyB) {
        var pa = $('plateA'), pb = $('plateB');
        if (!pa || !pb || !pa.width || !pb.width) return;
        var mid = cvs.width / 2;
        ctx.drawImage(pa, 0, 0, pa.width, pa.height, 0, 0, mid, cvs.height);
        ctx.drawImage(pb, 0, 0, pb.width, pb.height, mid, 0, cvs.width - mid, cvs.height);
      } else {
        /* 화면 미리보기 캔버스는 이미 표시 크기×DPR(≥2배) — 라이트박스 크기와 거의 같아 다시 그리지 않고 바로 보여 준다 */
        var src = $('plateA');
        if (!src || !src.width || !src.height) return;
        ctx.drawImage(src, 0, 0, src.width, src.height, 0, 0, cvs.width, cvs.height);
      }
    } catch (e) { logErr(e); return; }
    box.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeLightbox() {
    var box = $('lightbox');
    if (!box) return;
    box.hidden = true;
    if ($('shareSheet') && !$('shareSheet').hidden) return;
    document.body.style.overflow = '';
  }

  /* ------------------------------------------- 우리의 하늘 2 — 편집 전환 */

  function setSkyEdit(which) {
    state.edit = which === 'B' ? 'B' : 'A';
    var panel = document.querySelector('section.panel');
    if (panel) panel.setAttribute('data-edit', state.edit);
    [['A', 'editA'], ['B', 'editB']].forEach(function (pair) {
      var el = $(pair[1]);
      if (!el) return;
      var on = pair[0] === state.edit;
      el.className = 'ss-btn' + (on ? ' is-on' : '');
      el.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function updateSplitSwitch() {
    var sw = $('splitSwitch');
    if (!sw) return;
    sw.hidden = state.mode !== 'two';
    var ca = $('ssCityA'), cb = $('ssCityB');
    if (ca) ca.textContent = state.A.city ? cityLabel(state.A.city) : '';
    if (cb) cb.textContent = state.B.city ? cityLabel(state.B.city) : '';
  }

  /* ------------------------------------------- 도시 칩 가로 스크롤 페이드 */

  function updateChipFade() {
    ['chipsA', 'chipsB'].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      var room = el.scrollWidth - el.clientWidth - Math.round(el.scrollLeft);
      if (room <= 2) el.classList.add('is-end'); else el.classList.remove('is-end');
    });
  }

  /* --------------------------------------------------- 사진 색 추출 */

  function lumaOf(c) { return (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114); }

  function extractPalette(img) {
    var W = 56, H = 72;
    var c = document.createElement('canvas');
    c.width = W; c.height = H;
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0, W, H);
    var data;
    try { data = g.getImageData(0, 0, W, H).data; } catch (e) { return null; }
    var rows = Math.round(H * 0.62);
    var pts = [];
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < W; x++) {
        var i = (y * W + x) * 4;
        if (data[i + 3] < 40) continue;
        pts.push([data[i], data[i + 1], data[i + 2]]);
      }
    }
    if (pts.length < 40) return null;
    pts.sort(function (p, q) { return lumaOf(p) - lumaOf(q); });
    function avg(arr) {
      var r = 0, g2 = 0, b = 0, n = arr.length || 1;
      for (var k = 0; k < arr.length; k++) { r += arr[k][0]; g2 += arr[k][1]; b += arr[k][2]; }
      return [r / n, g2 / n, b / n];
    }
    var third = Math.floor(pts.length / 3);
    var c1 = avg(pts.slice(0, third));
    var c2 = avg(pts.slice(third, third * 2));
    var c3 = avg(pts.slice(third * 2));
    var mid = [(c2[0] + c3[0]) / 2, (c2[1] + c3[1]) / 2, (c2[2] + c3[2]) / 2];
    return [rgbToHex(c1[0], c1[1], c1[2]), rgbToHex(c2[0], c2[1], c2[2]),
      rgbToHex(mid[0], mid[1], mid[2]), rgbToHex(c3[0], c3[1], c3[2])];
  }

  function applyPhoto(file) {
    if (!file) return;
    if (!/^image\//.test(file.type)) { toast(t('err.generic')); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var img = new Image();
      img.onload = function () {
        var pal = null;
        try { pal = extractPalette(img); } catch (e) { logErr(e); }
        if (!pal) { toast(t('err.generic')); return; }
        var thumb = '';
        try {
          var tc = document.createElement('canvas');
          var tw = 160, th = Math.max(1, Math.round(tw * img.height / img.width));
          tc.width = tw; tc.height = th;
          tc.getContext('2d').drawImage(img, 0, 0, tw, th);
          thumb = tc.toDataURL('image/jpeg', 0.7);
        } catch (e) { logErr(e); }
        state.photo = { palette: pal, thumb: thumb };
        renderPhotoUI();
        scheduleRender('A', 1);
        updateBar('A');
        persist();
      };
      img.onerror = function () { toast(t('err.generic')); };
      img.src = reader.result;
    };
    reader.onerror = function () { toast(t('err.generic')); };
    reader.readAsDataURL(file);
  }

  function renderPhotoUI() {
    var on = $('photoOn'), pick = $('photoPick'), note = $('photoNote');
    if (!state.photo) {
      on.hidden = true;
      if (pick) pick.hidden = false;
      note.hidden = true;
      return;
    }
    on.hidden = false;
    if (pick) pick.hidden = true;
    note.hidden = false;
    var sw = $('photoSwatches');
    sw.innerHTML = '';
    state.photo.palette.forEach(function (col) {
      var i = document.createElement('i');
      i.style.background = col;
      sw.appendChild(i);
    });
    var img = $('photoThumb');
    if (state.photo.thumb) { img.src = state.photo.thumb; img.style.display = ''; }
    else { img.removeAttribute('src'); img.style.display = 'none'; }
  }

  function clearPhoto() {
    state.photo = null;
    var inp = $('photoInput');
    if (inp) inp.value = '';
    renderPhotoUI();
    scheduleRender('A', 1);
    updateBar('A');
    persist();
  }

  /* ------------------------------------------------------- 꾸미기 서랍 */

  /** '＋ 더 꾸미기' 서랍 — 주소에 톤(t=)·문구(note)가 실려 오거나 이미 꾸민 상태면 펼쳐 둔다 */
  function openMoreIfNeeded() {
    var box = $('moreBox');
    if (!box) return;
    var open = false;
    try {
      var q = new URLSearchParams(location.search || '');
      open = !!(q.get('t') || q.get('note'));
    } catch (e) { logErr(e); }
    if (state.tone && state.tone !== 'natural') open = true;
    if (state.A.note || state.photo) open = true;
    box.open = open;
  }

  /* ------------------------------------------------------------ 날짜 칩 */

  function shiftDate(base, d) {
    var dt = new Date(base.getTime());
    if (d.offset) dt.setDate(dt.getDate() + d.offset);
    if (d.years) dt.setFullYear(dt.getFullYear() - d.years);
    return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
  }

  /** 빠른 날짜 칩 — '오늘' 은 날짜칸 옆 버튼 하나만 남기고 칩에서는 뺀다 */
  function quickDefs() {
    return [
      { key: 'quick.yday', offset: -1 },
      { key: 'quick.year', years: 1 },
      { key: 'quick.decade', years: 10 }
    ];
  }

  function buildQuickDates() {
    var host = $('quickDates');
    if (!host) return;
    host.innerHTML = '';
    var today = new Date(TODAY + 'T12:00:00');
    quickDefs().forEach(function (d) {
      var target = shiftDate(today, d);
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (state.date === target ? ' is-on' : '');
      b.textContent = t(d.key);
      b.setAttribute('data-date', target);
      b.addEventListener('click', function () {
        state.date = target;
        $('dateA').value = state.date;
        buildQuickDates();
        loadSky('A');
        if (state.mode === 'two') loadSky('B');
      });
      host.appendChild(b);
    });
  }

  /* --------------------------------------------------------------- 부트 */

  function applyUrlState() {
    var pu = window.SkyUrl;
    if (!pu) return false;
    var u = pu.parse(location.search);
    if (!u) return false;
    state.date = u.date;
    if (u.mode === 'two') state.mode = 'two';
    if (u.tone && (SR.TONES || []).indexOf(u.tone) >= 0) state.tone = u.tone;
    [['A', u.A], ['B', u.B]].forEach(function (pair) {
      var which = pair[0], c = pair[1];
      if (!c) return;
      var st = which === 'A' ? state.A : state.B;
      st.city = {
        chip: matchChip(c.lat, c.lon),
        name: c.name,
        country: c.country,
        lat: c.lat,
        lon: c.lon,
        tz: c.tz
      };
      st.hour = c.hour;
      st.slot = null;
      st.level = (c.level == null ? null : c.level);
      st.note = (c.note || '').slice(0, 60);
    });
    return true;
  }

  function matchChip(lat, lon) {
    for (var i = 0; i < CHIPS.length; i++) {
      if (Math.abs(CHIPS[i].lat - lat) < 0.02 && Math.abs(CHIPS[i].lon - lon) < 0.02) return CHIPS[i];
    }
    return null;
  }

  /** 마지막으로 보던 도시·톤·모드는 되살리지만, 날짜는 언제나 오늘로 시작한다 */
  function restoreSaved() {
    var savedA = load('sa.a');
    if (savedA && savedA.city && savedA.city.lat != null) {
      state.A = {
        city: savedA.city.chip ? { chip: matchChip(savedA.city.lat, savedA.city.lon) || null, name: savedA.city.name, country: savedA.city.country, lat: savedA.city.lat, lon: savedA.city.lon, tz: savedA.city.tz } : savedA.city,
        hour: savedA.hour == null ? null : savedA.hour,
        slot: savedA.slot || null,
        note: savedA.note || '',
        level: (savedA.level == null ? null : savedA.level)
      };
      return true;
    }
    return false;
  }

  function waitFonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var jobs = [];
    function add(font, sample) {
      try { jobs.push(document.fonts.load(font, sample)); } catch (e) { /* noop */ }
    }
    add('600 40px "Playfair Display"', 'Nobeyama London');
    add('700 40px "Playfair Display"', 'Nobeyama London');
    add('600 40px "Bodoni Moda"', 'Seoul');
    add('500 30px Inter', 'The sky');
    add('600 30px Inter', 'The sky');
    add('600 20px "JetBrains Mono"', '0123');
    add('600 30px "Noto Sans KR"', '서울');
    add('600 30px "Noto Sans JP"', '東京');
    add('600 40px "Noto Serif KR"', '서울');
    // 폰트 파일이 실제로 다 내려온 뒤 한 번 더 그린다 — 늦게 도착한 폰트로 글자가 흐려지는 것을 막는다
    var ready = (document.fonts && document.fonts.ready) ? document.fonts.ready : Promise.resolve();
    return Promise.race([
      Promise.all([
        Promise.all(jobs.map(function (p) { return p.catch(function () { }); })),
        ready
      ]),
      new Promise(function (r) { setTimeout(r, 4000); })
    ]);
  }

  function boot() {
    // 언어 — 주소(l=) > 저장값 > 영어(en) 기본 (브라우저 언어 자동 감지 없음 — 2026-12-23)
    var saved = null;
    try { saved = localStorage.getItem(LANG_KEY); } catch (e) { /* noop */ }
    var urlLang = null;
    try {
      var ql = new URLSearchParams(location.search || '').get('l');
      ql = ql ? String(ql).toLowerCase().slice(0, 2) : null;
      if (ql && I18.LANGS.indexOf(ql) >= 0) urlLang = ql;
    } catch (e) { /* noop */ }
    var lang = urlLang || saved || 'en';
    if (I18.LANGS.indexOf(lang) < 0) lang = 'en';
    state.lang = lang;
    document.documentElement.lang = lang;
    document.title = t('meta.title');
    I18.apply(document, lang);
    logNotrackState();
    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', t('meta.desc'));

    if (CFG.CHROME_LEFT) document.documentElement.style.setProperty('--chrome-left', CFG.CHROME_LEFT + 'px');

    var langBtns = document.querySelectorAll('.lang-btn');
    for (var i = 0; i < langBtns.length; i++) {
      langBtns[i].className = 'lang-btn' + (langBtns[i].getAttribute('data-lang') === lang ? ' is-on' : '');
      langBtns[i].addEventListener('click', function (e) {
        var l = e.currentTarget.getAttribute('data-lang');
        setLang(l);
      });
    }

    // 기본 상태
    var fromUrl = applyUrlState();
    var restored = false;
    if (!fromUrl) {
      restored = restoreSaved();
      var st = load('sa.tone');
      if (st && (SR.TONES || []).indexOf(st) >= 0) state.tone = st;
      var sm = load('sa.mode');
      if (sm === 'two') state.mode = 'two';
      var sr = load('sa.ratio');
      if (sr === 'feed' || sr === 'story') state.ratio = sr;
    }

    if (!state.A.city) {
      // 기본 도시는 고른 언어를 따른다 — ko 서울 · ja 도쿄 · 그 외 New York
      var dflt = lang === 'ko' ? 'seoul' : lang === 'ja' ? 'tokyo' : 'newyork';
      var chip = CHIPS.filter(function (c) { return c.id === dflt; })[0] || CHIPS[0];
      state.A.city = chipToCity(chip);
    }
    if (!state.B.city) {
      var chipB = CHIPS.filter(function (c) { return c.id === 'paris'; })[0];
      state.B.city = chipToCity(chipB);
    }
    if (state.mode === 'two') {
      $('figB').hidden = false;
      $('blockB').hidden = false;
      if ($('noteBField')) $('noteBField').hidden = false;
      $('plates').className = 'plates two';
      syncModeClass();
      updateSplitSwitch();
      $('modeTwo').className = 'mode-btn is-on';
      $('modeOne').className = 'mode-btn';
      $('modeTwo').setAttribute('aria-pressed', 'true');
      $('modeOne').setAttribute('aria-pressed', 'false');
    }

    $('dateA').max = TODAY;
    $('dateA').value = state.date;
    $('formHint').textContent = '1940 — ' + TODAY;
    setSkyEdit('A');
    setRatio(state.ratio);
    if ($('noteA')) $('noteA').value = state.A.note || '';
    if ($('noteB')) $('noteB').value = state.B.note || '';

    buildChips('A'); buildChips('B');
    buildNoteChips('A'); buildNoteChips('B');
    buildSlots('A'); buildSlots('B');
    buildTones();
    buildQuickDates();
    renderPhotoUI();

    var savedPhoto = load('sa.photo');
    if (savedPhoto && savedPhoto.length >= 4) {
      state.photo = { palette: savedPhoto, thumb: '' };
      renderPhotoUI();
    }

    // 꾸미기 서랍은 기본으로 접혀 있다 — 주소나 저장값에 꾸민 흔적이 있을 때만 펼친다
    openMoreIfNeeded();

    var nowH = new Date().getHours() + new Date().getMinutes() / 60;
    if (state.A.hour == null) state.A.hour = nowH;
    if (state.B.hour == null) state.B.hour = nowH;
    if ($('cityA')) $('cityA').value = cityLabel(state.A.city);
    if ($('cityB')) $('cityB').value = cityLabel(state.B.city);

    // 첫 화면: 미리 만들어 둔 아카이브 플레이트로 즉시 그린다
    // (폰트를 기다리는 동안 캔버스가 검게 비지 않도록, 일단 낮은 해상도로 먼저 채운다)
    // 실사 하늘 사진이 늦게 도착하면 그때 한 번 더 그린다 — 먼저 보이는 화면은 그라데이션 폴백.
    // 첫 화면에 필요한 한 장을 먼저 받고, 나머지 11장은 render.js 가 잠시 뒤 백그라운드로 받는다.
    var skyReadyTimer = null;
    if (SR.onReady) {
      SR.onReady(function () {
        clearTimeout(skyReadyTimer);
        skyReadyTimer = setTimeout(function () {
          if (state.skyA) scheduleRender('A', 1);
          if (state.mode === 'two' && state.skyB) scheduleRender('B', 1);
        }, 60);
      });
    }

    /** hero.json 은 1974-03-21 서울 노을 한 장 — 지금 보려는 하늘과 같을 때만 먼저 칠한다 */
    function heroMatches() {
      var c = state.A.city;
      return state.date === HERO.date && !!c &&
        Math.abs(c.lat - HERO.lat) < 0.05 && Math.abs(c.lon - HERO.lon) < 0.05;
    }

    function paintHero(draft) {
      if (!heroMatches()) return Promise.resolve(false);
      return fetch('/assets/hero.json', { cache: 'force-cache' })
        .then(function (r) { return r.json(); })
        .then(function (j) {
          if (!j || !j.ok) return false;
          state.skyA = j;
          state.heroUsed = !fromUrl && !restored;
          if (state.heroUsed) {
            state.date = j.date;
            $('dateA').value = state.date;
            state.A.city = {
              chip: matchChip(j.lat, j.lon),
              name: j.city || 'Seoul',
              country: j.country || '',
              lat: j.lat, lon: j.lon, tz: j.timezone
            };
            state.A.hour = j.hour;
            $('cityA').value = cityLabel(state.A.city);
            buildQuickDates();
          }
          markChips('A');
          updateBar('A');
          renderPlate('A', draft ? 0.5 : 1);
          $('stageNote').textContent = stageNoteText();
          return true;
        })
        .catch(function (e) { logErr(e); return false; });
    }

    var heroHold = paintHero(true);

    /* 타임아웃으로 먼저 그렸더라도 웹폰트가 실제로 준비되면(document.fonts.ready) 한 번 더 그린다 */
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (state.skyA) scheduleRender('A', 1);
        if (state.mode === 'two' && state.skyB) scheduleRender('B', 1);
      }, function () { /* noop */ });
    }

    waitFonts().then(function () {
      heroHold.then(function (ok) {
        if (state.skyA) scheduleRender('A', 1);            // 폰트 적용해 한 번 더 선명하게
        if (state.mode === 'two' && state.skyB) scheduleRender('B', 1);
        var needA = !state.skyA || fromUrl || restored;  // 요청한 하늘로 다시 확인
        if (needA && state.A.city) { setBusy('A', true); loadSky('A'); }
        if (state.mode === 'two') { setBusy('B', true); loadSky('B'); }
      });
    });

    // 모바일 하단 시트 3탭 — 누르면 지금 탭의 항목만 보인다
    var tabHost = $('mTabs');
    if (tabHost) {
      var tabBtns = tabHost.querySelectorAll('.m-tab');
      for (var ti = 0; ti < tabBtns.length; ti++) {
        tabBtns[ti].addEventListener('click', function (e) {
          setMTab(e.currentTarget.getAttribute('data-tab'));
        });
      }
    }
    setMTab(state.mtab);

    // ── 이벤트
    $('modeOne').addEventListener('click', function () { setMode('one'); });
    $('modeTwo').addEventListener('click', function () { setMode('two'); });
    $('soundBtn').addEventListener('click', toggleSound);
    $('editA').addEventListener('click', function () { setSkyEdit('A'); });
    $('editB').addEventListener('click', function () { setSkyEdit('B'); });
    var ratioBtns = document.querySelectorAll('.ratio-seg');
    for (var ri = 0; ri < ratioBtns.length; ri++) {
      (function (btn) {
        btn.addEventListener('click', function () { setRatio(btn.getAttribute('data-ratio')); });
      })(ratioBtns[ri]);
    }
    ['plateA', 'plateB'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('click', openLightbox);
    });
    $('lightboxClose').addEventListener('click', closeLightbox);
    // 확대 화면은 어디를 눌러도 닫힌다 (폰에서는 배경 여백이 좁다)
    $('lightbox').addEventListener('click', closeLightbox);
    if ($('saveModalClose')) $('saveModalClose').addEventListener('click', closeSaveModal);
    if ($('saveModal')) $('saveModal').addEventListener('click', function (e) {
      if (e.target && e.target.getAttribute('data-close')) closeSaveModal();
    });
    ['chipsA', 'chipsB'].forEach(function (id) {
      var el = $(id);
      if (el) el.addEventListener('scroll', updateChipFade, { passive: true });
    });
    $('btnSave').addEventListener('click', saveImage);
    $('btnShare').addEventListener('click', openShare);
    $('shareClose').addEventListener('click', closeSheets);
    $('shareSheet').addEventListener('click', function (e) { if (e.target && e.target.getAttribute('data-close')) closeSheets(); });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      closeSheets();
      closeLightbox();
      closeSaveModal();
    });
    $('shareCopy').addEventListener('click', function () {
      trackEvent('copy_link');
      copyText($('shareCaption').textContent);
      toast(t('share.copied'));
    });
    $('shareDownload').addEventListener('click', saveImage);
    $('shareImage').addEventListener('click', function () {
      trackEvent('share_image');
      shareImageFile();
    });
    // PC 창 크기·회전·모드 전환에도 1:1 선명도 유지
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    $('btnPhoto').addEventListener('click', function () { $('photoInput').click(); });
    $('photoInput').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) applyPhoto(f);
      e.target.value = '';
    });
    $('photoClear').addEventListener('click', clearPhoto);
    $('btnToday').addEventListener('click', function () {
      state.date = TODAY;
      $('dateA').value = state.date;
      buildQuickDates();
      loadSky('A');
      if (state.mode === 'two') loadSky('B');
    });
    $('dateA').addEventListener('change', function () {
      var v = $('dateA').value;
      if (!v) return;
      state.date = v;
      buildQuickDates();
      loadSky('A');
      if (state.mode === 'two') loadSky('B');
    });

    ['A', 'B'].forEach(function (which) {
      var input = $(which === 'A' ? 'cityA' : 'cityB');
      var range = $(which === 'A' ? 'hourA' : 'hourB');
      if (input) {
        input.addEventListener('input', function () {
          var q = input.value.trim();
          var st = which === 'A' ? state.A : state.B;
          clearTimeout(searchTimers[which]);
          searchSeq[which]++;
          hideList(which);
          /* 입력값이 바뀌면 이전 도시의 좌표 캐시를 버린다 — 옛 lat/lon 으로 다른 도시를 그리지 않게 */
          if (!st.city || normQuery(q) !== normQuery(cityLabel(st.city))) {
            if (st.city) { st.city = null; st.level = null; markChips(which); updateSplitSwitch(); }
            seq[which]++;            /* 진행 중이던 옛 도시 요청 취소 */
            renderSeq[which]++;      /* 대기 중이던 옛 캔버스 그리기 취소 */
            if (state.busy[which]) setBusy(which, false);
          }
          if (q.length < 2) return;
          var tok = searchSeq[which];
          searchTimers[which] = setTimeout(function () { searchCities(which, q, tok); }, 280);
        });
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') { hideList(which); return; }
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            commitCityInput(which);
          }
        });
        input.addEventListener('blur', function () { setTimeout(function () { hideList(which); }, 180); });
      }
      if (range) {
        range.addEventListener('input', function () {
          var st = which === 'A' ? state.A : state.B;
          st.hour = parseInt(range.value, 10) / 60;
          var shown = which === 'A' ? state.skyA : state.skyB;
          if (shown && st.hour > maxHour(shown)) { st.hour = maxHour(shown); range.value = String(Math.floor(st.hour * 60)); }
          st.slot = null;
          updateBar(which);
          markSlots(which);
          scheduleRender(which, 0.55);
          updateDiff();
        });
        var commit = function () {
          var st = which === 'A' ? state.A : state.B;
          st.hour = parseInt(range.value, 10) / 60;
          var shown = which === 'A' ? state.skyA : state.skyB;
          if (shown && st.hour > maxHour(shown)) { st.hour = maxHour(shown); range.value = String(Math.floor(st.hour * 60)); }
          st.slot = null;
          scheduleRender(which, 1);
          updateDiff();
          updateSoundState();
          persist();
          syncUrl();
        };
        range.addEventListener('change', commit);
        range.addEventListener('pointerup', commit);
        range.addEventListener('touchend', commit);
      }
    });

    $('noteA').addEventListener('input', function () {
      state.A.note = $('noteA').value.slice(0, 60);
      scheduleRender('A', 1);
      persist();
      syncUrl();
    });
    $('noteB').addEventListener('input', function () {
      state.B.note = $('noteB').value.slice(0, 60);
      if (state.mode === 'two') scheduleRender('B', 1);
      persist();
      syncUrl();
    });
    $('form').addEventListener('submit', function (e) {
      e.preventDefault();
      state.heroUsed = false;
      /* 생성/엔터 — 검색창에 다른 도시명이 있으면 최신 좌표로 다시 조회한 뒤 그린다 */
      commitCityInput('A', true);
      if (state.mode === 'two') commitCityInput('B', true);
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') { if (state.sound) Sound.off(); }
      else if (state.sound) updateSoundState();
    });

    if (!state.skyA) scheduleRender('A', 1);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
