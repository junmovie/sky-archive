/*!
 * SkyArchive — 앱 로직
 * 상태·통신·UI·환경음·내보내기를 한 곳에서 다룬다.
 */
(function () {
  'use strict';

  var SR = window.SkyRender;
  var I18 = window.SkyI18n;
  var CFG = window.SkyConfig || {};

  var LANG_KEY = 'sa.lang2';
  var TODAY = (function () {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  })();

  /* 도시 칩 — 언어별 이름을 함께 갖는다 (전 세계 대표 도시 8곳) */
  var CHIPS = [
    { id: 'seoul', names: { en: 'Seoul', ko: '서울', ja: 'ソウル' }, country: { en: 'South Korea', ko: '대한민국', ja: '韓国' }, admin: { en: 'Seoul', ko: '서울특별시', ja: 'ソウル特別市' }, lat: 37.5665, lon: 126.9780, tz: 'Asia/Seoul' },
    { id: 'tokyo', names: { en: 'Tokyo', ko: '도쿄', ja: '東京' }, country: { en: 'Japan', ko: '일본', ja: '日本' }, admin: { en: 'Tokyo', ko: '도쿄도', ja: '東京都' }, lat: 35.6762, lon: 139.6503, tz: 'Asia/Tokyo' },
    { id: 'newyork', names: { en: 'New York', ko: '뉴욕', ja: 'ニューヨーク' }, country: { en: 'United States', ko: '미국', ja: 'アメリカ' }, admin: { en: 'New York', ko: '뉴욕주', ja: 'ニューヨーク州' }, lat: 40.7128, lon: -74.0060, tz: 'America/New_York' },
    { id: 'paris', names: { en: 'Paris', ko: '파리', ja: 'パリ' }, country: { en: 'France', ko: '프랑스', ja: 'フランス' }, admin: { en: 'Île-de-France', ko: '일드프랑스', ja: 'イル・ド・フランス' }, lat: 48.8566, lon: 2.3522, tz: 'Europe/Paris' },
    { id: 'london', names: { en: 'London', ko: '런던', ja: 'ロンドン' }, country: { en: 'United Kingdom', ko: '영국', ja: 'イギリス' }, admin: { en: 'England', ko: '잉글랜드', ja: 'イングランド' }, lat: 51.5074, lon: -0.1278, tz: 'Europe/London' },
    { id: 'rome', names: { en: 'Rome', ko: '로마', ja: 'ローマ' }, country: { en: 'Italy', ko: '이탈리아', ja: 'イタリア' }, admin: { en: 'Lazio', ko: '라치오', ja: 'ラツィオ' }, lat: 41.9028, lon: 12.4964, tz: 'Europe/Rome' },
    { id: 'sydney', names: { en: 'Sydney', ko: '시드니', ja: 'シドニー' }, country: { en: 'Australia', ko: '호주', ja: 'オーストラリア' }, admin: { en: 'New South Wales', ko: '뉴사우스웨일스', ja: 'ニューサウスウェールズ' }, lat: -33.8688, lon: 151.2093, tz: 'Australia/Sydney' },
    { id: 'reykjavik', names: { en: 'Reykjavik', ko: '레이캬비크', ja: 'レイキャビク' }, country: { en: 'Iceland', ko: '아이슬란드', ja: 'アイスランド' }, admin: { en: 'Capital Region', ko: '수도권', ja: '首都圏' }, lat: 64.1466, lon: -21.9426, tz: 'Atlantic/Reykjavik' }
  ];

  var HERO = {
    date: '1974-03-21', lat: 37.5665, lon: 126.9780, tz: 'Asia/Seoul',
    name: 'Seoul', slot: 'sunset'
  };

  var state = {
    lang: 'en',
    mode: 'one',
    date: HERO.date,
    tone: 'natural',
    A: { city: null, hour: null, slot: null, note: '' },
    B: { city: null, hour: null, slot: null, note: '' },
    skyA: null,
    skyB: null,
    photo: null,
    sound: false,
    busy: { A: false, B: false },
    ready: null,
    heroUsed: false
  };

  var seq = { A: 0, B: 0 };
  var timers = {};

  /* ---------------------------------------------------------- 기본 유틸 */

  function $(id) { return document.getElementById(id); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function t(key, vars) { return I18.t(state.lang, key, vars); }
  function logErr(e) { if (window.console && console.warn) console.warn('[sky]', e); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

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
    return c.name || '';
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
    store('sa.a', { city: state.A.city, hour: state.A.hour, slot: state.A.slot, note: state.A.note });
    store('sa.b', { city: state.B.city, hour: state.B.hour, slot: state.B.slot, note: state.B.note });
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

  function updateProv(which) {
    var el = $(which === 'A' ? 'provA' : 'provB');
    if (!el) return;
    var sky = resolvedSky(which);
    el.textContent = sky ? (sky.provenance || '') : '';
  }

  function slotAtHour(hour, sky) {
    var sr = sky.sunrise_min, ss = sky.sunset_min;
    if (sr == null || ss == null) return 'day';
    if (hour < sr / 60 - 1 || hour > ss / 60 + 1) return 'night';
    if (hour <= sr / 60 + 1.2) return 'dawn';
    if (hour >= ss / 60 - 1.6) return 'sunset';
    return 'day';
  }

  function resolvedSky(which) {
    var sky = which === 'A' ? state.skyA : state.skyB;
    if (!sky) return null;
    var st = which === 'A' ? state.A : state.B;
    var hour = (st.hour == null) ? (sky.hour == null ? 12 : sky.hour) : st.hour;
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
    } else {
      out.hour_temp = null;
    }
    out.weather = I18.weather(state.lang, out.weather_code, out.family);
    out.source_label = t('source.' + (sky.source === 'archive' ? 'archive' : 'forecast'));
    out.provenance = provenanceText(sky, hour, out);
    out.city = cityLabel(st.city) || sky.city || '';
    out.country = countryLabel(st.city) || sky.country || '';
    out.date_label = dateLabel(sky.date);
    out.date_full = dateFull(sky.date);
    // 문구도 그 시각의 날씨를 따라간다 (맑은 시각에 비 문구가 나오지 않도록)
    var q = I18.quote(state.lang, out.family, sky.quote_index == null ? 0 : sky.quote_index);
    out.quote = String(q || '').replace(/\{t\}/g, out.slot_label.toLowerCase());
    return out;
  }

  function specLabels() {
    return {
      high: t('spec.high').toUpperCase(), low: t('spec.low').toUpperCase(),
      temp: t('spec.temp').toUpperCase(),
      cloud: t('spec.cloud').toUpperCase(), precip: t('spec.precip').toUpperCase(),
      wind: t('spec.wind').toUpperCase(), sun: t('spec.sun').toUpperCase(),
      coord: t('spec.coord').toUpperCase(), source: t('spec.source').toUpperCase()
    };
  }

  /* ---------------------------------------------------------------- 렌더 */

  function renderPlate(which, quality) {
    var cvs = $(which === 'A' ? 'plateA' : 'plateB');
    if (!cvs) return;
    var sky = resolvedSky(which);
    var q = quality || 1;
    var W = Math.round(1080 * q), H = Math.round(1920 * q);
    if (cvs.width !== W || cvs.height !== H) { cvs.width = W; cvs.height = H; }
    var ctx = cvs.getContext('2d');
    if (!sky) { ctx.clearRect(0, 0, W, H); return; }
    var st = which === 'A' ? state.A : state.B;
    var opts = {
      note: st.note, watermark: true, tone: state.tone, draft: q < 1,
      L: specLabels()
    };
    if (which === 'A' && state.photo) opts.tag = t('stage.fromPhoto');
    SR.drawStory(ctx, W, H, sky, opts);
    if (which === 'A' && q === 1) scheduleExportBuild();
  }

  function renderAll(q) {
    renderPlate('A', q);
    if (state.mode === 'two') renderPlate('B', q);
  }

  /* ------------------------------------------------------------ 하루 바 */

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

    if (sky.timeline && sky.timeline.length > 1) {
      var stops = [];
      for (var i = 0; i < sky.timeline.length; i++) {
        stops.push(sky.timeline[i].pal[2] + ' ' + Math.round(i / (sky.timeline.length - 1) * 100) + '%');
      }
      fill.style.background = 'linear-gradient(90deg,' + stops.join(',') + ')';
    }
    var hour = (st.hour == null) ? (sky.hour || 12) : st.hour;
    var pct = clamp(hour / 24 * 100, 0, 100);
    if (now) now.style.left = pct + '%';
    if (lab) lab.textContent = hhmm(hour);
    if (range) range.value = String(Math.round(hour * 60));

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

    var bar = $(which === 'A' ? 'skybarA' : 'skybarB');
    if (bar) bar.style.opacity = (which === 'A' && state.photo) ? '0.4' : '1';

    // 관측 근거 표시도 같은 시각을 따라간다
    updateProv(which);
  }

  /* ------------------------------------------------------------ 시간대 */

  function sunriseHour(sky) { var m = parseHHMM(sky.sunrise); return m == null ? 6 : m / 60; }
  function sunsetHour(sky) { var m = parseHHMM(sky.sunset); return m == null ? 18 : m / 60; }
  function slotHour(sky, id) {
    var sr = sunriseHour(sky), ss = sunsetHour(sky);
    if (id === 'dawn') return Math.max(0.1, sr + 0.25);
    if (id === 'day') return (sr + ss) / 2;
    if (id === 'sunset') return Math.max(0.1, ss - 0.4);
    return Math.min(23.9, ss + 2.5);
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
        st.hour = sky ? slotHour(sky, id) : null;
        markSlots(which);
        if (sky) { updateBar(which); renderPlate(which, 1); updateSoundState(); persist(); syncUrl(); }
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
      kids[i].className = 'seg' + (on ? ' is-on' : '');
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
        renderAll(1);
        persist();
        syncUrl();
      });
      host.appendChild(b);
    });
  }

  /* -------------------------------------------------------------- 칩 */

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
    if (!host || !st.city) return;
    var id = st.city.chip ? st.city.chip.id : null;
    var kids = host.children;
    for (var i = 0; i < kids.length; i++) {
      kids[i].className = 'chip' + (kids[i].getAttribute('data-chip') === id ? ' is-on' : '');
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
    var input = $(which === 'A' ? 'cityA' : 'cityB');
    if (input) input.value = cityLabel(c);
    markChips(which);
    hideList(which);
    setBusy(which, true);
    loadSky(which);
  }

  /* --------------------------------------------------------- 도시 검색 */

  var searchTimers = {};

  function hideList(which) {
    var el = $(which === 'A' ? 'listA' : 'listB');
    var inp = $(which === 'A' ? 'cityA' : 'cityB');
    if (el) { el.hidden = true; el.innerHTML = ''; }
    if (inp) inp.setAttribute('aria-expanded', 'false');
  }

  function renderList(which, items) {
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
        n.textContent = c.name;
        var m = document.createElement('span');
        m.className = 'c-meta';
        m.textContent = [c.admin1 && c.admin1 !== c.name ? c.admin1 : '', c.country || ''].filter(Boolean).join(' · ');
        b.appendChild(n);
        b.appendChild(m);
        b.addEventListener('click', function () {
          pickCity(which, { chip: null, name: c.name, country: c.country || '', admin1: c.admin1 || '', lat: c.lat, lon: c.lon, tz: c.tz || 'auto' });
        });
        el.appendChild(b);
      });
    }
    el.hidden = false;
    if (inp) inp.setAttribute('aria-expanded', 'true');
  }

  function searchCities(which, q) {
    fetch('api/cities?q=' + encodeURIComponent(q) + '&lang=' + state.lang)
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) throw new Error('search failed');
        renderList(which, j.results || []);
      })
      .catch(function (e) { logErr(e); renderList(which, []); });
  }

  /* ------------------------------------------------------------- 불러오기 */

  function setBusy(which, on) {
    state.busy[which] = on;
    var fig = $(which === 'A' ? 'figA' : 'figB');
    if (fig) fig.className = 'plate' + (on ? ' is-busy' : '');
    var note = $('stageNote');
    if (note) {
      if (state.busy.A || state.busy.B) note.textContent = t('stage.loading');
      else note.textContent = stageNoteText();
    }
    var go = $('btnGo');
    if (go) go.disabled = !!(state.busy.A || state.busy.B);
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
    if (!st.city) { toast(t('err.bad_coords')); setBusy(which, false); return; }
    var hour = (st.hour == null) ? null : st.hour;
    var url = 'api/sky?date=' + encodeURIComponent(state.date) +
      '&lat=' + st.city.lat + '&lon=' + st.city.lon +
      '&tz=' + encodeURIComponent(st.city.tz || 'auto') +
      '&time_slot=' + encodeURIComponent(st.slot || 'day') +
      (hour == null ? '' : '&hour=' + hour.toFixed(2)) +
      '&name=' + encodeURIComponent(cityLabel(st.city)) +
      '&country=' + encodeURIComponent(countryLabel(st.city));
    var token = ++seq[which];
    setBusy(which, true);
    fetch(url)
      .then(function (r) { return r.json().then(function (j) { return { status: r.status, body: j }; }); })
      .then(function (res) {
        if (token !== seq[which]) return;
        var j = res.body;
        if (!j || j.ok !== true) {
          var code = (j && j.error) || null;
          throw new Error(code ? t('err.' + code) : ((j && j.message) || t('err.generic')));
        }
        applySky(which, j);
        setBusy(which, false);
      })
      .catch(function (e) {
        if (token !== seq[which]) return;
        logErr(e);
        setBusy(which, false);
        var msg = String(e && e.message || '');
        if (!msg || msg === 'Failed to fetch' || msg.indexOf('NetworkError') >= 0) msg = t('err.network');
        toast(msg.slice(0, 120));
      });
  }

  function applySky(which, sky) {
    if (which === 'A') state.skyA = sky; else state.skyB = sky;
    var st = which === 'A' ? state.A : state.B;
    if (!st.city) {
      st.city = { chip: null, name: sky.city || '', country: sky.country || '', lat: sky.lat, lon: sky.lon, tz: sky.timezone };
    } else {
      st.city.lat = sky.lat; st.city.lon = sky.lon; st.city.tz = sky.timezone;
    }
    if (st.slot && st.hour == null) st.hour = slotHour(sky, st.slot);
    else if (st.hour == null) st.hour = sky.hour == null ? 12 : sky.hour;

    var input = $(which === 'A' ? 'cityA' : 'cityB');
    if (input) input.value = cityLabel(st.city);
    markChips(which);
    markSlots(which);
    updateBar(which);
    renderPlate(which, 1);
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
  }

  function updateDiff() {
    var box = $('diff');
    if (!box) return;
    if (state.mode !== 'two' || !state.skyA || !state.skyB) { box.hidden = true; box.innerHTML = ''; return; }
    var a = resolvedSky('A'), b = resolvedSky('B');
    var parts = [];
    parts.push('<span><i style="background:' + a.palette[2] + '"></i>' + a.city + ' ' + fmtTemp(a.temp_max) + '</span>');
    parts.push('<span><i style="background:' + b.palette[2] + '"></i>' + b.city + ' ' + fmtTemp(b.temp_max) + '</span>');
    parts.push('<span>' + t('diff.cloud') + ' ' + Math.round(a.cloud) + '% / ' + Math.round(b.cloud) + '%</span>');
    parts.push('<span>' + t('diff.precip') + ' ' + fmtNum(a.precip, 1) + ' / ' + fmtNum(b.precip, 1) + ' mm</span>');
    box.innerHTML = parts.join('');
    box.hidden = false;
  }

  /* ------------------------------------------------------------- 모드 */

  function setMode(m) {
    state.mode = m;
    var one = m === 'one';
    $('modeOne').className = 'mode-btn' + (one ? ' is-on' : '');
    $('modeTwo').className = 'mode-btn' + (one ? '' : ' is-on');
    $('modeOne').setAttribute('aria-pressed', one ? 'true' : 'false');
    $('modeTwo').setAttribute('aria-pressed', one ? 'false' : 'true');
    $('figB').hidden = one;
    $('blockB').hidden = one;
    $('plates').className = 'plates' + (one ? '' : ' two');
    $('saveSub').textContent = one ? t('save.sub') : t('save.subDuo');
    $('stageNote').textContent = stageNoteText();
    updateDiff();
    if (!one) {
      if (!state.B.city) state.B.city = state.A.city;
      if (!state.skyB && state.B.city) { setBusy('B', true); loadSky('B'); }
      else if (state.skyB) { updateBar('B'); renderPlate('B', 1); }
    }
    persist();
    syncUrl();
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
    buildSlots('A'); buildSlots('B');
    buildTones();
    buildQuickDates();
    var a = $('cityA'), b = $('cityB');
    if (a) a.value = state.A.city ? cityLabel(state.A.city) : '';
    if (b) b.value = state.B.city ? cityLabel(state.B.city) : '';
    $('saveSub').textContent = state.mode === 'one' ? t('save.sub') : t('save.subDuo');
    $('stageNote').textContent = stageNoteText();
    if (state.A.note === '' && $('noteA')) $('noteA').value = '';
    updateBar('A');
    if (state.skyB) updateBar('B');
    updateDiff();
    updateSoundState();
    refreshPackButton();
    if (rerender !== false) renderAll(1);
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
    var btn = $('btnSound');
    if (!btn) return;
    var type = sky ? soundTypeAt(sky.hour, sky) : 'clear';
    if (state.sound && sky) {
      if (!Sound.play(type)) {
        state.sound = false;
        btn.className = 'tool';
        btn.setAttribute('aria-pressed', 'false');
        $('soundSub').textContent = t('sound.unsupported');
        toast(t('sound.unsupported'));
        return;
      }
    }
    btn.className = 'tool' + (state.sound ? ' is-on' : '');
    btn.setAttribute('aria-pressed', state.sound ? 'true' : 'false');
    $('soundSub').textContent = state.sound ? t('sound.' + (SOUND_KEY[type] || 'sea')) : t('tool.soundOff');
  }

  function toggleSound() {
    if (!Sound.supported()) { toast(t('sound.unsupported')); return; }
    state.sound = !state.sound;
    if (!state.sound) Sound.off();
    updateSoundState();
  }

  /* ------------------------------------------------------------ 내보내기 */

  function exportCanvas(q) {
    var a = resolvedSky('A');
    if (!a) return null;
    var s = q || 1;
    var c = document.createElement('canvas');
    c.width = Math.round(1080 * s);
    c.height = Math.round(1920 * s);
    var ctx = c.getContext('2d');
    var L = specLabels();
    if (state.mode === 'two' && state.skyB) {
      var b = resolvedSky('B');
      SR.drawDuo(ctx, c.width, c.height, a, b,
        { note: state.A.note, tone: state.tone },
        { note: state.B.note, tone: state.tone }, L);
    } else {
      var opts = { note: state.A.note, watermark: true, tone: state.tone, L: L };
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

  var buildTimer = null;
  function scheduleExportBuild() {
    clearTimeout(buildTimer);
    buildTimer = setTimeout(buildExport, 200);
  }
  function buildExport() {
    if (!state.skyA) return;
    var target = (state.mode === 'one') ? $('plateA') : exportCanvas(1);
    if (!target || !target.toBlob) return;
    try {
      target.toBlob(function (blob) {
        if (!blob) return;
        if (state.ready && state.ready.url && window.URL && URL.revokeObjectURL) URL.revokeObjectURL(state.ready.url);
        state.ready = (blob && window.URL) ? { url: URL.createObjectURL(blob), key: posterKey() } : null;
      }, 'image/png');
    } catch (e) { logErr(e); }
  }
  function posterKey() {
    var a = resolvedSky('A');
    if (!a) return '';
    return [state.mode, state.date, a.city, a.hour_label, state.A.note, state.B.note,
      state.tone, (state.photo ? 'p' : ''), (state.skyB ? state.skyB.city : '')].join('|');
  }

  function saveImage() {
    if (!state.skyA) { toast(t('err.bad_coords')); return; }
    var name = posterName();
    if (state.ready && state.ready.url && state.ready.key === posterKey()) {
      tapDownload(state.ready.url, name, false);
      state.ready = null;
      toast(t('save.done'));
      scheduleExportBuild();
      return;
    }
    var c = exportCanvas(1);
    if (!c) return;
    download(c, name);
  }

  /* -------------------------------------------------------------- 공유 */

  function shareUrl() {
    var base = CFG.SITE_URL || (location.origin + location.pathname);
    var p = urlParams();
    return base.replace(/\/$/, '') + (p.toString() ? '?' + p.toString() : '');
  }

  function urlParams() {
    var p = new URLSearchParams();
    p.set('d', state.date);
    if (state.mode === 'two') p.set('m', '2');
    if (state.tone !== 'natural') p.set('t', state.tone);
    function put(prefix, st, sky) {
      if (!st.city || !sky) return;
      p.set(prefix + 'la', String(st.city.lat));
      p.set(prefix + 'lo', String(st.city.lon));
      p.set(prefix + 'nm', cityLabel(st.city));
      p.set(prefix + 'ct', countryLabel(st.city));
      p.set(prefix + 'tz', st.city.tz || 'auto');
      if (st.hour != null) p.set(prefix + 'h', st.hour.toFixed(2));
    }
    put('a', state.A, state.skyA);
    put('b', state.B, state.skyB);
    return p;
  }

  function syncUrl() {
    try {
      var p = urlParams();
      var url = location.pathname + (p.toString() ? '?' + p.toString() : '');
      history.replaceState(null, '', url);
    } catch (e) { /* noop */ }
  }

  function shareCaption() {
    var a = resolvedSky('A');
    if (!a) return '';
    var line = t('share.tpl', {
      city: a.city, date: a.date_full, hour: a.hour_label, weather: a.weather,
      high: fmtTemp(a.temp_max), low: fmtTemp(a.temp_min)
    });
    if (!line || line === 'share.tpl') {
      line = a.city + ' · ' + a.date_full + ' ' + a.hour_label + ' — ' + a.weather;
    }
    var url = shareUrl();
    var tag = '#SkyArchive' + (CFG.X_HANDLE ? ' @' + String(CFG.X_HANDLE).replace(/^@/, '') : '');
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
    var c = exportCanvas(1);
    if (!c || !c.toBlob) return;
    c.toBlob(function (blob) {
      if (!blob) return;
      var a = resolvedSky('A');
      var file = new File([blob], posterName(), { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'SkyArchive', text: shareCaption() }).catch(function (e) { logErr(e); });
      }
    }, 'image/png');
  }

  /* ------------------------------------------------------------- 패키지 */

  function openPack() {
    var sky = resolvedSky('A');
    if (!sky) { toast(t('err.bad_coords')); return; }
    $('sheet').hidden = false;
    document.body.style.overflow = 'hidden';
    var a4 = $('packA4'), lock = $('packLock');
    a4.width = 1240; a4.height = 1754;
    SR.drawA4(a4.getContext('2d'), 1240, 1754, sky, { tone: state.tone }, specLabels());
    lock.width = 1179; lock.height = 2556;
    SR.drawLock(lock.getContext('2d'), 1179, 2556, sky, { tone: state.tone }, specLabels());

    refreshPackButton();
  }

  function refreshPackButton() {
    var url = (CFG.LEMON_SQUEEZY_CHECKOUT_URL || '').trim();
    var buy = $('packBuy');
    var note = $('packNote');
    if (!buy) return;
    if (url) {
      buy.href = url + (url.indexOf('?') >= 0 ? '&' : '?') + 'embed=0';
      buy.textContent = t('pack.cta');
      buy.classList.remove('is-demo');
      if (note) note.textContent = t('pack.noteLive');
    } else {
      buy.href = '#';
      buy.textContent = t('pack.demo');
      buy.classList.add('is-demo');
      if (note) note.textContent = t('pack.note');
    }
  }

  function closeSheets() {
    $('sheet').hidden = true;
    $('shareSheet').hidden = true;
    document.body.style.overflow = '';
  }

  function savePreview() {
    var sky = resolvedSky('A');
    if (!sky) return;
    var c = document.createElement('canvas');
    c.width = 1240; c.height = 1754;
    SR.drawA4(c.getContext('2d'), 1240, 1754, sky, { tone: state.tone }, specLabels());
    download(c, posterName('SkyArchive_pack'));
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
        renderPlate('A', 1);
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
    renderPlate('A', 1);
    updateBar('A');
    persist();
  }

  /* ------------------------------------------------------------ 날짜 칩 */

  function shiftDate(base, d) {
    var dt = new Date(base.getTime());
    if (d.offset) dt.setDate(dt.getDate() + d.offset);
    if (d.years) dt.setFullYear(dt.getFullYear() - d.years);
    return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
  }

  function quickDefs() {
    return [
      { key: 'quick.today', offset: 0 },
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
    var p = new URLSearchParams(location.search);
    if (!p.get('d')) return false;
    var d = p.get('d');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    state.date = d;
    if (p.get('m') === '2') state.mode = 'two';
    var tn = p.get('t');
    if (tn && (SR.TONES || []).indexOf(tn) >= 0) state.tone = tn;
    function take(prefix) {
      var la = p.get(prefix + 'la'), lo = p.get(prefix + 'lo');
      if (la == null || lo == null) return null;
      var lat = Number(la), lon = Number(lo);
      if (!isFinite(lat) || !isFinite(lon)) return null;
      var nm = p.get(prefix + 'nm') || '';
      return {
        city: { chip: matchChip(lat, lon), name: nm, country: p.get(prefix + 'ct') || '', lat: lat, lon: lon, tz: p.get(prefix + 'tz') || 'auto' },
        hour: p.get(prefix + 'h') == null ? null : Number(p.get(prefix + 'h'))
      };
    }
    var a = take('a');
    if (a) { state.A.city = a.city; state.A.hour = a.hour; }
    var b = take('b');
    if (b) { state.B.city = b.city; state.B.hour = b.hour; }
    return true;
  }

  function matchChip(lat, lon) {
    for (var i = 0; i < CHIPS.length; i++) {
      if (Math.abs(CHIPS[i].lat - lat) < 0.02 && Math.abs(CHIPS[i].lon - lon) < 0.02) return CHIPS[i];
    }
    return null;
  }

  function restoreSaved() {
    var savedDate = load('sa.date');
    var savedA = load('sa.a');
    if (savedDate && /^\d{4}-\d{2}-\d{2}$/.test(savedDate)) state.date = savedDate;
    if (savedA && savedA.city && savedA.city.lat != null) {
      state.A = {
        city: savedA.city.chip ? { chip: matchChip(savedA.city.lat, savedA.city.lon) || null, name: savedA.city.name, country: savedA.city.country, lat: savedA.city.lat, lon: savedA.city.lon, tz: savedA.city.tz } : savedA.city,
        hour: savedA.hour == null ? null : savedA.hour,
        slot: savedA.slot || null,
        note: savedA.note || ''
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
    add('400 40px "Bodoni Moda"', 'Seoul');
    add('300 30px Inter', 'The sky');
    add('400 20px "JetBrains Mono"', '0123');
    add('400 30px "Noto Sans KR"', '서울');
    add('300 30px "Noto Sans JP"', '東京');
    add('400 40px "Noto Serif KR"', '서울');
    return Promise.race([
      Promise.all(jobs.map(function (p) { return p.catch(function () { }); })),
      new Promise(function (r) { setTimeout(r, 2500); })
    ]);
  }

  function boot() {
    // 언어
    var saved = null;
    try { saved = localStorage.getItem(LANG_KEY); } catch (e) { /* noop */ }
    var lang = saved || I18.detect();
    if (I18.LANGS.indexOf(lang) < 0) lang = 'en';
    state.lang = lang;
    document.documentElement.lang = lang;
    document.title = t('meta.title');
    I18.apply(document, lang);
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
    }

    if (!state.A.city) {
      // 기본 도시는 언제나 전 세계 대표 도시 — 첫 화면(1974-03-21 서울)과 같은 서울로 맞춘다
      var dflt = lang === 'ko' ? 'seoul' : lang === 'ja' ? 'tokyo' : lang === 'en' ? 'newyork' : 'seoul';
      if (!restored) dflt = 'seoul';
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
      $('plates').className = 'plates two';
      $('modeTwo').className = 'mode-btn is-on';
      $('modeOne').className = 'mode-btn';
      $('modeTwo').setAttribute('aria-pressed', 'true');
      $('modeOne').setAttribute('aria-pressed', 'false');
    }

    $('dateA').max = TODAY;
    $('dateA').value = state.date;
    $('formHint').textContent = '1940 — ' + TODAY;
    if ($('noteA')) $('noteA').value = state.A.note || '';
    if ($('noteB')) $('noteB').value = state.B.note || '';

    buildChips('A'); buildChips('B');
    buildSlots('A'); buildSlots('B');
    buildTones();
    buildQuickDates();
    renderPhotoUI();

    var savedPhoto = load('sa.photo');
    if (savedPhoto && savedPhoto.length >= 4) {
      state.photo = { palette: savedPhoto, thumb: '' };
      renderPhotoUI();
    }

    var nowH = new Date().getHours() + new Date().getMinutes() / 60;
    if (state.A.hour == null) state.A.hour = nowH;
    if (state.B.hour == null) state.B.hour = nowH;
    if ($('cityA')) $('cityA').value = cityLabel(state.A.city);
    if ($('cityB')) $('cityB').value = cityLabel(state.B.city);

    // 첫 화면: 미리 만들어 둔 아카이브 플레이트로 즉시 그린다
    function paintHero() {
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
          renderPlate('A', 1);
          $('stageNote').textContent = stageNoteText();
          return true;
        })
        .catch(function (e) { logErr(e); return false; });
    }

    waitFonts().then(function () {
      paintHero().then(function (ok) {
        if (!ok) { setBusy('A', true); loadSky('A'); }
        if (state.mode === 'two') { setBusy('B', true); loadSky('B'); }
        // URL로 들어왔거나 저장된 상태가 있으면 실제 기록으로 다시 확인한다
        if ((fromUrl || restored) && state.A.city) loadSky('A');
      });
    });

    // ── 이벤트
    $('modeOne').addEventListener('click', function () { setMode('one'); });
    $('modeTwo').addEventListener('click', function () { setMode('two'); });
    $('btnSound').addEventListener('click', toggleSound);
    $('btnSave').addEventListener('click', saveImage);
    $('btnShare').addEventListener('click', openShare);
    $('btnPack').addEventListener('click', openPack);
    $('sheetClose').addEventListener('click', closeSheets);
    $('shareClose').addEventListener('click', closeSheets);
    $('sheet').addEventListener('click', function (e) { if (e.target && e.target.getAttribute('data-close')) closeSheets(); });
    $('shareSheet').addEventListener('click', function (e) { if (e.target && e.target.getAttribute('data-close')) closeSheets(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeSheets(); });
    $('packSave').addEventListener('click', savePreview);
    $('packBuy').addEventListener('click', function (e) {
      if (!(CFG.LEMON_SQUEEZY_CHECKOUT_URL || '').trim()) {
        e.preventDefault();
        toast(t('pack.soon'));
      }
    });
    $('shareCopy').addEventListener('click', function () {
      copyText($('shareCaption').textContent);
      toast(t('share.copied'));
    });
    $('shareDownload').addEventListener('click', saveImage);
    $('shareImage').addEventListener('click', shareImageFile);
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
          clearTimeout(searchTimers[which]);
          if (q.length < 2) { hideList(which); return; }
          searchTimers[which] = setTimeout(function () { searchCities(which, q); }, 280);
        });
        input.addEventListener('keydown', function (e) {
          if (e.key === 'Escape') hideList(which);
          if (e.key === 'Enter') {
            e.preventDefault();
            var first = $(which === 'A' ? 'listA' : 'listB');
            if (first && !first.hidden && first.firstChild && first.firstChild.click) first.firstChild.click();
          }
        });
        input.addEventListener('blur', function () { setTimeout(function () { hideList(which); }, 180); });
      }
      if (range) {
        range.addEventListener('input', function () {
          var st = which === 'A' ? state.A : state.B;
          st.hour = parseInt(range.value, 10) / 60;
          st.slot = null;
          updateBar(which);
          markSlots(which);
          renderPlate(which, 0.55);
          updateDiff();
        });
        var commit = function () {
          var st = which === 'A' ? state.A : state.B;
          st.hour = parseInt(range.value, 10) / 60;
          st.slot = null;
          renderPlate(which, 1);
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
      state.A.note = $('noteA').value.slice(0, 24);
      renderPlate('A', 1);
      persist();
    });
    $('noteB').addEventListener('input', function () {
      state.B.note = $('noteB').value.slice(0, 24);
      if (state.mode === 'two') renderPlate('B', 1);
      persist();
    });
    $('form').addEventListener('submit', function (e) {
      e.preventDefault();
      state.heroUsed = false;
      loadSky('A');
      if (state.mode === 'two') loadSky('B');
    });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') { if (state.sound) Sound.off(); }
      else if (state.sound) updateSoundState();
    });

    if (!state.skyA) renderPlate('A', 1);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
