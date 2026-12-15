'use strict';
/**
 * Vercel Node 함수 공통 유틸.
 * Vercel은 req.query를 채워 주지만, 로컬 테스트/기타 런타임에서도 동작하도록
 * URL에서 직접 파싱한 값을 우선 사용한다.
 */

function query(req) {
  let raw = '';
  if (req && typeof req.url === 'string') raw = req.url;
  const qIdx = raw.indexOf('?');
  const out = {};
  if (qIdx >= 0) {
    const sp = new URLSearchParams(raw.slice(qIdx + 1));
    sp.forEach(function (v, k) { out[k] = v; });
  }
  if (req && req.query && typeof req.query === 'object') {
    Object.keys(req.query).forEach(function (k) {
      if (out[k] === undefined) {
        const v = req.query[k];
        out[k] = Array.isArray(v) ? v[0] : v;
      }
    });
  }
  return out;
}

function sendJson(res, status, body, cacheControl, extraHeaders) {
  const payload = JSON.stringify(body);
  const headers = Object.assign({
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': cacheControl || 'no-store',
    'x-content-type-options': 'nosniff'
  }, extraHeaders || {});
  res.statusCode = status;
  Object.keys(headers).forEach(function (k) { res.setHeader(k, headers[k]); });
  res.end(payload);
}

function methodOk(req, res, allowed) {
  const m = (req && req.method) || 'GET';
  if (allowed.indexOf(m) >= 0) return true;
  res.setHeader('allow', allowed.join(', '));
  sendJson(res, 405, { ok: false, error: 'method_not_allowed', message: 'Method not allowed' });
  return false;
}

function logError(tag, err) {
  if (typeof console !== 'undefined' && console.error) {
    console.error('[' + tag + ']', err && err.stack ? err.stack : err);
  }
}

module.exports = { query, sendJson, methodOk, logError };
