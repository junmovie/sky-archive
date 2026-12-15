# SkyArchive — 외부 웹 배포용

1940년부터 오늘까지, 어느 곳 어느 날의 **실제 하늘**을 꺼내는 웹사이트입니다.
미니앱 시제품(`mini-apps/sky-archive/`)을 Vercel에 바로 올릴 수 있는 형태로 다시 만든 것입니다.

- 실데이터: Open-Meteo **ERA5 재분석**(1940~) + 최근 날짜는 **ICON 예보**로 자동 대체 + **Geocoding** 검색
  - **1시간 단위(`hourly`)**: 하루 대표값만이 아니라 00:00~23:00 시각별 실제 `weather_code`·`cloud_cover`·`precipitation`·`temperature_2m`·`wind_speed_10m`을 함께 받아, 낮에 맑고 밤에 비 온 날은 시간대마다 하늘이 갈립니다.
- 그림: 서버가 만든 결정론적 4색 팔레트 + 브라우저 캔버스가 그리는 대기 산란·구름·별·강수·필름 그레인
- 언어: **영어 기본**, 브라우저 언어가 `ko`면 한국어, `ja`면 일본어. 우측 상단 `EN / KO / JA`로 즉시 전환
- 의존성 **0개** (npm install 없음). Node 20 런타임의 전역 `fetch`만 씁니다.

---

## 0. 미리보기

| 10가지 하늘 (날씨 × 시간대) | 톤 필터 4종 |
|---|---|
| ![skies](docs/preview-skies.png) | ![tones](docs/preview-tones.png) |

| 인쇄용 A4 ($7 패키지 시안) | 잠금화면 배경 |
|---|---|
| ![print](docs/preview-print.png) | ![lock](docs/preview-lockscreen.png) |

---

## 1. 폴더 구조

```
api/
  sky.js            GET /api/sky?date=1974-03-21&lat=37.5665&lon=126.978&tz=Asia/Seoul&time_slot=sunset
  cities.js         GET /api/cities?q=Paris&lang=en
lib/
  engine.js         팔레트 엔진 (결정론적). 서버는 여기서 "데이터"만 만든다
  openmeteo.js      Open-Meteo 호출 (archive → forecast → forecast(tz=auto) 순서로 재시도)
  http.js           Vercel 함수 공통 유틸
public/             ← Vercel이 그대로 서비스하는 정적 루트
  index.html
  favicon.svg
  assets/
    styles.css
    i18n.js         EN/KO/JA 모든 문구 (유일한 문구 출처)
    config.js       ★ Lemon Squeezy 체크아웃 URL 등 설정
    render.js       캔버스 렌더러 (포스터·A4·잠금화면·두 하늘)
    app.js          상태·통신·UI·환경음·저장·공유
    hero.json       첫 화면용 아카이브 플레이트 (1974-03-21 서울 노을, 미리 계산)
scripts/
  build-hero.cjs    hero.json 다시 만들기
tests/              node:test 단위 테스트 (네트워크 없이 동작)
```

> 서버는 날씨 코드·운량·기온 같은 **숫자와 인덱스**만 내려주고,
> 화면에 보이는 글자(날씨 이름·인용구·날짜 표기)는 전부 `public/assets/i18n.js`에서 붙입니다.
> 3개 언어를 한 파일에서 관리하려고 이렇게 나눴습니다.

---

## 2. Vercel 배포

### 방법 A — GitHub 연동 (권장)

1. <https://vercel.com/new> → **Import Git Repository** → `junmovie/sky-archive` 선택
2. 설정은 **아무것도 건드리지 않아도 됩니다.**
   - Framework Preset: `Other`
   - Build Command: 비움
   - Output Directory: `public` (이미 `vercel.json`에 있음)
   - Install Command: 비움 (의존성 없음)
3. **Deploy** → 30초 안에 `https://<프로젝트>.vercel.app` 이 뜹니다.

### 방법 B — CLI

```bash
npm i -g vercel
cd projects/sky-archive-web
vercel          # 미리보기 배포
vercel --prod   # 운영 배포
```

### 배포 후 확인

- `/` — 첫 화면에 1974-03-21 서울 노을 플레이트가 바로 그려지는지
- `/api/sky?date=1974-03-21&lat=37.5665&lon=126.978&tz=Asia/Seoul&time_slot=sunset` — JSON 200
- `/api/cities?q=Paris&lang=ko` — 검색 결과 JSON

---

## 3. Lemon Squeezy 연결 (딱 한 곳)

`public/assets/config.js` 만 고치면 됩니다. 빌드가 없으므로 수정 후 다시 배포하면 끝입니다.

```js
window.SkyConfig = {
  LEMON_SQUEEZY_CHECKOUT_URL: 'https://<스토어>.lemonsqueezy.com/buy/<product-uuid>',
  NOTIFY_URL: '',      // 출시 알림을 받을 주소 (mailto: 또는 폼 URL). 비우면 버튼 숨김
  SITE_URL: '',        // 공유 링크에 쓸 주소. 비우면 현재 주소 사용
  X_HANDLE: '',        // 공유 문구 끝에 붙는 @핸들
  CHROME_LEFT: 0,      // 상단 좌측에 닫기 버튼이 겹치는 앱 WebView에서 확보할 여백(px)
  VERSION: '1.0.0'
};
```

- URL이 **비어 있으면** 패키지 시트는 "곧 열립니다" 데모 상태로 동작하고, 미리보기 PNG 저장은 그대로 됩니다.
- URL을 **넣으면** 시트의 버튼이 `Get the pack — $7` 로 바뀌고, 새 탭에서 Lemon Squeezy 체크아웃이 열립니다.
  (`?embed=0` 이 자동으로 붙습니다.)
- 상품은 Lemon Squeezy에서 **디지털 다운로드**로 만들고, 파일 3개를 연결하세요:
  300dpi A4 PDF / 1179×2556 잠금화면 PNG / 3840×2160 데스크톱 PNG.

---

## 4. 개발 · 검증

```bash
npm run check    # 모든 JS 문법 검사 (node --check)
npm test         # 단위 테스트 51개 (엔진·1시간 데이터·API·번역·정적 파일)
npm run verify   # 위 둘을 한 번에
npm run hero     # public/assets/hero.json 다시 계산 (실제 ERA5 조회)
```

테스트는 네트워크 없이 돌도록 Open-Meteo 응답을 갈아끼웁니다.
마지막 `실제 Open-Meteo 연결 (선택)` 테스트만 진짜로 호출하고, 오프라인이면 skip 합니다.

로컬에서 화면을 보려면:

```bash
npx serve public -l 3000     # 정적 파일만 (API는 404)
vercel dev                   # API까지 함께 (권장)
```

---

## 5. 동작 메모

- **1시간 단위가 기준**: `lib/openmeteo.js`가 `daily`와 함께 `hourly`(24칸)를 받고, `lib/engine.js`가 그 시각의 실제 구름·강수·기온으로 팔레트를 만듭니다. 응답에는 현재 시각 스냅샷(`hour_weather_code`·`hour_family`·`hour_temp`·`hour_cloud`·`hour_precip`·`hour_wind`)과 `hourly` 24개(`{h, code, family, cloud, precip, temp, wind, pal}`)가 들어 있어, 슬라이더를 움직여도 서버를 다시 부르지 않고 그림이 바뀝니다.
- **출처 메타**: `source`(`archive`/`forecast`)와 별도로 `data_source`(`ECMWF ERA5` / `ECMWF / ICON`), `data_source_id`(`era5`/`icon`), `hourly_source`(`era5`/`icon`/`derived`), `hourly_complete`(채워진 시각 수)를 내려줍니다. 포스터 하단에는 `ECMWF ERA5 · 15:00 관측 · 운량 12% · 강수 0mm` 형태의 근거 표기가 찍힙니다.
- 시간별 값이 비어 오면(아주 최근 날짜 등) 하루 대표값으로 메우고 `hourly_source: 'derived'`로 표시해, 포스터 문구도 `하루 기록`으로 바뀝니다. 일부 시각만 온 날은 그 시각만 `hour_derived: true`로 표시해 "관측"이라고 쓰지 않습니다.
- **추천 도시**: 앱 칩(`public/assets/app.js` `CHIPS`)과 `/api/cities` 기본 목록(`api/cities.js` `FALLBACK`)은 **전 세계 대표 도시 8곳**(서울·도쿄·뉴욕·파리·런던·로마·시드니·레이캬비크)으로 같게 유지합니다. 두 목록이 어긋나면 테스트가 잡습니다.
- **캐시**: 서버는 인메모리 캐시(인스턴스 단위) + `Cache-Control`(과거 기록 24h, 최근 30분)로 두 번 일하지 않습니다.
- **날짜 범위**: 1940-01-01 ~ 오늘(KST). 방문자 시간대가 하루 앞설 수 있어 `+1일`까지 허용합니다.
- **결정론**: (날짜, 좌표, 기온, 운량, 강수)가 같으면 팔레트·구름·별 배치가 항상 같습니다. 새로고침해도 그림이 바뀌지 않습니다.
- **공유 링크**: `?d=<날짜>&m=2&t=warm&ala=..&alo=..&anm=..` 형태로 상태가 URL에 남아, 링크를 받은 사람도 같은 하늘을 봅니다.
- **이미지 저장**: 1080×1920 PNG. 톤 필터·문구·워터마크가 모두 포함됩니다.
- **환경음**: Web Audio로 합성(비/바람/파도/밤). 오디오 파일을 받아오지 않습니다.
- **접근성/레이아웃**: 모바일 360px부터 데스크톱 2단(스티키 프리뷰)까지. 상단 좌측 여백은 `CHROME_LEFT`로 조절.

---

## 6. 데이터 출처

기상 데이터: [Open-Meteo](https://open-meteo.com/) — ERA5(ECMWF/Copernicus) 및 ICON.
라이선스 **CC BY 4.0**. 사이트 하단에 출처 표기를 유지해 주세요.
