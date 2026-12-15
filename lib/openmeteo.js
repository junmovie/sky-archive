'use strict';
/**
 * Open-Meteo 연동 (의존성 없이 Node 18+ 의 전역 fetch만 사용)
 *
 * - archive-api  : ERA5 재분석 (1940 ~ 약 5일 전)
 * - api/forecast : 최근 날짜/미래 (ICON 등)
 * 아카이브가 비어 있으면 자동으로 예보 API로 넘어간다. (원본 미니앱과 같은 순서)
 */

const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const GEO_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

const DAILY_VARS = [
  'weather_code',
  'temperature_2m_max',
  'temperature_2m_min',
  'precipitation_sum',
  'cloud_cover_mean',
  'wind_speed_10m_max',
  'sunrise',
  'sunset'
].join(',');

/**
 * 같은 날 1시간 단위 값 — 하루 대표값만으로는 "낮엔 맑고 밤엔 비" 같은 날을
 * 그릴 수 없어서, 시각별 실제 기록을 함께 받는다.
 * (archive-api 의 ERA5, forecast 의 ICON/ECMWF 모두 같은 파라미터를 지원한다.)
 */
const HOURLY_VARS = [
  'weather_code',
  'cloud_cover',
  'precipitation',
  'temperature_2m',
  'wind_speed_10m'
].join(',');

const TIMEOUT_MS = 7000;

async function getJson(url, params) {
  const qs = new URLSearchParams(params).toString();
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(function () { controller.abort(); }, TIMEOUT_MS) : null;
  try {
    const res = await fetch(url + '?' + qs, {
      signal: controller ? controller.signal : undefined,
      headers: { 'accept': 'application/json', 'user-agent': 'SkyArchive/1.0 (+https://skyarchive.app)' }
    });
    if (!res.ok) throw new Error('http ' + res.status);
    const json = await res.json();
    if (json && json.error) throw new Error(String(json.reason || 'upstream error'));
    return json;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * hourly 응답을 "시(0~23) 인덱스의 24칸 배열"로 바꾼다.
 * 없는 시각은 null 로 남겨 엔진이 하루 대표값으로 메우게 한다.
 * (timezone 을 넘기면 시각은 그 좌표의 현지 시각이라 date 접두사로 걸러 낸다.)
 */
function mapHourly(hourly, date) {
  const out = new Array(24).fill(null);
  if (!hourly || !Array.isArray(hourly.time)) return out;
  const pick = function (arr, i) {
    if (!Array.isArray(arr)) return null;
    const n = Number(arr[i]);
    return isFinite(n) ? n : null;
  };
  for (let i = 0; i < hourly.time.length; i++) {
    const t = String(hourly.time[i] || '');
    if (t.indexOf('T') < 0) continue;
    if (date && t.slice(0, 10) !== date) continue;
    const h = parseInt(t.slice(11, 13), 10);
    if (!isFinite(h) || h < 0 || h > 23) continue;
    out[h] = {
      h: h,
      code: pick(hourly.weather_code, i),
      cloud: pick(hourly.cloud_cover, i),
      precip: pick(hourly.precipitation, i),
      temp: pick(hourly.temperature_2m, i),
      wind: pick(hourly.wind_speed_10m, i)
    };
  }
  return out;
}

async function fetchDaily(url, lat, lon, tz, date) {
  const json = await getJson(url, {
    latitude: lat,
    longitude: lon,
    start_date: date,
    end_date: date,
    daily: DAILY_VARS,
    hourly: HOURLY_VARS,
    timezone: tz
  });
  const d = (json && json.daily) || {};
  const times = d.time || [];
  if (!times.length) throw new Error('no daily row');
  const row = {};
  Object.keys(d).forEach(function (k) {
    if (k === 'time') return;
    row[k] = Array.isArray(d[k]) ? d[k][0] : null;
  });
  if (row.temperature_2m_max == null && row.weather_code == null) throw new Error('empty row');
  // 1시간 단위 관측/예보 (24칸). null 이면 엔진이 하루 대표값으로 채운다.
  row.hourly = mapHourly(json && json.hourly, date);
  return row;
}

/**
 * 하루치 기상 기록.
 * @returns {{row: object, source: 'archive'|'forecast'|'forecast-auto', errors: string[]}}
 */
async function weatherRow(date, lat, lon, tz) {
  const errors = [];
  const tries = [
    [ARCHIVE_URL, tz, 'archive'],
    [FORECAST_URL, tz, 'forecast'],
    [FORECAST_URL, 'auto', 'forecast-auto']
  ];
  for (const t of tries) {
    try {
      const row = await fetchDaily(t[0], lat, lon, t[1], date);
      return { row: row, source: t[2], errors: errors };
    } catch (err) {
      errors.push(t[2] + ': ' + (err && err.message ? err.message : err));
    }
  }
  const e = new Error(errors.join('; '));
  e.code = 'upstream_failed';
  e.detail = errors;
  throw e;
}

/**
 * Open-Meteo 지오코딩 결과 정리.
 * 1) 인구 내림차순 (부산검색 → 부산광역시가 1순위)
 * 2) 위·경도를 소수점 첫째 자리(약 0.1도 ≈ 11km)로 뚝은 같은 칸이면 하나만 —
 *    'Busan'과 'Pusan'처럼 같은 도시가 다른 표기로 중복되지 않는다.
 */
function rankPlaces(items, count, fallbackName) {
  const limit = count || 8;
  const coord = function (v) {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return isFinite(n) ? n : null;
  };
  const list = (Array.isArray(items) ? items : []).slice().sort(function (a, b) {
    return (Number(b.population) || 0) - (Number(a.population) || 0);
  });
  const out = [];
  const seen = Object.create(null);
  for (let i = 0; i < list.length; i++) {
    const it = list[i] || {};
    const lat = coord(it.latitude);
    const lon = coord(it.longitude);
    if (lat === null || lon === null) continue;
    const cell = lat.toFixed(1) + ',' + lon.toFixed(1);
    if (seen[cell]) continue;
    seen[cell] = true;
    out.push({
      name: it.name || fallbackName || '',
      country: it.country || '',
      admin1: it.admin1 || '',
      lat: Math.round(lat * 10000) / 10000,
      lon: Math.round(lon * 10000) / 10000,
      tz: it.timezone || 'auto'
    });
    if (out.length >= limit) break;
  }
  return out;
}

async function geocodeOpenMeteo(q, lang, count) {
  const json = await getJson(GEO_URL, {
    name: q,
    count: 20,                 // 넉넉히 받아 정렬·중복 제거 후 잘라 쓴다
    language: lang || 'en',
    format: 'json'
  });
  return rankPlaces((json && json.results) || [], count || 8, q);
}

async function geocodeNominatim(q, lang, count) {
  const acceptLang = lang === 'ko' ? 'ko,en' : lang === 'ja' ? 'ja,en' : 'en';
  const json = await getJson(NOMINATIM_URL, {
    q: q,
    format: 'jsonv2',
    addressdetails: 1,
    limit: count || 8,
    'accept-language': acceptLang
  });
  const list = Array.isArray(json) ? json : [];
  return list.map(function (it) {
    const addr = it.address || {};
    const cc = String(addr.country_code || '').toLowerCase();
    const name = it.name || addr.town || addr.village || addr.suburb || addr.city_district || addr.city || addr.county || q;
    const adminParts = [addr.province || addr.state || '', addr.city || addr.county || ''].filter(function (x, i, arr) {
      return x && x !== name && arr.indexOf(x) === i;
    });
    return {
      name: name,
      country: addr.country || '',
      admin1: adminParts.join(' '),
      lat: Math.round(Number(it.lat) * 10000) / 10000,
      lon: Math.round(Number(it.lon) * 10000) / 10000,
      tz: cc === 'kr' ? 'Asia/Seoul' : cc === 'jp' ? 'Asia/Tokyo' : 'auto'
    };
  }).filter(function (c) { return isFinite(c.lat) && isFinite(c.lon); });
}

function normName(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9가-힣ぁ-んァ-ン一-龥]/g, '');
}

/** 같은 곳으로 볼지 — 아주 가까우면 같은 곳, 조금 멀어도 이름이 겹치면 같은 곳 */
function samePlace(a, b) {
  const dLat = Math.abs(a.lat - b.lat);
  const dLon = Math.abs(a.lon - b.lon);
  if (dLat < 0.02 && dLon < 0.02) return true;
  if (dLat < 0.25 && dLon < 0.25) {
    const na = normName(a.name);
    const nb = normName(b.name);
    if (!na || !nb) return false;
    if (na === nb) return true;
    if (na.indexOf(nb) === 0 || nb.indexOf(na) === 0) return true;
  }
  return false;
}

async function geocode(q, lang, count) {
  const limit = count || 8;
  const isKorean = /[가-힣]/.test(q);
  const isDetailedKorean = isKorean && (/[읍면동리가구군]$/.test(q) || /\s/.test(q));
  let primary = [];
  try {
    primary = await geocodeOpenMeteo(q, lang, limit);
  } catch (_) {}

  // 한국어 지명은 OSM(Nominatim)이 행정 단위를 훨씬 잘 잡는다.
  // 예: '부산' → Open-Meteo 는 동네 '부산'만, Nominatim 은 '부산광역시'를 돌려준다.
  const wantSecondary = isKorean || isDetailedKorean || primary.length < 3;
  if (!wantSecondary && primary.length >= 3) {
    return primary.slice(0, limit);
  }

  let secondary = [];
  try {
    secondary = await geocodeNominatim(q, lang, limit);
  } catch (_) {}

  // 한국어 검색은 행정 단위(Nominatim)를 앞에, 라틴 문자 검색은 인구순(Open-Meteo)을 앞에 둔다.
  const merged = isKorean ? secondary.concat(primary) : primary.concat(secondary);
  const out = [];
  for (const item of merged) {
    const dup = out.some(function (x) { return samePlace(x, item); });
    if (!dup) out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

module.exports = {
  weatherRow, geocode, geocodeOpenMeteo, geocodeNominatim, fetchDaily, mapHourly, rankPlaces,
  ARCHIVE_URL, FORECAST_URL, GEO_URL, NOMINATIM_URL, DAILY_VARS, HOURLY_VARS
};
