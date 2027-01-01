/*!
 * SkyArchive — 3개 언어 문구 (EN / KO / JA)
 * 화면에 보이는 모든 글자는 여기 한 곳에서 나온다.
 * 서버는 데이터만 주고, 이름표는 브라우저가 붙인다.
 */
(function (global) {
  'use strict';

  var DICT = {
    en: {
      meta: {
        title: 'SkyArchive — Atmospheric Sky Reconstruction',
        desc: 'Pick a date and place — a sky matched to that day’s weather records.',
        lang: 'English'
      },
      brand: { tagline: 'Pick a date and place — a sky matched to that day’s weather records.' },
      mode: { one: 'My sky', two: 'Compare cities', label: 'View mode' },
      tool: {
        sound: 'Sky sound', soundOff: 'Off', save: 'Save image', share: 'Share'
      },
      ratio: { label: 'Save ratio', story: '9:16 Story', feed: '4:5 Feed' },
      panel: { head: 'Draw a sky', range: '1940 — today' },
      mtab: { label: 'Controls', place: 'Date & place', time: 'Time of day', style: 'Tone & text' },
      more: { label: '+ More finishing touches (optional)' },
      field: {
        date: 'Date', city: 'Place', slot: 'Time of day', tone: 'Tone', fine: 'Fine-tune the hour',
        photo: 'Have a photo from that day?', note: 'Title on Poster'
      },
      notechip: {
        born: 'Born', met: 'First met', wed: 'Anniversary', trip: 'A trip',
        bornText: 'The Sky You Arrived', metText: 'The Day We First Met',
        wedText: 'The Day We Said Yes', tripText: 'A Sky I Never Forgot'
      },
      opt: 'optional',
      btn: { today: 'Today', open: 'Open this sky', close: 'Close' },
      quick: { today: 'Today', yday: 'Yesterday', year: 'A year ago', decade: '10 years ago' },
      placeholder: {
        city: 'Search any city or small town worldwide (e.g. Yeosu, Santorini)',
        note: 'e.g. The day you were born',
        noteB: 'e.g. Same date, two skies'
      },
      city: { empty: 'No match. Try another spelling.', search: 'Searching…' },
      slot: { dawn: 'Dawn', day: 'Day', sunset: 'Sunset', night: 'Night' },
      tone: { natural: 'Natural', warm: 'Warm', cool: 'Cool', film: 'Film' },
      photo: { pick: 'Pull the sky colour from a photo', inUse: 'Using the photo’s sky colour', clear: 'Clear', note: 'While a photo colour is on, the hourly colour shift is paused.' },
      split: { label: 'Second sky', hint: 'Same day · somewhere else', sky1: 'Sky 1', sky2: 'Sky 2' },
      stage: {
        loading: 'Opening the sky…',
        archive: 'Archive plate · 21 Mar 1974, Seoul',
        two: 'One day, two skies',
        fromPhoto: 'FROM PHOTO · pulled from your image',
        dataNote: 'Sky photo matched to historical weather records (ERA5 · Open-Meteo)',
        dataNoteDrawn: 'A sky reconstructed from weather records (ERA5 · Open-Meteo)'
      },
      sound: {
        on: 'On', unsupported: 'No sound here', sea: 'Sea', rain: 'Rain', wind: 'Wind', night: 'Night',
        onToast: 'That day’s sky ambience — on', offToast: 'That day’s sky ambience — off'
      },
      save: { sub: '9:16 · 1080px', subDuo: 'Two skies · 1080px', subFeed: '4:5 · 1080px', subFeedDuo: 'Two skies · 4:5 1080px', saving: 'Saving…', done: 'Saved. Check your downloads.', fail: 'Could not build the image. Try again in a moment.', hold: 'Long-press the image to Save to Photos' },
      notrack: { on: 'Analytics off for this browser', off: 'Analytics back on for this browser' },
      share: {
        title: 'Share this sky', kicker: 'For X / Instagram',
        tpl: 'The sky over {city} on {date}, {hour} — {weather}. {high} / {low}.',
        copy: 'Copy caption', copied: 'Select the text and press and hold to copy it.',
        open: 'Post on X', download: 'Download image', image: 'Share image',
        hint: 'The link opens the exact same sky for anyone.'
      },
      footer: { data: 'Weather data by Open-Meteo (ERA5 · CC BY 4.0)', era: 'ERA5 1940 — today' },
      diff: { cloud: 'Cloud', precip: 'Rain' },
      spec: {
        high: 'HIGH', low: 'LOW', cloud: 'CLOUD', precip: 'PRECIP', wind: 'WIND',
        sun: 'SUNRISE / SUNSET', coord: 'COORD', source: 'SOURCE', temp: 'THIS HOUR',
        highlow: 'HIGH / LOW', cloudprecip: 'CLOUD / RAIN'
      },
      source: { archive: 'ERA5 archive', forecast: 'ICON forecast' },
      src: { era5: 'ECMWF ERA5', icon: 'ECMWF / ICON' },
      prov: {
        tpl: '{src} · {hour} data · cloud {cloud}% · rain {precip}mm',
        fcst: '{src} · {hour} model data · cloud {cloud}% · rain {precip}mm',
        daily: '{src} · {hour} · daily record · cloud {cloud}% · rain {precip}mm',
        credit: 'Reconstructed from ERA5 Weather Archive · OPEN-METEO',
        photo: 'A sky photo matched to the weather, not taken there',
        photoReal: 'Photographed in Seoul that morning'
      },
      sun: { rise: 'Sunrise', set: 'Sunset', day: 'Daylight', h: 'h', m: 'm' },
      err: {
        date_required: 'Pick a date first.',
        bad_date: 'That date does not look right.',
        bad_calendar_date: 'That date does not exist.',
        date_too_early: 'The record starts on 1 January 1940.',
        date_in_future: 'Tomorrow’s sky has not been written yet.',
        bad_coords: 'Pick a place first.',
        coords_range: 'Those coordinates are out of range.',
        bad_hour: 'That hour is out of range.',
        upstream_failed: 'Could not reach the weather archive. Try again in a moment.',
        network: 'You seem to be offline.',
        generic: 'Something went wrong. Try again.'
      },
      wmo: {
        0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
        45: 'Fog', 48: 'Rime fog', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Dense drizzle',
        56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain',
        65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow',
        73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains', 80: 'Light showers', 81: 'Showers',
        82: 'Violent showers', 85: 'Snow showers', 86: 'Heavy snow showers',
        95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail'
      },
      family: { clear: 'Clear', partly: 'Partly cloudy', cloud: 'Cloud', fog: 'Fog', rain: 'Rain', snow: 'Snow', storm: 'Storm' },
      quotes: {
        night: [
          'The night kept its own quiet.',
          'Somewhere, someone was still awake.',
          'The day is over. The sky stays.',
          'Dark enough to hear yourself think.',
          'Goodnight came slowly here.'
        ],
        clear: [
          'No cloud, no noise. Just the sky, doing what it has always done.',
          'Blue enough to forget the hour.',
          'Some skies are remembered for no reason at all.',
          'Under a sky like this, small things get smaller.',
          'The light arrives slowly here, and then all at once.',
          'Nothing up there to hide behind.',
          'The whole day had room to breathe.',
          'A plain blue page, waiting for your day.',
          'No shadows on the sky, only on the ground.',
          'The kind of blue you only notice later.'
        ],
        partly: [
          'Light stayed where the clouds had passed.',
          'Half smiling, half thinking.',
          'Sunlight between the clouds, exactly where you needed it.',
          'Not perfect, and better for it.',
          'A sky that keeps a little of itself hidden.'
        ],
        cloud: [
          'A grey sky is a good day to think.',
          'The light is gone; the warmth is not.',
          'Clouds make the world a little lower.',
          'Nothing to look at, and still you look.',
          'The sun is up there. That is enough for today.'
        ],
        fog: [
          'In fog you only see what is near. That is enough.',
          'The world, half transparent.',
          'Everything far away can wait.',
          'Fog lifts on its own schedule.',
          'The edges of things went soft.'
        ],
        rain: [
          'Rain is the oldest story the sky tells.',
          'The sound outside got a little louder.',
          'Wet ground, and that smell that never leaves.',
          'A day that makes indoors feel like indoors.',
          'The sky is pouring, quietly.'
        ],
        snow: [
          'Snow makes no sound, so it stays longer.',
          'The world went quiet for a moment.',
          'Spring was standing at the far end of the cold.',
          'The sky came down and sat with us.',
          'Footprints disappear. That is why they stay.'
        ],
        storm: [
          'Thunder is the lowest sound the sky can make.',
          'The world takes one deep breath.',
          'Nobody remembers where the lightning went.',
          'The storm passes; only the wet air stays.',
          'Even a frightening sky ends.'
        ]
      }
    },

    ko: {
      meta: {
        title: 'SkyArchive — 그날 그곳의 하늘을 다시 꺼내다',
        desc: '그날의 기상 기록에 맞는 하늘을 찾아드려요',
        lang: '한국어'
      },
      brand: { tagline: '그날의 기상 기록에 맞는 하늘을 찾아드려요' },
      mode: { one: '내 하늘', two: '두 도시 비교', label: '보기 방식' },
      tool: {
        sound: '하늘 소리', soundOff: '꺼짐', save: '이미지 저장', share: '공유'
      },
      ratio: { label: '저장 비율', story: '9:16 스토리', feed: '4:5 피드' },
      panel: { head: '새 하늘 꺼내기', range: '1940 — 오늘' },
      mtab: { label: '하늘 설정', place: '날짜·도시', time: '시간대', style: '톤·문구' },
      more: { label: '+ 더 꾸미기 (선택)' },
      field: { date: '날짜', city: '도시', slot: '시간대', tone: '톤', fine: '시간 미세 조절', photo: '그날 찍은 사진이 있다면', note: '포스터에 새길 한 줄' },
      notechip: {
        born: '태어난 날', met: '처음 만난 날', wed: '결혼·기념일', trip: '잊지 못할 여행',
        bornText: '세상에 처음 도착한 날', metText: '우리가 처음 마주친 날',
        wedText: '함께하기로 약속한 날', tripText: '그날의 바람과 하늘을 기억하며'
      },
      opt: '선택',
      btn: { today: '오늘', open: '이 하늘 열기', close: '닫기' },
      quick: { today: '오늘', yday: '어제', year: '1년 전', decade: '10년 전' },
      placeholder: { city: '전 세계 모든 도시·작은 동네 검색 (예: 여수, 산토리니)', note: '예: 지우가 태어난 날', noteB: '예: 같은 날, 다른 하늘 아래 우리' },
      city: { empty: '검색 결과가 없습니다. 다른 이름으로 시도해 보세요.', search: '찾는 중…' },
      slot: { dawn: '새벽', day: '낮', sunset: '노을', night: '밤' },
      tone: { natural: '원본', warm: '따뜻하게', cool: '서늘하게', film: '필름' },
      photo: { pick: '사진에서 하늘 색 추출', inUse: '사진 속 하늘 색 사용 중', clear: '해제', note: '사진 색을 쓰는 동안에는 시간대 색 변화가 적용되지 않습니다.' },
      split: { label: '두 번째 하늘', hint: '같은 날 · 다른 곳', sky1: '하늘 1', sky2: '하늘 2' },
      stage: {
        loading: '하늘을 꺼내는 중…',
        archive: '아카이브 플레이트 · 1974. 03. 21 서울',
        two: '같은 날, 두 곳의 하늘',
        fromPhoto: 'FROM PHOTO · 사진에서 추출',
        dataNote: '그날의 기상 기록(ERA5 · Open-Meteo)에 맞춰 고른 하늘 사진',
        dataNoteDrawn: '기상 기록(ERA5 · Open-Meteo)으로 재구성한 하늘 이미지'
      },
      sound: {
        on: '켜짐', unsupported: '소리 없음', sea: '파도', rain: '빗소리', wind: '바람', night: '밤',
        onToast: '그날 날씨 분위기 사운드 켜짐', offToast: '그날 날씨 분위기 사운드 꺼짐'
      },
      save: { sub: '9:16 · 1080', subDuo: '두 하늘 · 1080', subFeed: '4:5 · 1080', subFeedDuo: '두 하늘 · 4:5 1080', saving: '저장 중…', done: '이미지를 저장했어요.', fail: '이미지를 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.', hold: '📱 이미지를 1초간 길게 눌러 \'사진 앱에 저장\'을 눌러주세요' },
      notrack: { on: '이 브라우저는 방문 통계에서 제외됩니다', off: '이 브라우저가 다시 통계에 포함됩니다' },
      share: {
        title: '이 하늘 공유하기', kicker: 'X / 인스타그램용',
        tpl: '{date} {hour}, {city}의 하늘 — {weather}. {high} / {low}.',
        copy: '문구 복사', copied: '문구를 길게 눌러 복사한 뒤 붙여넣으세요.',
        open: 'X에 올리기', download: '이미지 내려받기', image: '이미지 공유',
        hint: '링크를 누르면 누구에게나 똑같은 하늘이 열립니다.'
      },
      footer: { data: '기상 기록 Open-Meteo (ERA5 · CC BY 4.0)', era: 'ERA5 1940 — 오늘' },
      diff: { cloud: '운량', precip: '강수' },
      spec: {
        high: '최고기온', low: '최저기온', cloud: '운량', precip: '강수량', wind: '최대풍속',
        sun: '일출 / 일몰', coord: '좌표', source: '기록 출처', temp: '시각 기온',
        highlow: '최고 / 최저', cloudprecip: '구름 · 강수'
      },
      source: { archive: 'ERA5 아카이브', forecast: 'ICON 예보' },
      src: { era5: 'ECMWF ERA5', icon: 'ECMWF / ICON' },
      prov: {
        tpl: '{src} · {hour} 자료 · 운량 {cloud}% · 강수 {precip}mm',
        fcst: '{src} · {hour} 모델 데이터 · 운량 {cloud}% · 강수 {precip}mm',
        daily: '{src} · {hour} · 하루 기록 · 운량 {cloud}% · 강수 {precip}mm',
        credit: '기상 관측 기록 기반 재구성 · ERA5 · OPEN-METEO',
        photo: '날씨에 맞춰 고른 하늘 사진 · 그곳에서 찍은 것은 아니에요',
        photoReal: '그날 아침 서울에서 직접 찍은 하늘'
      },
      sun: { rise: '일출', set: '일몰', day: '낮 길이', h: '시간', m: '분' },
      err: {
        date_required: '날짜를 먼저 골라 주세요.',
        bad_date: '날짜 형식이 맞지 않습니다.',
        bad_calendar_date: '존재하지 않는 날짜입니다.',
        date_too_early: '1940년 1월 1일 이후 날짜만 열 수 있습니다.',
        date_in_future: '아직 오지 않은 날의 하늘은 기록에 없습니다.',
        bad_coords: '도시를 먼저 골라 주세요.',
        coords_range: '좌표 범위를 벗어났습니다.',
        bad_hour: '시각 범위를 벗어났습니다.',
        upstream_failed: '기상 기록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.',
        network: '연결이 끊긴 것 같아요.',
        generic: '문제가 생겼어요. 다시 시도해 주세요.'
      },
      wmo: {
        0: '맑음', 1: '대체로 맑음', 2: '구름 조금', 3: '흐림', 45: '안개', 48: '서리 안개',
        51: '약한 이슬비', 53: '이슬비', 55: '진한 이슬비', 56: '어는 이슬비', 57: '어는 이슬비',
        61: '약한 비', 63: '비', 65: '강한 비', 66: '어는 비', 67: '어는 비',
        71: '약한 눈', 73: '눈', 75: '강한 눈', 77: '싸락눈',
        80: '약한 소나기', 81: '소나기', 82: '강한 소나기', 85: '눈 소나기', 86: '강한 눈 소나기',
        95: '천둥번개', 96: '우박 동반 천둥번개', 99: '우박 동반 천둥번개'
      },
      family: { clear: '맑음', partly: '구름 조금', cloud: '흐림', fog: '안개', rain: '비', snow: '눈', storm: '폭풍' },
      quotes: {
        night: [
          '밤은 제 몫의 고요를 지켰다.',
          '어딘가에선 누군가 아직 깨어 있었다.',
          '하루는 끝나고, 하늘은 남았다.',
          '마음의 소리가 들릴 만큼 어두운 밤.',
          '이곳의 밤 인사는 천천히 왔다.'
        ],
        clear: [
          '{t}의 하늘은 아무 말도 하지 않는다. 그래서 더 많은 말을 한다.',
          '구름 한 점 없는 {t}, 마음까지 환해진다.',
          '이런 날의 하늘은 오래 기억된다. 이유는 없어도.',
          '파란 하늘 아래 서면 작은 일들이 작아진다.',
          '{t}의 빛은 천천히, 그러나 확실하게 온다.',
          '숨을 곳 하나 없이 환한 하늘.',
          '하루가 크게 숨 쉴 수 있던 날.',
          '당신의 하루를 기다리던 파란 여백.',
          '그림자는 땅에만 있고, 하늘에는 없었다.',
          '지나고 나서야 알아보는 파랑.'
        ],
        partly: [
          '구름이 지나간 자리에 빛이 남았다.',
          '{t}의 하늘은 반쯤 웃고 있다.',
          '흐린 듯 맑은 하늘. 오늘의 기분과 닮았다.',
          '구름 사이로 새어 든 햇살 한 줌.',
          '완벽하지 않아서 더 좋은 {t}.'
        ],
        cloud: [
          '회색 하늘은 생각하기 좋은 날이다.',
          '{t}, 구름이 세상을 조금 낮게 덮었다.',
          '빛은 없어도 온도는 남아 있다.',
          '흐린 날의 하늘은 천천히 흐른다.',
          '구름 뒤에도 해는 있다. 오늘은 그걸로 충분하다.'
        ],
        fog: [
          '안개 속에서는 가까운 것만 보인다. 그것도 괜찮다.',
          '{t}, 세상이 반투명해졌다.',
          '멀리 있는 건 잠시 잊어도 되는 날.',
          '안개는 천천히 걷힌다. 서두르지 않아도.',
          '경계가 흐려진 {t}의 공기.'
        ],
        rain: [
          '비는 하늘의 가장 오래된 이야기다.',
          '{t}, 창밖의 소리가 조금 커졌다.',
          '젖은 땅에서 올라오는 냄새는 늘 그 자리에 있다.',
          '비 오는 날은 집이 더 집처럼 느껴진다.',
          '하늘은 지금, 조용히 쏟아내는 중이다.'
        ],
        snow: [
          '{t}의 눈은 소리가 없다. 그래서 더 오래 남는다.',
          '눈발이 흩날린 {t}, 세상이 잠깐 조용해졌다.',
          '차가운 공기 끝에서 봄이 서 있었다.',
          '하늘이 내려와 앉은 듯한 {t}.',
          '발자국이 곧 지워진다. 그래서 더 오래 남는다.'
        ],
        storm: [
          '천둥은 하늘이 내는 가장 낮은 소리다.',
          '{t}, 세상이 한 번 크게 숨을 들이쉰다.',
          '번개가 지나간 자리를 기억하는 사람은 없다.',
          '폭풍은 지나가고 습도만 남는다.',
          '무서운 하늘도 결국은 지나간다.'
        ]
      }
    },

    ja: {
      meta: {
        title: 'SkyArchive — あの日の空を、もう一度。',
        desc: 'その日の気象記録に合う空をお届けします',
        lang: '日本語'
      },
      brand: { tagline: 'その日の気象記録に合う空をお届けします' },
      mode: { one: 'わたしの空', two: '2都市を比べる', label: '表示モード' },
      tool: { sound: '空の音', soundOff: 'オフ', save: '画像を保存', share: '共有' },
      ratio: { label: '保存比率', story: '9:16 ストーリー', feed: '4:5 フィード' },
      panel: { head: '空を引き出す', range: '1940 — 今日' },
      mtab: { label: '空の設定', place: '日付・場所', time: '時間帯', style: 'トーン・文面' },
      more: { label: '＋ もっと飾る（任意）' },
      field: { date: '日付', city: '場所', slot: '時間帯', tone: 'トーン', fine: '時刻の微調整', photo: 'その日の写真があれば', note: 'ポスターに刻む一言' },
      notechip: {
        born: '誕生日', met: '初めて会った日', wed: '結婚・記念日', trip: '忘れられない旅',
        bornText: 'この空の下に生まれた日', metText: 'はじめて出会った日',
        wedText: 'ふたりで歩み始めた日', tripText: '忘れられないあの日の空'
      },
      opt: '任意',
      btn: { today: '今日', open: 'この空をひらく', close: '閉じる' },
      quick: { today: '今日', yday: '昨日', year: '1年前', decade: '10年前' },
      placeholder: { city: '世界中の都市・小さな町を検索（例：麗水、サントリーニ）', note: '例：あなたが生まれた日', noteB: '例：同じ日、違う空の下で' },
      city: { empty: '見つかりません。別の名前で試してください。', search: '検索中…' },
      slot: { dawn: '夜明け', day: '昼', sunset: '夕暮れ', night: '夜' },
      tone: { natural: 'オリジナル', warm: '暖かく', cool: '涼しく', film: 'フィルム' },
      photo: { pick: '写真から空の色を取り出す', inUse: '写真の空の色を使用中', clear: '解除', note: '写真の色を使っている間は、時間帯による色の変化は止まります。' },
      split: { label: 'ふたつ目の空', hint: '同じ日 · 別の場所', sky1: '空 1', sky2: '空 2' },
      stage: {
        loading: '空をひらいています…',
        archive: 'アーカイブプレート · 1974. 03. 21 ソウル',
        two: '同じ日、二つの空',
        fromPhoto: 'FROM PHOTO · 写真から抽出',
        dataNote: '気象記録（ERA5・Open-Meteo）に合わせて選んだ空の写真',
        dataNoteDrawn: '気象記録（ERA5・Open-Meteo）から再構成した空のイメージ'
      },
      sound: {
        on: 'オン', unsupported: '音が出ません', sea: '波', rain: '雨音', wind: '風', night: '夜',
        onToast: 'あの日の空のサウンド オン', offToast: 'あの日の空のサウンド オフ'
      },
      save: { sub: '9:16 · 1080', subDuo: '二つの空 · 1080', subFeed: '4:5 · 1080', subFeedDuo: '二つの空 · 4:5 1080', saving: '保存中…', done: '画像を保存しました。', fail: '画像を作れませんでした。少し後でもう一度お試しください。', hold: '📱 画像を長押しして「写真に保存」を選んでください' },
      notrack: { on: 'このブラウザは計測から除外されました', off: 'このブラウザの計測を再開しました' },
      share: {
        title: 'この空を共有', kicker: 'X / Instagram 用',
        tpl: '{date} {hour}、{city}の空 — {weather}。{high} / {low}。',
        copy: '文面をコピー', copied: '文面を長押ししてコピーしてください。',
        open: 'Xに投稿', download: '画像をダウンロード', image: '画像を共有',
        hint: 'リンクを開くと、誰にでも同じ空がひらきます。'
      },
      footer: { data: '気象データ: Open-Meteo (ERA5 · CC BY 4.0)', era: 'ERA5 1940 — 今日' },
      diff: { cloud: '雲量', precip: '降水' },
      spec: {
        high: '最高気温', low: '最低気温', cloud: '雲量', precip: '降水量', wind: '最大風速',
        sun: '日の出 / 日の入', coord: '座標', source: 'データ', temp: '時刻の気温',
        highlow: '最高 / 最低', cloudprecip: '雲量 · 降水'
      },
      source: { archive: 'ERA5 アーカイブ', forecast: 'ICON 予報' },
      src: { era5: 'ECMWF ERA5', icon: 'ECMWF / ICON' },
      prov: {
        tpl: '{src} · {hour} データ · 雲量 {cloud}% · 降水 {precip}mm',
        fcst: '{src} · {hour} モデルデータ · 雲量 {cloud}% · 降水 {precip}mm',
        daily: '{src} · {hour} · 1日の記録 · 雲量 {cloud}% · 降水 {precip}mm',
        credit: '気象観測記録に基づく再構成 · ERA5 · OPEN-METEO',
        photo: '天気に合わせて選んだ空の写真 · 現地撮影ではありません',
        photoReal: 'その日の朝、ソウルで撮った空'
      },
      sun: { rise: '日の出', set: '日の入', day: '昼の長さ', h: '時間', m: '分' },
      err: {
        date_required: '日付を選んでください。',
        bad_date: '日付の形式が正しくありません。',
        bad_calendar_date: '存在しない日付です。',
        date_too_early: '1940年1月1日以降の日付だけひらけます。',
        date_in_future: 'まだ来ていない日の空は記録にありません。',
        bad_coords: '場所を選んでください。',
        coords_range: '座標が範囲外です。',
        bad_hour: '時刻が範囲外です。',
        upstream_failed: '気象記録を読み込めませんでした。少し後でもう一度お試しください。',
        network: 'オフラインのようです。',
        generic: '問題が発生しました。もう一度お試しください。'
      },
      wmo: {
        0: '快晴', 1: '晴れ', 2: '晴れ時々曇り', 3: '曇り', 45: '霧', 48: '着氷性の霧',
        51: '弱い霧雨', 53: '霧雨', 55: '濃い霧雨', 56: '着氷性の霧雨', 57: '着氷性の霧雨',
        61: '弱い雨', 63: '雨', 65: '強い雨', 66: '着氷性の雨', 67: '着氷性の雨',
        71: '弱い雪', 73: '雪', 75: '強い雪', 77: '霧雪',
        80: '弱いにわか雨', 81: 'にわか雨', 82: '激しいにわか雨', 85: 'にわか雪', 86: '強いにわか雪',
        95: '雷雨', 96: '雹を伴う雷雨', 99: '雹を伴う雷雨'
      },
      family: { clear: '快晴', partly: '晴れ時々曇り', cloud: '曇り', fog: '霧', rain: '雨', snow: '雪', storm: '嵐' },
      quotes: {
        night: [
          '夜は夜の静けさを守っていた。',
          'どこかで、まだ誰かが起きていた。',
          '一日は終わり、空は残った。',
          '心の声が聞こえるほどの暗さ。',
          'ここの「おやすみ」は、ゆっくり訪れた。'
        ],
        clear: [
          '雲ひとつない空は、何も語らない。だからこそ、すべてを語る。',
          '青すぎて、時間を忘れる。',
          '理由もなく、ずっと覚えている空がある。',
          'こんな空の下では、小さなことがもっと小さくなる。',
          '光はゆっくり来て、それから一気に満ちる。',
          '隠れる場所もないほど、明るい空。',
          '一日が深く息をできた日。',
          'あなたの一日を待つ、青い余白。',
          '影は地上だけ。空にはひとつもない。',
          'あとになって気づく青。'
        ],
        partly: [
          '雲が通り過ぎたあとに、光が残った。',
          '半分笑って、半分考えている空。',
          '雲のあいだから、ちょうど必要なだけの日差し。',
          '完璧じゃないから、いい。',
          '少しだけ、隠しごとをしている空。'
        ],
        cloud: [
          '灰色の空は、考えるのにいい日だ。',
          '光はない。でも温度は残っている。',
          '雲は世界を少し低くする。',
          '見るものは何もない。それでも見てしまう。',
          '雲の向こうに太陽はある。今日はそれで十分。'
        ],
        fog: [
          '霧の中では、近くのものだけが見える。それでいい。',
          '世界が半透明になった。',
          '遠くのことは、しばらく忘れていい。',
          '霧はゆっくり晴れる。急がなくていい。',
          'ものの輪郭が、やわらかくなった。'
        ],
        rain: [
          '雨は、空が語るいちばん古い物語だ。',
          '窓の外の音が、少しだけ大きくなった。',
          '濡れた地面のにおいは、いつもそこにある。',
          '雨の日は、家がもっと家らしくなる。',
          '空は今、静かに降りつづけている。'
        ],
        snow: [
          '雪は音を立てない。だから、長く残る。',
          '世界が一瞬、静かになった。',
          '冷たい空気の向こうに、春が立っていた。',
          '空が降りてきて、座ったみたいだ。',
          '足あとはすぐ消える。だから長く残る。'
        ],
        storm: [
          '雷は、空が出すいちばん低い音だ。',
          '世界が一度、大きく息を吸った。',
          '稲妻がどこへ消えたか、覚えている人はいない。',
          '嵐は過ぎ、湿った空気だけが残る。',
          '怖い空も、いつかは終わる。'
        ]
      }
    }
  };

  var LANGS = ['en', 'ko', 'ja'];

  function get(lang, key) {
    var table = DICT[lang] || DICT.en;
    var parts = key.split('.');
    var cur = table;
    for (var i = 0; i < parts.length; i++) {
      if (cur == null) return undefined;
      cur = cur[parts[i]];
    }
    if (cur === undefined) {
      cur = DICT.en;
      for (var j = 0; j < parts.length; j++) {
        if (cur == null) return key;
        cur = cur[parts[j]];
      }
    }
    return cur === undefined ? key : cur;
  }

  function t(lang, key, vars) {
    var v = get(lang, key);
    if (typeof v !== 'string') return v;
    if (vars) {
      v = v.replace(/\{(\w+)\}/g, function (m, k) {
        return vars[k] !== undefined ? String(vars[k]) : m;
      });
    }
    return v;
  }

  /** data-i18n / data-i18n-ph / data-i18n-aria / data-i18n-title 를 화면에 채운다 */
  function apply(root, lang) {
    var scope = root || document;
    var nodes = scope.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var v = t(lang, nodes[i].getAttribute('data-i18n'));
      if (typeof v === 'string') nodes[i].textContent = v;
    }
    var ph = scope.querySelectorAll('[data-i18n-ph]');
    for (var p = 0; p < ph.length; p++) {
      var pv = t(lang, ph[p].getAttribute('data-i18n-ph'));
      if (typeof pv === 'string') ph[p].setAttribute('placeholder', pv);
    }
    var ar = scope.querySelectorAll('[data-i18n-aria]');
    for (var a = 0; a < ar.length; a++) {
      var av = t(lang, ar[a].getAttribute('data-i18n-aria'));
      if (typeof av === 'string') ar[a].setAttribute('aria-label', av);
    }
    var ti = scope.querySelectorAll('[data-i18n-title]');
    for (var q = 0; q < ti.length; q++) {
      var tv = t(lang, ti[q].getAttribute('data-i18n-title'));
      if (typeof tv === 'string') ti[q].setAttribute('title', tv);
    }
  }

  global.SkyI18n = {
    LANGS: LANGS,
    DICT: DICT,
    t: t,
    get: get,
    apply: apply,
    quote: function (lang, family, index) {
      var arr = get(lang, 'quotes.' + family) || get(lang, 'quotes.clear');
      if (!arr || !arr.length) return '';
      return arr[((index | 0) % arr.length + arr.length) % arr.length];
    },
    weather: function (lang, code, family) {
      var v = get(lang, 'wmo.' + code);
      if (typeof v === 'string' && v) return v;
      return t(lang, 'family.' + (family || 'cloud'));
    }
  };
})(typeof window !== 'undefined' ? window : globalThis);
