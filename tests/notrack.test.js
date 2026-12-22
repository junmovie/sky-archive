'use strict';
/* SkyArchive — 본인 테스트 트래픽 제외 (?notrack=1/0 · navigator.webdriver) 점검
 * 추적 스크립트(Clarity · Vercel Analytics)가 제외 조건에서 로드되지 않는지 static 으로 확인한다.
 */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'public', 'assets', 'app.js'), 'utf8');
const build = fs.readFileSync(path.join(ROOT, 'scripts', 'build-miniapp.py'), 'utf8');

test('?notrack=1/0 은 sa_notrack 을 저장·해제하고, navigator.webdriver 도 자동 제외한다', () => {
  // 헤드 스크립트가 추적 스크립트보다 먼저 온다
  const gate = html.indexOf('sa_notrack');
  const clarity = html.indexOf('clarity.ms/tag/');
  assert.ok(gate > 0 && clarity > gate, 'notrack 판별 스크립트가 Clarity 스크립트보다 먼저 오지 않는다');
  assert.match(html, /URLSearchParams\(location\.search\)\.get\('notrack'\)/);
  assert.match(html, /localStorage\.setItem\('sa_notrack', '1'\)/);
  assert.match(html, /localStorage\.removeItem\('sa_notrack'\)/);
  assert.match(html, /navigator\.webdriver === true/);
  assert.match(html, /window\.__saNotrack = flag \|\| wd/);
});

test('추적 제외면 Clarity·Vercel Analytics 스크립트를 아예 로드하지 않는다', () => {
  // Vercel Analytics 정적 태그 없음 — 조건부 주입만 남는다
  assert.strictEqual(/<script[^>]*src="[^"]*_vercel\/insights/.test(html), false, 'Vercel Analytics 정적 태그가 남아 있다');
  assert.match(html, /if \(!window\.__saNotrack\) \{\s*var vs = document\.createElement\('script'\);[\s\S]{0,160}vs\.src = '\/_vercel\/insights\/script\.js';/);
  // Clarity 로더 첫 줄 가드
  assert.match(html, /\(function\(c,l,a,r,i,t,y\)\{\s*try \{ if \(window\.__saNotrack\) return; \} catch \(e\) \{\}/);
  // clarity:start/end 블록은 미니앱 빌드에서 통째로 빠진다
  assert.match(html, /<!--\s*clarity:start[\s\S]*?<!--\s*clarity:end\s*-->/);
  assert.ok(build.indexOf('clarity:start') > 0 && build.indexOf('/_vercel/insights') > 0, '미니앱 빌드가 추적 스크립트를 걷어내지 않는다');
});

test('app.js: trackEvent 가 NOTRACK 이면 이벤트를 보내지 않고, 전환 시 토스트·콘솔로 한 번 알린다', () => {
  assert.match(app, /function trackEvent\(name\) \{\s*if \(NOTRACK\) return;/);
  assert.match(app, /window\.__saNotrackNotice/);
  assert.match(app, /\[sky\] notrack: analytics disabled for this browser/);
  assert.match(app, /\[sky\] notrack: analytics re-enabled for this browser/);
  assert.match(app, /if \(notice === 'on'\) toast\(t\('notrack\.on'\)\)/);
  assert.match(app, /else if \(notice === 'off'\)[\s\S]{0,160}toast\(t\('notrack\.off'\)\)/);
  assert.ok(app.indexOf('logNotrackState();') > app.indexOf('function boot()'), 'boot 에서 추적 제외 안내를 부르지 않는다');
});
