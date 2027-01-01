'use strict';
/**
 * GET /api/sky?date=1974-03-21&lat=37.5665&lon=126.978&tz=Asia/Seoul&time_slot=sunset
 *
 * 하늘 한 장을 만든다. 실패하면 { ok:false, error:<code> } 를 돌려주고,
 * 사람이 읽을 문구는 브라우저가 언어별로 붙인다.
 */

const engine = require('../lib/engine');
const { weatherRow } = require('../lib/openmeteo');
const { query, sendJson, methodOk, logError } = require('../lib/http');

const TZ_RE = /^[A-Za-z0-9_+\-/]{1,64}$/;
const SLOT_LABEL = { dawn: 1, day: 1, sunset: 1, night: 1 };

function cleanText(v, max) {
  if (typeof v !== 'string') return '';
  // 제어문자 제거 후 길이 제한
  return v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max || 40);
}

module.exports = async function handler(req, res) {
  if (!methodOk(req, res, ['GET', 'HEAD'])) return;

  const q = query(req);

  const date = cleanText(q.date, 10);
  if (!date) {
    return sendJson(res, 400, { ok: false, error: 'date_required', message: 'date (YYYY-MM-DD) is required' });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return sendJson(res, 400, { ok: false, error: 'bad_date', message: 'date must be YYYY-MM-DD' });
  }
  if (!engine.isRealDate(date)) {
    return sendJson(res, 400, { ok: false, error: 'bad_calendar_date', message: 'date does not exist' });
  }

  const today = engine.kstToday();
  if (date < '1940-01-01') {
    return sendJson(res, 400, { ok: false, error: 'date_too_early', message: 'record starts 1940-01-01' });
  }
  // 방문자 시간대가 KST보다 하루 앞설 수 있어 하루 여유를 둔다.
  if (date > engine.addDays(today, 1)) {
    return sendJson(res, 400, { ok: false, error: 'date_in_future', message: 'future date' });
  }

  const lat = Number(q.lat);
  const lon = Number(q.lon);
  if (q.lat === undefined || q.lon === undefined || q.lat === '' || q.lon === '' ||
      !isFinite(lat) || !isFinite(lon)) {
    return sendJson(res, 400, { ok: false, error: 'bad_coords', message: 'lat and lon are required' });
  }
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
    return sendJson(res, 400, { ok: false, error: 'coords_range', message: 'coordinates out of range' });
  }

  let slot = cleanText(q.time_slot, 8) || 'day';
  if (!SLOT_LABEL[slot]) slot = 'day';

  let tz = cleanText(q.tz, 64) || 'auto';
  if (!TZ_RE.test(tz)) tz = 'auto';

  // 그 도시에서 아직 오지 않은 날은 만들지 않는다.
  if (tz !== 'auto') {
    try {
      const cityToday = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      if (date > cityToday) {
        return sendJson(res, 400, { ok: false, error: 'date_in_future', message: 'future date' });
      }
    } catch (e) { /* 모르는 시간대는 위의 KST 기준만 적용 */ }
  }

  let hour = null;
  const rawHour = cleanText(q.hour, 8);
  if (rawHour) {
    hour = Number(rawHour);
    if (!isFinite(hour) || hour < 0 || hour > 24) {
      return sendJson(res, 400, { ok: false, error: 'bad_hour', message: 'hour must be 0-24' });
    }
  }

  const name = cleanText(q.name, 40);
  const country = cleanText(q.country, 40);

  /* 빛공해 등급 — 인구를 주면 그것으로, 등급(0/1/2)을 주면 그대로 쓴다 */
  let population = Number(cleanText(q.pop, 16));
  population = isFinite(population) && population > 0 ? population : null;
  let level = cleanText(q.level, 1);
  level = (level === '0' || level === '1' || level === '2') ? Number(level) : null;

  // 과거(7일 이전) 기록은 사실상 고정 — 오래 캐시한다.
  const isStable = date <= engine.addDays(today, -7);
  const ttl = isStable ? null : 1800;
  const cacheHeader = isStable
    ? 'public, s-maxage=86400, stale-while-revalidate=604800'
    : 'public, s-maxage=1800, stale-while-revalidate=86400';

  try {
    const payload = await engine.buildSky({
      date: date,
      lat: lat,
      lon: lon,
      tz: tz,
      slot: slot,
      hour: hour,
      name: name || null,
      country: country || null,
      population: population,
      level: level,
      ttl: ttl
    }, weatherRow);

    return sendJson(res, 200, payload, cacheHeader);
  } catch (err) {
    logError('api/sky', err);
    const detail = err && err.detail ? String(err.detail.join('; ')).slice(0, 300) : String(err && err.message || err).slice(0, 300);
    return sendJson(res, 502, {
      ok: false,
      error: 'upstream_failed',
      message: 'Could not read the weather record',
      detail: detail
    }, 'no-store');
  }
};

module.exports.config = { maxDuration: 15 };
