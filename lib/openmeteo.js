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
  'wind_speed_10m',
  'relative_humidity_2m',
  'dew_point_2m',
  'surface_pressure',
  'cloud_cover_low',
  'cloud_cover_mid',
  'cloud_cover_high'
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
      wind: pick(hourly.wind_speed_10m, i),
      dew: pick(hourly.dew_point_2m, i),
      rh: pick(hourly.relative_humidity_2m, i),
      pres: pick(hourly.surface_pressure, i),
      cl_low: pick(hourly.cloud_cover_low, i),
      cl_mid: pick(hourly.cloud_cover_mid, i),
      cl_high: pick(hourly.cloud_cover_high, i)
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
  // 해발고도(m) — 대기 레일리 산란 깊이·기압 보정에 쓴다.
  row.elevation = (json && typeof json.elevation === 'number' && isFinite(json.elevation)) ? json.elevation : null;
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
 *
 * feature_code 는 뒤에서 '행정구역인지' 판단하는 데만 쓰고 결과에서 지운다.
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
      tz: it.timezone || 'auto',
      /* 인구 — 빛공해 등급(밤하늘 별·도시 불빛)을 가르는 데 쓴다 */
      population: Math.round(Number(it.population) || 0),
      feature_code: it.feature_code || ''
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

/**
 * OSM 이 새 행정명으로 바꿔 둔 이름 — 화면에는 익숙한 표기를 쓴다.
 * (예: '전남광주통합특별시' → '전라남도')
 */
const ADMIN_ALIAS = {
  '전남광주통합특별시': '전라남도',
  '전남광주특별시': '전라남도',
  '전북특별자치도': '전북특별자치도',
  '강원특별자치도': '강원특별자치도',
  '제주특별자치도': '제주특별자치도',
  '전남광주통합특별자치도': '전라남도'
};

/** 행정명 표기 정리 — 별칭을 풀고 공백을 다듬는다 */
function cleanAdminName(v) {
  const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  return ADMIN_ALIAS[s] || s;
}

/**
 * Nominatim 결과의 '행정구역 등급' — 작을수록 앞에 둔다.
 *  0: 시·군·구·도 (boundary/administrative, place/city·town·administrative …)
 *  1: 동·리·읍 같은 정착지 (place/suburb·village·quarter …)
 *  2: 산·물길·부지 같은 지형
 *  3: 역·건물·학교·상점 같은 시설 (여수엑스포역·여수문화방송 …)
 */
function nominatimTier(it) {
  const cat = String((it && (it.category || it.class)) || '');
  const type = String((it && it.type) || '');
  if (cat === 'boundary' || cat === 'place') {
    if (/^(city|town|municipality|county|state|province|region|administrative|borough|district|island)$/.test(type)) return 0;
    return 1;
  }
  if (cat === 'natural' || cat === 'waterway' || cat === 'water' || cat === 'landuse' || cat === 'aeroway') return 2;
  return 3;
}

/** 같은 항목이 두 번 오지 않게 (OSM id 기준) */
function nominatimKey(it) {
  if (!it) return '';
  if (it.place_id != null) return 'p' + it.place_id;
  const id = it.osm_type && it.osm_id ? it.osm_type + it.osm_id : '';
  return id || String(it.lat) + ',' + String(it.lon) + ',' + String(it.name || '');
}

/**
 * Nominatim 결과 정렬 — 시·군·구가 역·건물보다 먼저.
 * 같은 등급이면 place_rank(큰 값 = 더 좁은 동네) → importance → 원래 순서.
 */
function rankNominatim(items) {
  const list = (Array.isArray(items) ? items : []).map(function (it, i) {
    return { it: it, i: i, tier: nominatimTier(it) };
  });
  list.sort(function (a, b) {
    if (a.tier !== b.tier) return a.tier - b.tier;
    const pa = Number(a.it.place_rank);
    const pb = Number(b.it.place_rank);
    if (isFinite(pa) && isFinite(pb) && pa !== pb) return pb - pa;
    const ia = Number(a.it.importance) || 0;
    const ib = Number(b.it.importance) || 0;
    if (ia !== ib) return ib - ia;
    return a.i - b.i;
  });
  return list.map(function (x) { return x.it; });
}

/** Nominatim 항목 → 앱이 쓰는 도시 모양 */
function nominatimPlace(it, q) {
  const addr = (it && it.address) || {};
  const cc = String(addr.country_code || '').toLowerCase();
  const name = it.name || addr.town || addr.village || addr.suburb || addr.city_district || addr.city || addr.county || q;
  const adminParts = [addr.province || addr.state || '', addr.city || addr.county || ''].map(cleanAdminName).filter(function (x, i, arr) {
    return x && x !== cleanAdminName(name) && arr.indexOf(x) === i;
  });
  return {
    name: cleanAdminName(name),
    country: addr.country || '',
    admin1: adminParts.join(' '),
    lat: Math.round(Number(it.lat) * 10000) / 10000,
    lon: Math.round(Number(it.lon) * 10000) / 10000,
    tz: cc === 'kr' ? 'Asia/Seoul' : cc === 'jp' ? 'Asia/Tokyo' : 'auto',
    tier: nominatimTier(it)   // 정렬용 — 응답 직전에 지운다
  };
}

async function nominatimSearch(q, lang, limit, featureType) {
  const acceptLang = lang === 'ko' ? 'ko,en' : lang === 'ja' ? 'ja,en' : 'en';
  const params = {
    q: q,
    format: 'jsonv2',
    addressdetails: 1,
    limit: limit,
    'accept-language': acceptLang
  };
  if (featureType) params.featureType = featureType;
  const json = await getJson(NOMINATIM_URL, params);
  return Array.isArray(json) ? json : [];
}

/** 띄어쓰기 없는 짧은 지명인지 — 시·군·구 이름일 가능성이 큰 검색어 */
function looksLikePlaceName(q) {
  const s = String(q || '').trim();
  if (!s || /\s/.test(s)) return false;
  if (/[읍면동리가구로길]$/.test(s)) return false;   // '돌산읍' 같은 소지역은 자유 검색으로 충분
  return s.length <= 12;
}

function uniqueNominatim(items) {
  const seen = Object.create(null);
  return items.filter(function (it) {
    const k = nominatimKey(it);
    if (seen[k]) return false;
    seen[k] = true;
    return true;
  });
}

/**
 * Nominatim 결과 → 도시 목록.
 * @param {{cityLookup?: boolean}} opts  cityLookup: 행정구역이 없을 때 정착지(featureType=city)로
 *   한 번 더 찾아 시·군·구를 채울지 (기본 true).
 */
async function geocodeNominatim(q, lang, count, opts) {
  const limit = count || 8;
  const cityLookup = !(opts && opts.cityLookup === false);
  // 행정구역이 limit 밖으로 밀리지 않도록 넉넉히 받아 정렬한 키로 잘라 쓴다
  const fetchLimit = Math.min(40, Math.max(20, limit * 3));
  let raw = await nominatimSearch(q, lang, fetchLimit);
  let ranked = uniqueNominatim(rankNominatim(raw));

  // '여수'·'순천'처럼 자유 검색이 역·건물만 돌려줄 때 — 정착지로 한 번 더 찾아
  // 시·군·구 경계를 채운다. (Nominatim 은 행정구역을 일치도 뒤로 밀어 limit 밖으로 내보낸다)
  const needsAdmin = !ranked.some(function (it) { return nominatimTier(it) === 0; });
  if (needsAdmin && cityLookup && /[가-힣]/.test(q) && looksLikePlaceName(q)) {
    try {
      const more = await nominatimSearch(q, lang, fetchLimit, 'city');
      if (more.length) {
        raw = raw.concat(more);
        ranked = uniqueNominatim(rankNominatim(raw));
      }
    } catch (_) {}
  }

  return ranked.map(function (it) { return nominatimPlace(it, q); })
    .filter(function (c) { return isFinite(c.lat) && isFinite(c.lon); })
    .slice(0, limit);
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

/** 결과 항목에서 내부용 필드(tier·feature_code)를 지우고 앱이 쓰는 모양만 남긴다 */
function stripPlace(c) {
  return {
    name: c.name, country: c.country, admin1: c.admin1,
    lat: c.lat, lon: c.lon, tz: c.tz
  };
}

/** Open-Meteo 항목이 행정구역인지 — 정렬에만 쓴다 */
function openMeteoTier(c) {
  const code = String((c && c.feature_code) || '');
  if (/^(PPLA|PPLC|ADM[1-4])/.test(code)) return 0;   // 시·군·구·도 소재지, 행정구역
  if (/^PPL/.test(code)) return 1;                     // 마을·동네
  return 3;
}

/** 이름이 서로 겹치는지 (시·군·구 우선 정렬에서 같은 곳을 두 번 보지 않도록) */
function placeTier(c) {
  if (!c) return 3;
  if (typeof c.tier === 'number') return c.tier;
  return openMeteoTier(c);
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
    return primary.slice(0, limit).map(stripPlace);
  }

  let secondary = [];
  try {
    // Open-Meteo 가 이미 시·군·구를 찮아 주면(예: '목포') Nominatim 을 한 번만 부른다
    const primaryHasAdmin = primary.some(function (c) { return openMeteoTier(c) === 0; });
    secondary = await geocodeNominatim(q, lang, limit, { cityLookup: !primaryHasAdmin });
  } catch (_) {}

  // 두 출처를 합친 뒤 '행정구역 → 동네 → 지형 → 시설' 순으로 다시 세운다.
  // '여수'로 찾았을 때 여수엑스포역·여수문화방송이 앞에 오던 문제를 여기서 막는다.
  // 같은 등급이면 한국어 검색은 대한민국 결과 → 원래 순서(한국어는 Nominatim, 라틴 문자는 인구순).
  const preferKR = isKorean ? '대한민국' : '';
  const merged = (isKorean ? secondary.concat(primary) : primary.concat(secondary))
    .map(function (c) { return { city: c, tier: placeTier(c) }; });
  merged.sort(function (a, b) {
    if (a.tier !== b.tier) return a.tier - b.tier;
    if (preferKR) {
      const ac = (a.city.country || '') === preferKR ? 0 : 1;
      const bc = (b.city.country || '') === preferKR ? 0 : 1;
      if (ac !== bc) return ac - bc;
    }
    return 0;
  });

  const out = [];
  for (const m of merged) {
    const item = m.city;
    if (out.some(function (x) { return samePlace(x, item); })) continue;
    out.push(item);
    if (out.length >= limit) break;
  }
  return out.map(stripPlace);
}

module.exports = {
  weatherRow, geocode, geocodeOpenMeteo, geocodeNominatim, fetchDaily, mapHourly, rankPlaces,
  rankNominatim, nominatimTier, cleanAdminName, samePlace,
  ARCHIVE_URL, FORECAST_URL, GEO_URL, NOMINATIM_URL, DAILY_VARS, HOURLY_VARS
};
