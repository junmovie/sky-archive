#!/usr/bin/env node
/**
 * hero.json 미리 만들기
 *
 * 첫 화면에 바로 뜨는 "아카이브 플레이트"(1974-03-21 서울 노을)를
 * 미리 계산해 public/assets/hero.json 에 저장한다. API가 느리거나 잠깐
 * 죽어 있어도 첫 화면이 비지 않는다.
 *
 *   node scripts/build-hero.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const engine = require(path.join(root, 'lib/engine.js'));
const { weatherRow } = require(path.join(root, 'lib/openmeteo.js'));

const TARGET = {
  date: '1974-03-21',
  lat: 37.5665,
  lon: 126.978,
  tz: 'Asia/Seoul',
  slot: 'sunset',
  name: 'Seoul',
  country: 'South Korea'
};

(async function main() {
  const sky = await engine.buildSky(TARGET, weatherRow);
  sky.city = TARGET.name;
  sky.country = TARGET.country;
  sky.hero = true;
  sky.cached = false;

  const out = path.join(root, 'public/assets/hero.json');
  fs.writeFileSync(out, JSON.stringify(sky), 'utf8');
  const kb = (fs.statSync(out).size / 1024).toFixed(1);
  console.log('wrote', out, kb + 'KB', sky.date, sky.source, sky.palette.join(' '));
})().catch(function (err) {
  console.error('hero build failed:', err && err.message ? err.message : err);
  process.exit(1);
});
