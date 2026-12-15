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

async function fetchDaily(url, lat, lon, tz, date) {
  const json = await getJson(url, {
    latitude: lat,
    longitude: lon,
    start_date: date,
    end_date: date,
    daily: DAILY_VARS,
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

async function geocode(q, lang, count) {
  const json = await getJson(GEO_URL, {
    name: q,
    count: count || 8,
    language: lang || 'en',
    format: 'json'
  });
  const list = (json && json.results) || [];
  return list.map(function (it) {
    return {
      name: it.name || q,
      country: it.country || '',
      admin1: it.admin1 || '',
      lat: Math.round(Number(it.latitude) * 10000) / 10000,
      lon: Math.round(Number(it.longitude) * 10000) / 10000,
      tz: it.timezone || 'auto'
    };
  }).filter(function (c) { return isFinite(c.lat) && isFinite(c.lon); });
}

module.exports = { weatherRow, geocode, fetchDaily, ARCHIVE_URL, FORECAST_URL, GEO_URL, DAILY_VARS };
