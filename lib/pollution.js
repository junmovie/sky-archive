/**
 * 빛공해 등급 — 밤하늘에 도시 불빛이 얼마나 섞이는지.
 *
 *   metro (2)  대도시 중심 25km 안, 또는 인구 80만 이상
 *              → 잔별이 죽고 밝은 별 몇 개만, 지평선에 도시 스카이글로우
 *   town  (1)  인구 5만~79만, 또는 일반 시(예: 여수)
 *              → 중간 밝기 별까지 보이고, 조건이 좋으면 은하수가 엷게
 *   rural (0)  인구 5만 미만 읍·면·리, 섬·고원·자연 명소
 *              → 빛번짐 없이 칠흑, 잔별과 은하수가 가장 선명
 *
 * 강남구·역삼동처럼 구·동 이름으로 검색해도 좌표가 대도시 중심 25km 안이면
 * metro 로 잡힌다. 같은 규칙이 미니앱 백엔드(app.py)에도 그대로 옮겨져 있으니
 * 표를 고치면 양쪽을 함께 고친다 (scripts/check-render.py 가 두 표를 맞춰 본다).
 */
'use strict';

const RADIUS_KM = 25;

/* 대도시 중심 좌표 — 25km 반경이면 그 도시의 구·동이 모두 들어온다 */
const METRO = [
  ['Seoul', 37.5665, 126.9780], ['Busan', 35.1796, 129.0756], ['Incheon', 37.4563, 126.7052],
  ['Daegu', 35.8714, 128.6014], ['Daejeon', 36.3504, 127.3845], ['Gwangju', 35.1595, 126.8526],
  ['Ulsan', 35.5384, 129.3114], ['Suwon', 37.2636, 127.0286], ['Sejong', 36.4800, 127.2890],
  ['Tokyo', 35.6762, 139.6503], ['Osaka', 34.6937, 135.5023], ['Yokohama', 35.4437, 139.6380],
  ['Nagoya', 35.1815, 136.9066], ['Kyoto', 35.0116, 135.7681], ['Fukuoka', 33.5904, 130.4017],
  ['Sapporo', 43.0618, 141.3545], ['Kobe', 34.6901, 135.1955],
  ['New York', 40.7128, -74.0060], ['Los Angeles', 34.0522, -118.2437], ['Chicago', 41.8781, -87.6298],
  ['San Francisco', 37.7749, -122.4194], ['Boston', 42.3601, -71.0589], ['Washington', 38.9072, -77.0369],
  ['Seattle', 47.6062, -122.3321], ['Houston', 29.7604, -95.3698], ['Miami', 25.7617, -80.1918],
  ['Atlanta', 33.7490, -84.3880], ['Dallas', 32.7767, -96.7970], ['Philadelphia', 39.9526, -75.1652],
  ['London', 51.5074, -0.1278], ['Paris', 48.8566, 2.3522], ['Berlin', 52.5200, 13.4050],
  ['Rome', 41.9028, 12.4964], ['Madrid', 40.4168, -3.7038], ['Barcelona', 41.3874, 2.1686],
  ['Amsterdam', 52.3676, 4.9041], ['Vienna', 48.2082, 16.3738], ['Munich', 48.1351, 11.5820],
  ['Lisbon', 38.7223, -9.1393], ['Moscow', 55.7558, 37.6173], ['Istanbul', 41.0082, 28.9784],
  ['Warsaw', 52.2297, 21.0122], ['Stockholm', 59.3293, 18.0686], ['Oslo', 59.9139, 10.7522],
  ['Copenhagen', 55.6761, 12.5683], ['Athens', 37.9838, 23.7275], ['Zurich', 47.3769, 8.5417],
  ['Brussels', 50.8503, 4.3517], ['Dublin', 53.3498, -6.2603],
  ['Hong Kong', 22.3193, 114.1694], ['Singapore', 1.3521, 103.8198], ['Taipei', 25.0330, 121.5654],
  ['Bangkok', 13.7563, 100.5018], ['Shanghai', 31.2304, 121.4737], ['Beijing', 39.9042, 116.4074],
  ['Guangzhou', 23.1291, 113.2644], ['Shenzhen', 22.5431, 114.0579], ['Delhi', 28.6139, 77.2090],
  ['Mumbai', 19.0760, 72.8777], ['Jakarta', -6.2088, 106.8456], ['Manila', 14.5995, 120.9842],
  ['Kuala Lumpur', 3.1390, 101.6869], ['Hanoi', 21.0278, 105.8342], ['Dubai', 25.2048, 55.2708],
  ['Riyadh', 24.7136, 46.6753],
  ['Sydney', -33.8688, 151.2093], ['Melbourne', -37.8136, 144.9631], ['Brisbane', -27.4698, 153.0251],
  ['Perth', -31.9505, 115.8605], ['Auckland', -36.8485, 174.7633],
  ['Toronto', 43.6532, -79.3832], ['Vancouver', 49.2827, -123.1207], ['Montreal', 45.5019, -73.5674],
  ['Mexico City', 19.4326, -99.1332], ['Sao Paulo', -23.5505, -46.6333], ['Rio de Janeiro', -22.9068, -43.1729],
  ['Buenos Aires', -34.6037, -58.3816], ['Santiago', -33.4489, -70.6693], ['Lima', -12.0464, -77.0428],
  ['Bogota', 4.7110, -74.0721], ['Cairo', 30.0444, 31.2357], ['Lagos', 6.5244, 3.3792],
  ['Nairobi', -1.2921, 36.8219], ['Johannesburg', -26.2041, 28.0473], ['Cape Town', -33.9249, 18.4241]
];

/* 인구 정보가 없을 때 이름으로 가르는 예외 — 자연 명소·섬·고원 */
const RURAL_NAMES = [
  'uyuni', 'tromso', 'tromsø', 'reykjavik', 'reykjavík', 'santorini', 'dolsan', 'dolsando',
  'hallasan', 'mauna kea', 'atacama', 'namib', 'wadi rum', 'aoraki', 'joshua tree'
];

const METRO_NAMES = [
  'seoul', 'busan', 'incheon', 'daegu', 'daejeon', 'gwangju', 'ulsan', 'suwon', 'sejong',
  'tokyo', 'osaka', 'yokohama', 'nagoya', 'kyoto', 'fukuoka', 'sapporo', 'kobe',
  'new york', 'los angeles', 'chicago', 'san francisco', 'boston', 'washington', 'seattle',
  'houston', 'miami', 'atlanta', 'dallas', 'philadelphia',
  'london', 'paris', 'berlin', 'rome', 'madrid', 'barcelona', 'amsterdam', 'vienna', 'munich',
  'lisbon', 'moscow', 'istanbul', 'warsaw', 'stockholm', 'oslo', 'copenhagen', 'athens',
  'zurich', 'brussels', 'dublin',
  'hong kong', 'singapore', 'taipei', 'bangkok', 'shanghai', 'beijing', 'guangzhou',
  'shenzhen', 'delhi', 'mumbai', 'jakarta', 'manila', 'kuala lumpur', 'hanoi', 'dubai', 'riyadh',
  'sydney', 'melbourne', 'brisbane', 'perth', 'auckland',
  'toronto', 'vancouver', 'montreal', 'mexico city', 'sao paulo', 'rio de janeiro',
  'buenos aires', 'santiago', 'lima', 'bogota', 'cairo', 'lagos', 'nairobi',
  'johannesburg', 'cape town'
];

const LEVELS = ['rural', 'town', 'metro'];

function normName(s) {
  return String(s || '').toLowerCase().replace(/[\s\-_.]+/g, ' ').trim();
}

/** 두 좌표 사이 거리(km) — 하버사인 */
function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * @param {object} city { lat, lon, name, population, level }
 * @returns {'metro'|'town'|'rural'}
 */
function skyPollutionLevel(city) {
  const c = city || {};
  if (typeof c.level === 'number' || typeof c.level === 'string') {
    const lv = Number(c.level);
    if (lv === 0 || lv === 1 || lv === 2) return LEVELS[lv];
  }
  const lat = Number(c.lat);
  const lon = Number(c.lon);
  if (isFinite(lat) && isFinite(lon)) {
    for (let i = 0; i < METRO.length; i++) {
      if (distanceKm(lat, lon, METRO[i][1], METRO[i][2]) <= RADIUS_KM) return 'metro';
    }
  }
  const name = normName(c.name);
  /* 자연 명소·섬·고원 칩은 인구와 상관없이 시골 (우유니·트롬쇠·레이캬비크·산토리니) */
  if (name) {
    if (RURAL_NAMES.some((n) => name.indexOf(n) >= 0)) return 'rural';
    if (/(읍|면|리)$/.test(name)) return 'rural';      // 읍·면·리 단위 지명
  }

  const pop = Number(c.population) || 0;
  if (pop >= 800000) return 'metro';
  if (pop >= 50000) return 'town';
  if (pop > 0) return 'rural';

  if (name && METRO_NAMES.some((n) => name === n || name.indexOf(n + ' ') === 0)) return 'metro';
  /* 인구도 모르고 표에도 없는 지명 — 일반 시로 본다 (여수 같은 해안 도시) */
  return 'town';
}

/** 0 rural / 1 town / 2 metro */
function pollutionCode(level) {
  const i = LEVELS.indexOf(level);
  return i < 0 ? 1 : i;
}

/** 하늘 응답에 실을 값 — { pollution: 'metro', pollution_code: 2 } */
function skyPollution(city) {
  const level = skyPollutionLevel(city);
  return { pollution: level, pollution_code: pollutionCode(level) };
}

module.exports = {
  RADIUS_KM,
  METRO,
  RURAL_NAMES,
  METRO_NAMES,
  LEVELS,
  distanceKm,
  skyPollutionLevel,
  pollutionCode,
  skyPollution
};
