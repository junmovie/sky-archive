'use strict';
/**
 * GET /api/cities?q=Paris&lang=en
 *
 * 도시 검색. Open-Meteo Geocoding API를 쓰고, 실패하면 내장 목록으로 대체한다.
 * 검색어가 비어 있으면 대표 도시 목록을 돌려준다.
 */

const { geocode } = require('../lib/openmeteo');
const { query, sendJson, methodOk, logError } = require('../lib/http');

// 지오코딩이 죽었을 때 쓰는 안전망. 이름은 언어별로 갖고 있는다.
const FALLBACK = [
  { names: { en: 'Yeosu', ko: '여수', ja: '麗水' }, country: { en: 'South Korea', ko: '대한민국', ja: '韓国' }, admin1: { en: 'Jeollanam-do', ko: '전라남도', ja: '全羅南道' }, lat: 34.7601, lon: 127.6621, tz: 'Asia/Seoul' },
  { names: { en: 'Seoul', ko: '서울', ja: 'ソウル' }, country: { en: 'South Korea', ko: '대한민국', ja: '韓国' }, admin1: { en: 'Seoul', ko: '서울특별시', ja: 'ソウル特別市' }, lat: 37.5665, lon: 126.978, tz: 'Asia/Seoul' },
  { names: { en: 'Busan', ko: '부산', ja: '釜山' }, country: { en: 'South Korea', ko: '대한민국', ja: '韓国' }, admin1: { en: 'Busan', ko: '부산광역시', ja: '釜山広域市' }, lat: 35.1796, lon: 129.0756, tz: 'Asia/Seoul' },
  { names: { en: 'Tokyo', ko: '도쿄', ja: '東京' }, country: { en: 'Japan', ko: '일본', ja: '日本' }, admin1: { en: 'Tokyo', ko: '도쿄도', ja: '東京都' }, lat: 35.6762, lon: 139.6503, tz: 'Asia/Tokyo' },
  { names: { en: 'Paris', ko: '파리', ja: 'パリ' }, country: { en: 'France', ko: '프랑스', ja: 'フランス' }, admin1: { en: 'Île-de-France', ko: '일드프랑스', ja: 'イル・ド・フランス' }, lat: 48.8566, lon: 2.3522, tz: 'Europe/Paris' },
  { names: { en: 'New York', ko: '뉴욕', ja: 'ニューヨーク' }, country: { en: 'United States', ko: '미국', ja: 'アメリカ' }, admin1: { en: 'New York', ko: '뉴욕주', ja: 'ニューヨーク州' }, lat: 40.7128, lon: -74.006, tz: 'America/New_York' },
  { names: { en: 'London', ko: '런던', ja: 'ロンドン' }, country: { en: 'United Kingdom', ko: '영국', ja: 'イギリス' }, admin1: { en: 'England', ko: '잉글랜드', ja: 'イングランド' }, lat: 51.5074, lon: -0.1278, tz: 'Europe/London' },
  { names: { en: 'Kyoto', ko: '교토', ja: '京都' }, country: { en: 'Japan', ko: '일본', ja: '日本' }, admin1: { en: 'Kyoto', ko: '교토부', ja: '京都府' }, lat: 35.0116, lon: 135.7681, tz: 'Asia/Tokyo' }
];

const CACHE = new Map();
const CACHE_MAX = 300;
const CACHE_TTL = 1000 * 60 * 60 * 24 * 7;

function pick(obj, lang) {
  if (!obj) return '';
  return obj[lang] || obj.en || '';
}

function localized(c, lang) {
  return {
    name: pick(c.names, lang),
    country: pick(c.country, lang),
    admin1: pick(c.admin1, lang),
    lat: c.lat,
    lon: c.lon,
    tz: c.tz
  };
}

function cacheGet(key) {
  const hit = CACHE.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL) { CACHE.delete(key); return null; }
  return hit.value;
}

function cacheSet(key, value) {
  if (CACHE.size >= CACHE_MAX) {
    const first = CACHE.keys().next();
    if (!first.done) CACHE.delete(first.value);
  }
  CACHE.set(key, { at: Date.now(), value: value });
}

function normLang(v) {
  const s = String(v || '').toLowerCase();
  if (/^ko/.test(s)) return 'ko';
  if (/^ja/.test(s)) return 'ja';
  if (/^[a-z]{2}(-[a-z]{2,4})?$/.test(s)) return s.slice(0, 2);
  return 'en';
}

module.exports = async function handler(req, res) {
  if (!methodOk(req, res, ['GET', 'HEAD'])) return;

  const q = query(req);
  const lang = normLang(q.lang);
  let term = typeof q.q === 'string' ? q.q.trim() : '';
  if (term.length > 60) term = term.slice(0, 60);

  if (!term) {
    return sendJson(res,
      200,
      { ok: true, query: '', lang: lang, source: 'default', results: FALLBACK.slice(0, 8).map(function (c) { return localized(c, lang); }) },
      'public, s-maxage=86400, stale-while-revalidate=604800');
  }

  const key = lang + '|' + term.toLowerCase();
  const hit = cacheGet(key);
  if (hit) {
    return sendJson(res, 200,
      { ok: true, query: term, lang: lang, source: 'cache', results: hit },
      'public, s-maxage=86400, stale-while-revalidate=604800');
  }

  try {
    const results = await geocode(term, lang, 8);
    if (!results.length) throw new Error('no result');
    cacheSet(key, results);
    return sendJson(res, 200,
      { ok: true, query: term, lang: lang, source: 'open-meteo', results: results },
      'public, s-maxage=86400, stale-while-revalidate=604800');
  } catch (err) {
    logError('api/cities', err);
    const low = term.toLowerCase();
    const local = FALLBACK.filter(function (c) {
      return Object.keys(c.names).some(function (k) {
        return c.names[k].toLowerCase().indexOf(low) >= 0;
      }) || Object.keys(c.country).some(function (k) {
        return c.country[k].toLowerCase().indexOf(low) >= 0;
      });
    }).map(function (c) { return localized(c, lang); });

    return sendJson(res, 200, {
      ok: true,
      query: term,
      lang: lang,
      source: 'fallback',
      results: local.length ? local : FALLBACK.slice(0, 5).map(function (c) { return localized(c, lang); })
    }, 'no-store');
  }
};

module.exports.config = { maxDuration: 10 };
