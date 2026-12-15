/*!
 * SkyArchive — 주소(URL) 상태
 *
 * 공유 링크에 담기는 상태를 읽고 쓰는 부분만 따로 떼어 두었다.
 * (브라우저 없이 테스트할 수 있게 — 2분할 링크의 b* 파라미터가 사라지던 문제를 잡는다)
 *
 *   ?d=1974-03-21&m=2&t=film&au=2
 *    &ala=37.5665&alo=126.978&anm=Seoul&act=South+Korea&atz=Asia/Seoul&ah=16.82&au=2
 *    &bla=48.8566&blo=2.3522&bnm=Paris&bct=France&btz=Europe/Paris&bh=12.52
 */
(function (global) {
  'use strict';

  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  function num(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  /** a* · b* 한 쌍을 읽는다 */
  function take(p, prefix) {
    var lat = num(p.get(prefix + 'la'));
    var lon = num(p.get(prefix + 'lo'));
    if (lat === null || lon === null) return null;
    return {
      lat: lat,
      lon: lon,
      name: p.get(prefix + 'nm') || '',
      country: p.get(prefix + 'ct') || '',
      tz: p.get(prefix + 'tz') || 'auto',
      hour: num(p.get(prefix + 'h')),
      level: num(p.get(prefix + 'u')),
      note: (p.get(prefix + 'n') || '').slice(0, 60)
    };
  }

  /** 공유 링크(query string) → 상태. 날짜가 없거나 형식이 틀리면 null */
  function parse(search) {
    var p;
    try {
      p = new URLSearchParams(search || '');
    } catch (e) {
      return null;
    }
    var d = p.get('d');
    if (!d || !DATE_RE.test(d)) return null;
    var b = take(p, 'b');
    return {
      date: d,
      mode: (p.get('m') === '2' || !!b) ? 'two' : 'one',
      tone: p.get('t') || null,
      A: take(p, 'a'),
      B: take(p, 'b')
    };
  }

  function clampLevel(v) {
    var n = Math.round(Number(v));
    if (!isFinite(n)) return 1;
    return n < 0 ? 0 : n > 2 ? 2 : n;
  }

  function put(p, prefix, st) {
    if (!st || !st.city) return;
    var lat = num(st.city.lat);
    var lon = num(st.city.lon);
    if (lat === null || lon === null) return;
    p.set(prefix + 'la', String(lat));
    p.set(prefix + 'lo', String(lon));
    if (st.name) p.set(prefix + 'nm', st.name);
    if (st.country) p.set(prefix + 'ct', st.country);
    p.set(prefix + 'tz', st.city.tz || 'auto');
    var h = num(st.hour);
    if (h !== null) p.set(prefix + 'h', h.toFixed(2));
    /* 빛공해 등급(0 시골 / 1 중소도시 / 2 대도시) — 공유 링크에서도 같은 밤하늘 */
    var lv = num(st.level);
    if (lv !== null) p.set(prefix + 'u', String(clampLevel(lv)));
    if (st.note) p.set(prefix + 'n', String(st.note).slice(0, 60));
  }

  /**
   * 상태 → URLSearchParams
   * 하늘이 아직 안 왔어도(로딩 중) 좌표는 반드시 남긴다 —
   * 그래야 2분할 링크의 bla/bnm 이 다른 갱신에 밀려 지워지지 않는다.
   */
  function build(o) {
    var p = new URLSearchParams();
    if (!o || !o.date) return p;
    p.set('d', o.date);
    if (o.mode === 'two') p.set('m', '2');
    if (o.tone && o.tone !== 'natural') p.set('t', o.tone);
    put(p, 'a', o.A);
    if (o.mode === 'two') put(p, 'b', o.B);
    return p;
  }

  /** 두 하늘 중 b 쪽이 실제로 들어 있는지 (2분할 복원 판단용) */
  function hasSecond(state) {
    return !!(state && state.mode === 'two' && state.B && state.B.lat != null);
  }

  global.SkyUrl = { parse: parse, build: build, take: take, hasSecond: hasSecond };
})(typeof window !== 'undefined' ? window : globalThis);
