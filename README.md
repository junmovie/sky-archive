# SkyArchive — 외부 웹 배포용

1940년부터 오늘까지, 어느 곳 어느 날의 **실제 하늘**을 꺼내는 웹사이트입니다.
미니앱 시제품(`mini-apps/sky-archive/`)을 Vercel에 바로 올릴 수 있는 형태로 다시 만든 것입니다.

- 실데이터: Open-Meteo **ERA5 재분석**(1940~) + 최근 날짜는 **ICON 예보**로 자동 대체 + **Geocoding** 검색
  - **1시간 단위(`hourly`)**: 하루 대표값만이 아니라 00:00~23:00 시각별 실제 `weather_code`·`cloud_cover`·`precipitation`·`temperature_2m`·`wind_speed_10m`을 함께 받아, 낮에 맑고 밤에 비 온 날은 시간대마다 하늘이 갈립니다.
- 그림: 서버가 만든 결정론적 4색 팔레트 + 브라우저 캔버스가 그리는 **2층 하늘**
  - **1층 — 순수 바탕**: 구름 한 점 없는 35mm 필름 하늘 4장(`public/assets/skies/{dawn,day,sunset,night}-base.jpg`) 위에 그날의 기상 팔레트와 **계절·기온 색온도**(`seasonTone`)를 입힙니다. 3월 낮은 포근한 세룰리안, 10월 낮은 높고 선명한 코발트, 겨울(7°C 미만)은 페일 아이스, 여름(25°C 이상)은 짙은 코발트로 갈립니다. 새벽·노을은 월·기온·시드로 산호·복숭아·보라·황금이 날마다 조금씩 달라지고, 밤은 운량·달 밝기·계절에 따라 감색·은빛으로 바뀝니다.
  - **2층 — 실사 구름 텍스처**: 순수 검정 배경 위에 찍은 흰 구름 사진 8장(`public/assets/clouds/`)을 운량 4단계(0~15 쾌청 / 15~45 조금 / 45~75 많음 / 75~100 흐림)에 따라 0~3겹 고르고, 시드로 위치·확대(1.0~1.45)·좌우반전·불투명도를 달리해 **`screen`** 으로 겹칩니다. 검정 배경은 screen 에서 저절로 사라지고 구름만 시간대 빛깔(낮 흰색, 노을 산호·금빛, 밤 은빛)로 물들어 얹힙니다. 비·눈·폭풍은 `*-rain.jpg` 바탕 위에 흐린 구름층을 더합니다.
  - 도형(타원) 구름은 그리지 않습니다. 구름 텍스처도 바탕도 아직 없을 때만 예전 띠가 대신합니다.
  - **실제 달 위상**: 포스터 날짜의 삭망월(29.53058867일, 기준 신월 2000-01-06)로 위상을 계산해 초승·상현·보름·하현·그믐을 그리고, 신월에는 달을 그리지 않습니다. 달무리는 보름에 가까울수록 강해집니다.
  - **달빛·운량 연동 별하늘**: `(1 - 운량) × (1 - 달 밝기 × 0.55)` 로 별·은하수 밀도가 바뀝니다. 그믐·초승의 맑은 밤에는 은하수 띠와 잔별이, 보름밤에는 밝은 별 몇 개만 남습니다.
  - **빛공해 등급(metro / town / rural)**: 같은 날 같은 밤이라도 도시와 시골의 하늘이 다릅니다. 대도시 중심 25km 안(구·동 포함)이거나 인구 80만 이상이면 **metro** — 잔별이 죽고 밝은 별 15~25개만 남으며 지평선에 따뜻한 도시 스카이글로우가 번집니다. 인구 5만~79만이나 일반 시(여수 등)는 **town** — 별 60~90개, 조건이 좋으면 은하수가 30~40%로 엷게 깔립니다. 읍·면·리·섬·고원·자연 명소(우유니·트롬쇠·레이캬비크·산토리니)는 **rural** — 빛번짐 없이 칠흑 같은 밤에 잔별 180~280개와 은하수가 가장 선명합니다. 낮·노을도 도시는 지평선 연무가 조금 더 짙고 따뜻하며, 시골은 가장 맑고 깊습니다. 판별 표는 `lib/pollution.js`(서버)와 미니앱 `app.py`(백엔드)에 같은 내용으로 있고, `scripts/check-render.py` 가 두 표를 맞춰 봅니다.
  - **등급의 URL 보존**: 공유 링크에 `au=`/`bu=`(0 시골 / 1 중소도시 / 2 대도시)가 실려, 링크를 받은 사람도 같은 밤하늘을 봅니다. `bu` 는 2분할일 때만 기록합니다.
- 언어·도시: 저장값(`sa.lang2`) → 브라우저 언어(`ko*`/`ja*`/그 외) 순으로 정하고, 언어를 바꾸면 기억합니다. 첫 도시는 **ko 서울 · ja 도쿄 · 그 외 New York**, 첫 날짜는 **오늘**(당일 ERA5가 없으면 Open-Meteo 당일 예보로 자동 대체). 주소에 `d=`(날짜)·`ala=`(좌표)·`l=`(언어)가 있으면 주소가 우선입니다.
- 화면은 **3초에 이해되는 미니멀**: 첫 화면에는 **날짜 · 도시 · 시간대(새벽·낮·노을·밤) 4버튼 + 그 아래 24시간 미세 슬라이더**가 바로 보입니다. 톤 4종·사진 색 추출·포스터 문구(A/B)는 **`＋ 더 꾸미기 (선택)`** 서랍 하나에 모여 있고, 값이 바뀌면 그 자리에서 하늘이 다시 그려집니다(별도 '열기' 버튼 없음). 날짜칸 옆 **`오늘` 버튼 하나**만 남기고 빠른 칩은 `어제 · 1년 전 · 10년 전`입니다.
- 포스터 아래 액션 줄은 **이미지 저장(강조) · 공유 · 하늘 소리** 세 개이고, **저장 비율 `9:16 스토리` / `4:5 인스타 피드`(1080×1350)** 를 고를 수 있습니다. 포스터를 탭하면 **전체화면 확대(Lightbox)** 로 크게 볼 수 있고, 포스터 밑 한 줄로 *기상 기록으로 재구성한 이미지*임을 밝힙니다. 결제·패키지 UI 는 없습니다.
- **우리의 하늘(2분할)**: 두 하늘 모두 **시간대 영역 안에** 슬라이더가 있고, 비교 칩은 `서울 운량 100% · 파리 운량 19%`처럼 도시 이름을 붙입니다. 모바일에서는 시트 위 `[하늘 1 · 서울 | 하늘 2 · 파리]` 전환으로 한 화면에서 편집합니다.
- 저장 이미지 하단 워터마크는 `SkyArchive · <사이트 주소>`, 오른쪽에 `기상 관측 기록 기반 재구성 · ERA5 · OPEN-METEO` — 공유하면 사이트로 돌아옵니다.
- 의존성 **0개** (npm install 없음). Node 20 런타임의 전역 `fetch`만 씁니다.

---

## 0. 미리보기

| 10가지 하늘 (날씨 × 시간대) | 톤 필터 4종 |
|---|---|
| ![skies](docs/preview-skies.png) | ![tones](docs/preview-tones.png) |

공유 썸네일은 `public/assets/og.png` (1200×630) — `og:image` / `twitter:image` 에 연결되어 있습니다.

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
    urlstate.js     공유 링크(?d=&m=2&a*/b*) 읽기·쓰기 — 2분할 링크 복원
    config.js       ★ 사이트 주소·X 핸들 등 설정
    render.js       캔버스 렌더러 (포스터·두 하늘·근거 표기·워터마크)
    app.js          상태·통신·UI·환경음·저장·공유
    hero.json       아카이브 플레이트 (1974-03-21 서울 노을, 미리 계산 — 그 날짜를 열 때만 먼저 칠함)
    og.png          공유 썸네일 (1200×630)
scripts/
  build-hero.cjs    hero.json 다시 만들기
  build-miniapp.py  이 웹 버전을 미니앱(mini-apps/sky-archive/index.html) 한 파일로 묶기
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

## 3. 설정 (딱 한 곳)

`public/assets/config.js` 만 고치면 됩니다. 빌드가 없으므로 수정 후 다시 배포하면 끝입니다.

```js
window.SkyConfig = {
  SITE_URL: 'https://theskyarchive.vercel.app', // 공유 링크·워터마크에 쓸 주소. 비우면 지금 접속한 주소
  X_HANDLE: '',   // 공유 문구 끝에 붙는 X @핸들 (앞의 @는 코드가 붙인다)
  IG_HANDLE: '',  // 인스타그램·스레드 @핸들 (두 곳 같은 아이디)
  CHROME_LEFT: 0, // 상단 좌측에 닫기 버튼이 겹치는 앱 WebView에서 확보할 여백(px)
  VERSION: '1.1.0'
};
```

공유 문구는 `본문 / 링크 / #SkyArchive @X핸들 · IG/Threads @인스타핸들` 세 줄로 나갑니다.
핸들을 비우면 그 자리만 빠집니다.

- 지금 값은 `SITE_URL: 'https://theskyarchive.vercel.app'` — 예전 주소(`sky-archive-virid.vercel.app`)로 들어온 사람이 포스터를 저장해도 워터마크·공유 링크는 새 주소로 찍힙니다.
- 도메인을 바꾸면 `index.html` 의 `og:image`·`og:url`·`twitter:image`·`canonical` 주소도 함께 바꿔 주세요.
- 공유 썸네일을 새로 그리고 싶으면 `public/assets/og.png` 만 교체하면 됩니다.

## 4. 개발 · 검증

```bash
npm run check    # 모든 JS 문법 검사 (node --check)
npm test         # 단위 테스트 64개 (엔진·1시간 데이터·지명 검색·주소 상태·API·번역·정적 파일)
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
- **추천 도시**: 앱 칩(`public/assets/app.js` `CHIPS`)과 `/api/cities` 기본 목록(`api/cities.js` `FALLBACK`)은 **대도시 10 + 하늘 명소 5 = 15곳**(뉴욕·파리·도쿄·런던·서울·홍콩·로스앤젤레스·시드니·로마·싱가포르 + 레이캬비크·트롬쇠·산토리니·마라케시·우유니)으로 같게 유지합니다. 칩은 좁은 화면에서 줄바꿈되고, 두 목록이 어긋나면 테스트가 잡습니다.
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
