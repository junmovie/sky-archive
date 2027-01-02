/*!
 * SkyArchive — Editorial Sky Renderer
 *
 * 캔버스에 "사진 같은" 하늘을 그린다. 4색 팔레트는 서버가 만들고,
 * 여기서는 대기 산란·구름·별·강수·필름 그레인을 층층이 얹어 질감을 만든다.
 *
 * 같은 (seed, slot, cloud, precip, family) 조합은 언제나 같은 그림이 나온다.
 * 브라우저와 Node(@napi-rs/canvas) 양쪽에서 동작한다.
 */
(function (global) {
  'use strict';

  var F = {
    /* 도시명 — 얇은 세로획이 흰 구름에 묻히지 않도록 굵기 600 이 있는 Playfair Display */
    serif: "'Playfair Display','Bodoni Moda','Noto Serif KR',ui-serif,Georgia,serif",
    sans: "'Inter','Noto Sans KR','Noto Sans JP',-apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif",
    mono: "'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace"
  };

  /* ------------------------------------------------------------ 기본 유틸 */

  /* --------------------------------------------- 실사 하늘 사진 레이어
   * 그날의 기상(슬롯·날씨·구름·강수)에 맞는 실사 하늘 6장을 바탕에 깔고,
   * 그 위에 기상 팔레트를 얇게 틴트해 "실제 구름·별빛 질감 + 그날의 색"을 함께 살린다.
   * 이미지가 아직 없거나(Node 테스트·로딩 직전) 실패하면 기존 그라데이션이 그대로 쓰인다.
   */
  var LAST_RISEN = 0;
  var LAST_OWN_PHOTO = false;
  var SKY_SLOTS = ['dawn', 'day', 'sunset', 'night'];
  var SKY_WX = ['clear', 'cloudy', 'rain'];
  var SKY_BASES = ['dawn', 'day', 'sunset', 'night'];
  var SKIES = [];
  for (var _sk = 0; _sk < SKY_SLOTS.length; _sk++) {
    for (var _wx = 0; _wx < SKY_WX.length; _wx++) SKIES.push(SKY_SLOTS[_sk] + '-' + SKY_WX[_wx]);
  }
  /* 1층 바탕 — 구름 한 점 없는 순수 35mm 필름 하늘 그라데이션 */
  for (var _sb = 0; _sb < SKY_BASES.length; _sb++) SKIES.push(SKY_BASES[_sb] + '-base');
  var SKY_BASE = '/assets/skies/';
  var SKY_IMG = {};
  var SKY_OK = {};
  var SKY_FNS = [];

  /* 2층 구름 — 순수 검정(#000) 배경 위에 찍은 흰 실사 구름.
     screen 합성에서는 검정이 아무것도 더하지 않으므로 구름만 하늘에 얹힌다. */
  var CLOUD_BASE = '/assets/clouds/';
  var CLOUD_TYPES = {
    cirrus: ['cirrus-a', 'cirrus-b'],
    stratus: ['stratus-a', 'stratus-b'],
    cumulus: ['cumulus-a', 'cumulus-b'],
    overcast: ['overcast-a', 'overcast-b']
  };
  var CLOUD_IDS = ['cirrus-a', 'cirrus-b', 'stratus-a', 'stratus-b',
    'cumulus-a', 'cumulus-b', 'overcast-a', 'overcast-b'];
  var CLOUD_IMG = {};
  var CLOUD_OK = {};

  /** 비·눈·폭풍 — 바탕은 rain 판을 쓰고 그 위에 구름층을 더 겹친다 */
  function isWet(family, precip) {
    return (precip || 0) > 0.1 || family === 'rain' || family === 'snow' || family === 'storm';
  }

  /** 운량 4단계 — 0~15 쾌청 / 15~45 구름 조금 / 45~75 구름 많음 / 75~100 흐림 */
  function skyCloudBand(cloud) {
    var c = (typeof cloud === 'number' && !isNaN(cloud)) ? cloud : 40;
    if (c < 15) return 'crisp';
    if (c < 45) return 'cirrus';
    if (c < 75) return 'cumulus';
    return 'overcast';
  }

  /** 그날 날씨 → 운량 4단계(crisp/cirrus/cumulus/overcast) 또는 rain */
  function skyTextureClass(family, cloud, precip) {
    if (isWet(family, precip)) return 'rain';
    return skyCloudBand(cloud);
  }

  /** 1층 바탕 사진 이름 — 비가 오면 rain 판, 그 밖에는 구름 없는 base 판 */
  function skyTextureId(slot, family, cloud, precip) {
    var s = (slot === 'dawn' || slot === 'day' || slot === 'sunset' || slot === 'night') ? slot : 'day';
    return s + (isWet(family, precip) ? '-rain' : '-base');
  }

  /** 바탕이 아직 안 왔을 때의 예전 12장 대체 후보 */
  function skyFallbackId(slot, family, cloud, precip) {
    var s = (slot === 'dawn' || slot === 'day' || slot === 'sunset' || slot === 'night') ? slot : 'day';
    var cls = skyTextureClass(family, cloud, precip);
    if (cls === 'rain') return s + '-rain';
    return s + (cls === 'crisp' ? '-clear' : '-cloudy');
  }

  /** 직접 찍은 하늘 사진 (skies/my-NN.jpg) — 낮·아침·노을은 이 사진을 통째로 쓴다. 밤은 해당 없음 */
  var MY_SKIES = {
    dawn: {
      clear: [0, 56, 493, 70, 106, 113, 28, 77, 82, 147, 154, 38, 41, 155, 274, 275, 490, 67, 495, 613, 616, 625, 626, 631, 638, 670, 671, 675, 676, 666, 667, 668, 669, 672, 673, 674, 677, 678, 680, 681, 682, 713, 714, 715, 716, 717, 726, 727],
      cloudy: [2, 3, 7, 10, 22, 30, 35, 40, 63, 72, 81, 131, 15, 9, 25, 4, 438, 440, 441, 442, 494, 546, 572, 574, 618, 619, 621, 622, 647, 648, 649, 652, 657, 660, 718, 719, 720, 721, 722, 723, 724, 725],
      overcast: [65, 66, 111, 39, 54, 33, 105, 62, 607, 646, 656],
      rain: [44, 53] },
    day: {
      clear: [16, 19, 29, 76, 77, 79, 83, 84, 95, 107, 38, 583, 60, 155, 134, 201, 212, 238, 251, 261, 267, 277, 311, 314, 317, 341, 343, 345, 346, 347, 353, 357, 358, 371, 373, 375, 391, 396, 405, 418, 453, 459, 471, 478, 482, 505, 524, 532, 533, 534, 535, 538, 539, 545, 549, 550, 569, 41, 584, 600, 614, 659, 677, 691, 692, 693, 694, 695, 696, 697, 698, 699, 700, 701, 702, 726, 727],
      few: [1, 11, 26, 31, 43, 51, 74, 75, 88, 89, 97, 104, 117, 118, 119, 120, 123, 143, 153, 8, 24, 34, 71, 90, 93, 94, 100, 114, 125, 136, 228, 256, 257, 278, 285, 305, 312, 313, 325, 326, 327, 329, 331, 333, 334, 336, 338, 342, 351, 352, 355, 356, 376, 378, 380, 382, 407, 409, 411, 412, 417, 452, 472, 483, 484, 485, 488, 489, 506, 507, 508, 509, 515, 518, 519, 540, 543, 548, 565, 566, 567, 588, 623, 743, 748],
      many: [6, 23, 96, 103, 115, 124, 58, 14, 204, 211, 227, 229, 230, 231, 246, 254, 284, 292, 307, 324, 337, 359, 360, 361, 372, 381, 383, 384, 389, 390, 395, 403, 406, 563, 457, 458, 464, 497, 502, 512, 514, 517, 541, 431, 589, 628, 687, 688, 740, 741, 742, 744, 745, 746, 747, 749],
      overcast: [33, 39, 42, 54, 62, 65, 66, 110, 111, 27, 207, 215, 240, 262, 263, 264, 270, 469, 287, 294, 339, 340, 350, 354, 362, 366, 368, 369, 370, 413, 414, 415, 434, 281, 470, 511, 562, 564, 570, 599, 683, 684, 685, 686, 687, 688, 689, 690, 728, 729, 730, 731, 732, 733, 740, 741],
      rain: [32, 87, 105, 140, 149, 152, 53, 241, 243, 328, 332, 443, 520, 521, 552, 585, 586, 603, 728, 729, 730, 731, 732, 733] },
    sunset: {
      clear: [28, 56, 82, 130, 147, 154, 49, 279, 286, 320, 348, 363, 404, 421, 424, 425, 427, 467, 479, 496, 510, 544, 553, 554, 666, 571, 575, 582, 587, 594, 596, 598, 615, 558, 667, 668, 669, 670, 671, 672, 673, 674, 675, 676, 678, 680, 681, 682, 703, 704, 705, 706, 707, 708, 709, 710],
      cloudy: [50, 5, 20, 30, 36, 40, 45, 48, 61, 68, 69, 73, 116, 127, 137, 138, 144, 145, 151, 17, 18, 64, 85, 92, 46, 57, 59, 206, 220, 225, 259, 272, 282, 299, 309, 316, 385, 386, 387, 388, 392, 393, 394, 419, 422, 426, 428, 429, 433, 445, 446, 447, 449, 455, 460, 462, 500, 526, 568, 579, 580, 581, 595, 602, 606, 629],
      overcast: [37, 133, 44, 65, 66, 54, 486, 398, 436, 39, 487, 536, 601, 683, 684, 689, 690],
      rain: [21, 52, 32, 105, 140] },
    night: {
      cloudy: [99, 102, 108, 112, 146, 475, 476, 664, 665, 711, 712, 734, 735, 736, 737, 738, 739],
      overcast: [78, 80, 86, 101, 109, 98, 146, 463, 473, 560, 639, 661, 662, 663, 734, 735, 736, 737, 738, 739] }
  };

  /** 찍을 때의 날씨를 기록해 둔 실시간 사진 — 번호: [구름%, 기온°C, 습도%] */
  var RT_SKIES = { 742: [50, -4.3, 49], 743: [50, -4.3, 49], 744: [50, -4.3, 49], 745: [50, -4.3, 49], 746: [50, -4.3, 49], 747: [50, -4.3, 49], 748: [50, -4.3, 49], 749: [50, -4.3, 49], 740: [69, -6.9, 54], 741: [69, -6.9, 54], 738: [75, -9.6, 60], 739: [75, -9.6, 60], 726: [0, -12.7, 38], 727: [0, -12.7, 38], 728: [100, 1, 87], 729: [100, 1, 87], 730: [100, 1, 87], 731: [100, 1, 87], 732: [100, 1, 87], 733: [100, 1, 87], 734: [54, -4.3, 66], 735: [54, -4.3, 66], 736: [54, -4.3, 66], 737: [54, -4.3, 66], 718: [35, -0.8, 79], 719: [35, -0.8, 79], 720: [35, -0.8, 79], 721: [35, -0.8, 79], 722: [35, -0.8, 79], 723: [35, -0.8, 79], 724: [35, -0.8, 79], 725: [35, -0.8, 79], 713: [0, -1, 79], 714: [0, -1, 79], 715: [0, -1, 79], 716: [0, -1, 79], 717: [0, -1, 79], 711: [80, -1.2, 72], 712: [80, -1.2, 72], 708: [0, 3.1, 55], 709: [0, 3.1, 55], 710: [0, 3.1, 55], 705: [0, 3.6, 53], 706: [0, 3.6, 53], 707: [0, 3.6, 53], 703: [0, 4.2, 50], 704: [0, 4.2, 50], 701: [1, 6.1, 45], 702: [1, 6.1, 45], 691: [7, 5.9, 49], 692: [7, 5.9, 49], 693: [7, 5.9, 49], 694: [7, 5.9, 49], 695: [7, 5.9, 49], 696: [7, 5.9, 49], 697: [7, 5.9, 49], 698: [7, 5.9, 49], 699: [7, 5.9, 49], 700: [7, 5.9, 49], 666: [13, 1, 86], 667: [13, 1, 86], 668: [13, 1, 86], 669: [13, 1, 86], 670: [13, 1, 86], 671: [13, 1, 86], 672: [13, 1, 86], 673: [13, 1, 86], 674: [13, 1, 86], 675: [13, 1, 86], 676: [13, 1, 86], 677: [13, 1, 86], 678: [13, 1, 86], 680: [13, 1, 86], 681: [13, 1, 86], 682: [13, 1, 86], 683: [90, 5.5, 66], 684: [90, 5.5, 66], 685: [90, 5.5, 66], 686: [90, 5.5, 66], 687: [90, 5.5, 66], 688: [90, 5.5, 66], 689: [90, 5.5, 66], 690: [90, 5.5, 66], 661: [25, 0.5, 72], 662: [25, 0.5, 72], 663: [25, 0.5, 72], 664: [25, 0.5, 72], 665: [25, 0.5, 72] };
  /** 1995-12-30 대구 하늘은 늘 같은 사진 */
  var PINNED = {"dawn.clear":493,"dawn.cloudy":72,"dawn.overcast":111,"dawn.rain":53,"day.clear":583,"day.few":123,"day.many":563,"day.overcast":281,"day.rain":140,"sunset.clear":558,"sunset.cloudy":526,"sunset.overcast":39,"sunset.rain":32,"night.cloudy":112,"night.overcast":663};
  /** 2027-01-01 서울의 아침·낮은 그날 그곳에서 찍은 사진 */
  function isRealShot(date, place, slot) {
    var p = String(place || '').split(',');
    return date === '2027-01-01' && (slot === 'dawn' || slot === 'day') &&
      Math.abs(+p[0] - 37.5665) < 0.2 && Math.abs(+p[1] - 126.978) < 0.25;
  }
  function isPinned(date, place) {
    /* 검색 결과마다 좌표가 조금씩 달라서, 대구 근처면 모두 같은 하늘로 본다 */
    var p = String(place || '').split(',');
    return date === '1995-12-30' && Math.abs(+p[0] - 35.87) < 0.15 && Math.abs(+p[1] - 128.6) < 0.15;
  }
  function strHash(t) { var h = 0, i; for (i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 100003; return h; }

  /** 시간대·날씨에 맞는 사진 중 하나를 시드로 고른다 — 같은 날짜·도시는 늘 같은 사진 (없으면 null) */
  function cloudPhotoId(slot, family, cloud, precip, seed, date, place, temp, rh) {
    var set = MY_SKIES[slot];
    if (!set) return null;
    var c = (typeof cloud === 'number' && !isNaN(cloud)) ? cloud : 40;
    /* 비·눈은 먹구름 사진, 그다음은 구름 양대로 — 없는 칸은 가까운 칸을 쓴다 */
    var list = isWet(family, precip) ? (set.rain && set.rain.length ? set.rain : set.overcast)
      : c >= 80 ? set.overcast
      : c >= 50 ? (set.many || set.cloudy)
      : c >= 20 ? (set.few || set.cloudy) : set.clear;
    var r = mulberry32((((seed >>> 0) || 1) ^ 0x51AB3D) >>> 0);
    /* 밤: 구름이 절반 이상일 때만 사진 — 맑은 밤은 별을 그려야 한다 */
    if (slot === 'night' && !isWet(family, precip) && c < 50) return null;
    if (!list || !list.length) return null;
    var day = Math.floor(Date.parse(date || '') / 86400000);
    if (isRealShot(date, place, slot)) return 'my-726';
    if (isPinned(date, String(place || ''))) {
      var key = list === set.rain ? 'rain' : list === set.overcast ? 'overcast' : list === set.many ? 'many' : list === set.cloudy ? 'cloudy' : list === set.few ? 'few' : 'clear';
      var fixed = PINNED[slot + '.' + key];
      if (fixed !== undefined) return 'my-' + (fixed < 10 ? '0' : '') + fixed;
    }
    /* 날씨가 비슷한 실시간 사진이 있으면 두 번에 한 번은 그중에서 고른다 */
    if (typeof temp === 'number' && !isNaN(day)) {
      var near = list.filter(function (id) {
        var r2 = RT_SKIES[id];
        return r2 && Math.abs(c - r2[0]) <= 15 && Math.abs(temp - r2[1]) <= 8 &&
          (typeof rh !== 'number' || r2[2] === null || Math.abs(rh - r2[2]) <= 20);
      });
      if (near.length >= 3) {
        var rest = list.filter(function (id) { return !RT_SKIES[id]; });
        if (((day + strHash(String(place || ''))) & 1) === 0 || !rest.length) list = near;
        else list = rest;
      }
    }

    /* 날짜가 있으면 하루마다 다음 사진 — 목록을 다 돌기 전엔 같은 사진이 다시 안 나온다 */
    var n = list[isNaN(day) ? Math.floor(r() * list.length) : rotate(list.length, day, String(place || ''))];
    return 'my-' + (n < 10 ? '0' : '') + n;
  }

  function rotate(len, day, place) {
    var step = 7, h = 0, i;
    function gcd(a, b) { return b ? gcd(b, a % b) : a; }
    while (gcd(step, len) !== 1) step++;
    for (i = 0; i < place.length; i++) h = (h * 31 + place.charCodeAt(i)) % 100003;
    return (((day * step + h) % len) + len) % len;
  }

  /** 그 하늘에 쓸 내 사진 (없으면 null). 오로라가 보이는 밤은 사진 대신 그려야 오로라가 나온다 */
  function photoFor(sky) {
    if (!sky) return null;
    if (sky.slot === 'night' && auroraScene(sky, null, typeof sky.cloud === 'number' ? sky.cloud : 40, 0, 0).visible) return null;
    var place = (typeof sky.lat === 'number' || typeof sky.lat === 'string') ? sky.lat + ',' + sky.lon : sky.city;
    return cloudPhotoId(sky.slot, sky.family, sky.cloud, sky.precip, sky.seed, sky.date, place, sky.hour_temp, sky.rh);
  }

  /** 그 하늘에 맞는 바탕 사진 이름 */
  function textureFor(sky) {
    if (!sky) return 'day-base';
    var photo = photoFor(sky);
    if (photo) return photo;
    return skyTextureId(sky.slot, sky.family, sky.cloud, sky.precip);
  }

  /** 이미지가 도착하면 디코딩·GPU 업로드를 유휴 시간에 미리 마쳐 둔다 — 슬라이더 드래그 중 첫 사용이 느려지지 않게 */
  var WARM_Q = [], WARM_TIMER = null;
  function warmLater(img) {
    if (typeof document === 'undefined' || !img) return;
    try { if (img.decode) img.decode().catch(function () { /* noop */ }); } catch (e) { /* noop */ }
    WARM_Q.push(img);
    if (WARM_TIMER) return;
    WARM_TIMER = setTimeout(function () {
      WARM_TIMER = null;
      var run = function () {
        var list = WARM_Q.splice(0, 3);
        for (var i = 0; i < list.length; i++) {
          try {
            var c = createCanvas(16, 16);
            var g = c && c.getContext && c.getContext('2d');
            if (g) { g.drawImage(list[i], 0, 0, 16, 16); }
          } catch (e) { /* noop */ }
        }
        if (WARM_Q.length) {
          if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 400 });
          else setTimeout(run, 80);
        }
      };
      if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 400 });
      else setTimeout(run, 80);
    }, 60);
  }

  function fireSkyReady() {
    for (var i = 0; i < SKY_FNS.length; i++) {
      try { SKY_FNS[i](); } catch (e) { /* noop */ }
    }
  }

  /**
   * 사진을 백그라운드로 받아 둔다 — 인자를 주면 그 장들만 먼저(첫 화면 우선),
   * 안 주면 12장 전부. 한 장이 도착할 때마다 준비 콜백이 불린다.
   */
  function preloadSkies(ids) {
    if (typeof Image === 'undefined') return;      // Node/테스트: 그라데이션 폴백
    var list = (ids && ids.length) ? ids : SKIES;
    for (var i = 0; i < list.length; i++) {
      (function (id) {
        if (!id || SKY_IMG[id]) return;
        var img = new Image();
        img.onload = function () { SKY_OK[id] = true; warmLater(img); fireSkyReady(); };
        img.onerror = function () { SKY_OK[id] = false; };
        SKY_IMG[id] = img;
        img.src = SKY_BASE + id + '.jpg';
      })(list[i]);
    }
  }

  /** 구름 텍스처를 미리 받아 둔다 — 인자를 주면 그 장들만 */
  function preloadClouds(ids) {
    if (typeof Image === 'undefined') return;
    var list = (ids && ids.length) ? ids : CLOUD_IDS;
    for (var i = 0; i < list.length; i++) {
      (function (id) {
        if (!id || CLOUD_IMG[id]) return;
        var img = new Image();
        img.onload = function () { CLOUD_OK[id] = true; warmLater(img); fireSkyReady(); };
        img.onerror = function () { CLOUD_OK[id] = false; };
        CLOUD_IMG[id] = img;
        img.src = CLOUD_BASE + id + '.jpg';
      })(list[i]);
    }
  }

  /** 테스트·도구(Node·스크립트)에서 이미 로드한 구름 이미지를 직접 꽂을 때 */
  function setCloudImage(id, img) {
    if (!id) return;
    CLOUD_IMG[id] = img;
    CLOUD_OK[id] = !!img;
    fireSkyReady();
  }

  /** 구름 텍스처가 한 장이라도 떴는지 — 떴다면 예전 cloudy 판 대신 바탕+레이어로 그린다 */
  function anyCloudReady() {
    for (var i = 0; i < CLOUD_IDS.length; i++) if (CLOUD_OK[CLOUD_IDS[i]]) return true;
    return false;
  }

  function onReady(fn) {
    if (typeof fn !== 'function') return;
    SKY_FNS.push(fn);
    var any = false;
    for (var i = 0; i < SKIES.length; i++) if (SKY_OK[SKIES[i]]) any = true;
    if (any) setTimeout(fireSkyReady, 0);
  }

  /** 테스트·도구(Node)에서 이미 로드한 이미지를 직접 꽂을 때 */
  function setSkyImage(id, img) {
    if (!id) return;
    SKY_IMG[id] = img;
    SKY_OK[id] = !!img;
    fireSkyReady();
  }

  /**
   * 사진을 (x,y,w,h) 에 꽉 차게(cover) 크롭해 그린다.
   * o = { flip, zoom, ox, oy } — 시드에서 나온 좌우반전·확대·이동
   */
  function drawCover(ctx, img, x, y, w, h, o) {
    var iw = img.naturalWidth || img.width || 0;
    var ih = img.naturalHeight || img.height || 0;
    if (!iw || !ih) return false;
    o = o || {};
    var zoom = o.zoom || 1;
    var s = Math.max(w / iw, h / ih) * zoom;
    var dw = iw * s, dh = ih * s;
    /* 확대·이동 폭이 커져도 판 밖으로 밀려 빈 틈이 생기지 않게 — 남는 여백의 절반까지만 */
    var maxOx = Math.max(0, (dw - w) / 2);
    var maxOy = Math.max(0, (dh - h) / 2);
    var ox = clamp((o.ox || 0) * w, -maxOx, maxOx);
    var oy = clamp((o.oy || 0) * h, -maxOy, maxOy);
    var dx = x + (w - dw) / 2 + ox;
    var dy = y + (h - dh) / 2 + oy;
    var turned = !!(o.tilt || o.vflip);
    if (turned) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.translate(x + w / 2, y + h / 2);
      if (o.tilt) ctx.rotate(o.tilt * Math.PI / 180);
      if (o.vflip) ctx.scale(1, -1);
      ctx.translate(-(x + w / 2), -(y + h / 2));
    }
    if (o.flip) {
      // 중심축 기준 좌우 반전 — 크롭한 위치 그대로 거울상으로 앉힌다
      var cx = x + w / 2;
      ctx.save();
      ctx.translate(cx, y);
      ctx.scale(-1, 1);
      ctx.drawImage(img, cx - dx - dw, dy - y, dw, dh);
      ctx.restore();
    } else {
      ctx.drawImage(img, dx, dy, dw, dh);
    }
    if (turned) ctx.restore();
    return true;
  }

  /** 날짜·도시 시드로 사진 변형(반전·확대·이동)을 정한다 — 같은 하늘엔 늘 같은 결과 */
  function skyTextureTransform(seed) {
    var r = mulberry32(((seed >>> 0) ^ 0x9E3779B1) || 0x2545F491);
    return {
      flip: r() < 0.5,
      zoom: 1.16 + r() * 0.16,          // 1.16 ~ 1.32
      ox: r() * 0.26 - 0.13,            // ± 13%
      oy: r() * 0.18 - 0.09             // ± 9%
    };
  }

  /* ------------------------------------------------ 빛공해 등급 (밤하늘)
   * 0 rural 시골·섬·고원 — 칠흑 같은 밤, 잔별 180~280개와 은하수
   * 1 town  중소도시(여수 같은 해안 도시) — 별 60~90개, 조건 좋으면 은하수 엷게
   * 2 metro 대도시(서울·도쿄·뉴욕…) — 밝은 별 15~25개, 지평선에 도시 스카이글로우
   * 서버가 sky.pollution_code 로 내려주고, 없으면(hero·옛 응답) 이름으로 대략 가른다.
   */
  var POLLUTION_LEVELS = ['rural', 'town', 'metro'];
  var POLLUTION_METRO = /seoul|busan|incheon|daegu|daejeon|gwangju|ulsan|suwon|sejong|tokyo|osaka|yokohama|nagoya|kyoto|fukuoka|sapporo|kobe|new york|los angeles|chicago|san francisco|boston|washington|seattle|houston|miami|atlanta|dallas|philadelphia|london|paris|berlin|rome|madrid|barcelona|amsterdam|vienna|munich|lisbon|moscow|istanbul|warsaw|stockholm|oslo|copenhagen|athens|zurich|brussels|dublin|hong ?kong|singapore|taipei|bangkok|shanghai|beijing|guangzhou|shenzhen|delhi|mumbai|jakarta|manila|kuala lumpur|hanoi|dubai|riyadh|sydney|melbourne|brisbane|perth|auckland|toronto|vancouver|montreal|mexico city|sao paulo|rio de janeiro|buenos aires|santiago|lima|bogota|cairo|lagos|nairobi|johannesburg|cape town/;
  var POLLUTION_RURAL = /uyuni|troms|reykjav|santorini|dolsan|atacama|namib|wadi rum|village|island|읍|면|리/;


  /* =========================================================================
   * SkyArchive Scientific & 35mm Photographic Reconstruction Engine v3.0
   *
   * "지역 스테레오타입(무조건 레이캬비크=오로라, 무조건 밤=대각선 은하수)"이나
   * 애니메이션 같은 인위적 도형을 완전히 배제하고, 100% 실제 관측·천문 물리에 기반한다:
   *
   *  1) GFZ Potsdam 공식 역사적 지자기 Kp 지수 아카이브 (1940-01-01 ~ 2026-12-20, 31,766일 실측치 내장)
   *     + IGRF 지자기 쌍극자 위도(북자극 80.7°N, 72.7°W) + 실제 태양 고도(박명/백야 게이트)
   *     → 레이캬비크라도 지자기가 조용한 날(Kp<=2)이나 여름 백야(6~7월)에는 오로라가 절대 뜨지 않으며,
   *       실제 지자기 폭풍일(예: 2024-05-10 Kp 8.7, 2024-10-10 Kp 8.7, 1989-03-13 Kp 9.0)에만
   *       해당 지자기 위도까지 내려온 실제 오로라 에어글로우를 35mm 장노출 질감으로 복원한다.
   *
   *  2) IAU J2000 실제 은하 좌표계 (궁수자리 은하 중심 RA 266.4° Dec -28.9° ~ 백조자리 ~ 카시오페이아 ~ 용골자리)
   *     → 그 날짜·그 시각·그 위도에서 실제로 지평선 위에 떠 있는 은하수 구간·고도·기울기만 투영한다.
   *       겨울 밤이나 고위도(아이슬란드)에서는 밝은 은하 중심부가 지평선 아래에 있으므로 뜨지 않고
   *       은은한 겨울 은하수만 머리 위에 걸리며, 볼리비아 우유니/호주 겨울 밤에는 은하 중심부가 천정에 뜬다.
   *
   *  3) ERA5 대기 물리 광학 (이슬점 Td 기반 가강수량 미 산란 탁도 + 해발고도/기압 레일리 천정 깊이
   *     + 실제 태양 고도 Air Mass + 백야/박명 연속 천문 박명 + 하층/중층/상층 3층 실사 구름 매핑)
   *     → 같은 서울이라도 습한 8월(이슬점 26°C)은 수증기 연무가 낀 부드러운 여름 하늘로,
   *       건조한 10월 가을이나 일본 태평양 고기압·교토·고산 지대는 깊고 투명한 코발트 하늘로 복원된다.
   * ========================================================================= */

  var GFZ_KP_START_MS = Date.UTC(1940, 0, 1);
  var GFZ_KP_DAYS = 31766;
  var GFZ_KP_B64 = 'Z9iHh4mIU2aLVCZHc0JmiHd2Z1ZGdkVEIod2eGZGU0QyN7MoZhQhiGbP7Jnu681mYzIUJmd2NGaFbcZHZURDFDZmdmZmlmeZ15l1MjRTeZdlM0uGaGI2ZulFV2KIdkZoZNhkMkNYRlQkeGebZndrVmRCMnZkZBSXZjaGd2WXczI5ZyMmdSR9uVfHh2fLdVYid0dmeBGJZ3RHZodGNiObdnhEeJlLhml2h2YzFmdnd2VUqYdXZ4i4dGZIdmZUZEaZdmZ5iHZGRFhXiXdkOIl4RmmZh3RvmZlnd2hnyGRpmphVMrvdRnRGd4iIdFdItmQ7qTeTVEdGVmZUVFeVQ4iHdkZldTMiY0apWocpdZZTVGZFRlafvHeFY0RWRFp2ViMjNlluqYMjREVDNHNjNWiomVd1IihHVTmJle+6SJkmaGNURDNka6V2dDZUt3ZkRVvURIl3eIZDJIiVZ4NDa1TaZmZFQyNXWGczM1Q2dWRCZ4dnQ1VkRFh5UmQ0NGMyR1OIczZTVWZkNGSphGrcp8l7t4OZc1d5h2VJYodmisZShWlIsnuWYzlhN6R2VYlTMmUihGNDZ3VEKINCMWNEJDKGdkZWhUI2QzZnczI0SXaoVpZkN4RUeHdmZEU0dySVVDe3eHZ6iGYyZmhEaGVGq4iImHmYZjVUNDu5dHZUiqmIeJhjMmVsyYZldmRkdmZ3ZFR2ObiXh1VWZDZ5l2REQiJoeHeEQxJUSYYlZTQyJJZLiWY3VTY0NHZjRCY2QztmQjVXhjWWh1RmOIRjl0eWiWU0PIdmmJmFOLQiVlVGhhKKZmi4dlRCJGh2l5mDMlp0eGY1VDR3iHdpcyInl4d1NoYjR5mWiYhnRFd2VmRCZjOHeJd3nNZHqHmbiYN5eEyc6ZmIZqqYeHZ3hkiGZ6mryZl2R5uWZDI2VZeHuZmpiYQzanZ3NDM3JbmYqKm4hmmHgTRUI1ZpiKiHZHdDVIhDSEM0mYiYh4ZkVlRlVDREJDOph3aLdTM4ZDMyM0RklomIl4dkYZtlZSaseIV+iYiJeWcieWYzQRZkZlmoaHd2RDMjQjIhIzZFVKZkQmQzIzQjd1Q0Z4hDdkdEM0NFNlMzVVZFZEMiIkM0WLVUNTZmRDNJVDRnJGg0Z4ZmRGRFZWQzY3l3lnZEp0dUZCRqVrpmZGM3dnZDRjRWl0RHQxIzNmgzMhYjM1dlRCNDInh+uEV1MiSZZ2ZmY1Q4klY6dmZjIxFTjIRGZIdGZmY1eHVDFER5hEZkl1hki2a4ZEp0NXqMY0yFaohzS4aHMzZkZ3UzJGZ3REQ2Z2ZjZGVmNldmRnUjMzhnVlMzI2NEMjJTYzeoV3l3QiQjJYRSM5YzJmhkhDRUQyQ1ZmMiFndDJLQjRDhUNEN4YzWbllQiRIVHZSJUhlIZdTdUdkZKo5tWMiNHEnt3djZ2IjRDJBI2IlMlZnZSObZHOokneImGRGbKVlQklkNGZnRGiGdEVEJWZn7nlWepVkiqeGZSOYOYZUe7NEY3RGeb3rjpR4dUVGanN3q2ZEMn7oZ3dEdWe7umtGQ2diiLl3ZERIRCV2yXZodkmnhnZUVoe0NYUzl4ZkOHhrlGaDjvfIZDMjaERYhLiHRkMiRCQyfTZXZnZ4VlVMnbef2TSsuYZ2d2OWV2RFM3hERFu2ZHh0R4ZGeJY3dUhodqhiQjVXRlZ0d3UiRUlYZkhnZCNXeIdUIhEiS3VUVDm5d2ZGNXN2iHU0M6tYgzJWdkTOxkjbRIeciWV1i6aIuJdWZ2dplmdmduqIYjGHZnVyNFVSI1eHiGdkWJ1naIN5NkqYh2RJxkpnRmdodVRmZSNEZmZlRW25lmdneEU1dkZGRmRomMyrup7HlndldnyHi4UoebuKl3eLzXZVebtEWGqZqKqHe4ZndjMjRGZGIUbLuXZmRXVkaWRDZIY2eHeGZ3Z1NVMlZkVmYyaKNGd3VmM0WXVnZTM1R2dWlmZWRkZ1iXdjJIdUeHmZVXRVaImed0ZnU0JmRGaHdUpkNVZ4dEU3vEZnVpVod1emuHaGvFVEuIhkZJdZZDQ1ZkZWQiZnaHRHhjI1RZdlVWREdWYzR0RDVGd3ZkhnjbyZdkNEeXaFQkaHWoeWSFZmhlmGZkaXiIUZe7l4RkO3dsle7YuZl3plV5uDNmZ0U2R3eHq3eIhnUiVkWHdGcolnZWaHSZhjWKe0M2hmh3hEVodHds7oRCQ0i0iUJHd2ZZdGi2g1lXiFckSTJnmMu2a9xmcndzRmRDzGmal2dkQzRFRoSVRsqHV3aO1mdiUlVVZEUrp2i7pjU0ikZHdUNkV1VmQyMjJ2ckh0GGZ2R3VlIjREjLdntmMlmVdmZEMhNlZUeKZWRmRZeWZDETQ5iIdIZ0d4y4d0jex1dmmIRalkeplXcyZpdmaDa6g1Y0ZJl0Z1ZEkyE2V0NFdndERWd1ZFRlJ2ZFd2Rmd3S4ZmR0WYd1dmM0NEMjTti8gkdlREaERDRHlkTGiEmGh3SJmYuHVnSHSGZok1eWNXeUmplnMnY3eWRFZolmbMh2iHVKN5dUIyZ1M2abhzOrdIp1ZGashldDNFYps3dWZohEbdm4hpZDjulGRCR4dTTKuXmIloIpeJlji5hkJ7u6iId0SGqqhzQ3dmQsqZp2tjJkt5dkRoQ2l3u5l3VlRXZmU4mmZnaGubiHVENXhGQ1R4d2eHRnioZGh2e4RHemmIiXZCRnRZuYfMdnVIqamIu6eZZ2qHhoSWZYqrqYeHmoVm2LmYqZZnPMmWdDy4c3h4hDJKdslHhXd1WWd2Z3mH3KZ1VJZ2Zc2IZWZ1VGSYiGValWh5dqqVd2ZGZ3louEabmomodldEVYdlecm4q5jczKnuuZZGQ1O7mXeZeMqqeFMpfmYkaJeYZ0aaqGlVdnd4dId2doZWuYlmeGeHd5kzKMZphGiod2mJmKZDQ0V2ZJi3aXQyuai6mHa4eHRXyIuXZLvNuqmXZXeGRJnJiHNb2cu5uYi1aXiIiF6XdmScu7y5nJNXd3Q1qXc0aN2ZiGVVVDeXdUl4Z0M4iXdmraVmu1eIdWZ0RDmnZWZzInVpdodFd4Q1SYd0R0M3R5eahYe6qGc4ZkM3ljaZisx3q7hoaIhXRXh0lDJ6ZnqodkN3diMiRXdDO4ZWmnZXmLdkMmZ6RkZ0I1KYW3iHd1S4VnRkZTNGmFV2mZiHc0RTMTeGM2aGRVepqZinuXZ4u4ZFZ3Q3apq5iHaGd2pFNWaHdGl2iYeFZmRmQzRpiHZTI9y2hlhERZREY6qJZjNmdkQ2M4ZTVCNLmYd3h2dFhnY0RERZdnqId2ZFRGR4eYZmRDIju5iYmYeMyoZmaWYoZ5uYmZZoY1hEMzh2ZjM8qauZh4ZHZ1ZDNHUzQUeZmXeXY4d2YkITN0RUY4djU1U0RURUZVMzhBdkZDRmRlSId2dEMzNFd3ZERFV0RZeHhJqGW5d3VWV2hXaJhnhnaqd2ZDdld4dFdlzHZ1RldldlaEVkZHRDZmZEVkJmZkQzNUY0NUYzUkc3VjNGM2VDY0ZGYzM1YzM2NmZoZENGZmdVVmRUdkZFRFZmVkeFhoh2RZmHaWV2ZHl3d1t2Z3V4l7eKaWZUQDVHaYdGipaESHinRkQzM2MzEkd0aEQ1RoRERDVDIVUxJ4VkQzM4ZENENlZEhIh2FL23dGMidWRCNodnZkhnZkVkSHdmdKIzRnp4d3d3ZoRmuXR3Q5uHZ4Z1V2Z1Q0M2Rihn3IdDNGqJRjZGSSMjMyK7iEM0RFN2hDVmd3ZGU2h2M0Q0ljJmZHiWOGViNERTZSVENHl5dUQzRmVEQ0IkNEpjRnh4ZkVEh0RnVWNmYyd4t3dpdmZnEjNjIkNDKpVGaYYoYyd0SFSIidpzNWNIRJdUd3ZkMzJFMkZUJYiEI0hmhndGmpdjVZk3mJkqt3ZmdUYyMoljR0R2Z2ToiZeMlGQiqkZ1Qkd5y6h2i3iHl2eWV3ZUR4d1zHRt7NuDRnZjMmm3vsZrh7zIZ5dHZVaEeIdneGZXRlureHiGdkUydoZYhUM3Yjiol4lodEMzNoWXQzSDIpatm2d2lttlhedViSZTIpqWRmRjRodZdnVEMyJDQ5h3Y7mFZWV2RkOLuozbaDaJhsaJZkdmZ1Y4N3YiNUQ1Roh4eEaWM0Rmh3M0UyY+6JhnSJVFeaZEVGe1ZGaHl6xjUo6XZ2d8dmR6d1aIdqbM2Xd4eZNYuGY5fbt3NoWIh2dnRHZ4ZkVERTZmRFaFRJZEmZh1MyRkhHiWeGecd07NmMhlREUkR0aGSYVCdWNUW5eVSHN5RkNHaTIlR2u8ne/pZGRE63hmNM7phDbrdoVTM0d2m2NUZ7eGVXdoZmYzvHiHdXdFhVNFabuHWWZYiFd5iFhoZ4hCRnQlibczVENnZnhmeGm4d3hldWVViIeHj7eEeIiIh0RGdmiLmYd4yZiImYioipd2l3l5mHVkVDiIqXZ0Z2homHdFZkZnZ5mHZ2NUQnuItt2ERp16l2WJY0ZrpmZF3VhIh0f8h3ZzSJiMhId4d2l2YzN0R3VmZshjSW2HtmVUO+1HmGQyNJczMzNMhWSHdzZmYzQlRXZGVanHa5h2SXYiQ0eGU0ZlMzNWZVdiKWvGR3Rkp2e8hkVkRmZWQTRJh3uYdVZ3dTJVN6VXZ2eJh2eEuHmbk2NHc8uZmHZkSDNHZURHQ0Nkney4h0ZERpvYZWdEQzUrh3Z4hkaLJZZq5kmnhmZmy2QjaEd4dlZ3pTZkZlRWilepukc3ZmZ3u2f87YdneZiGY3d4hoZ4dTM57piZiIZUJ1V53JlmRmiWiIirzIiYd2apvKl1RDYmY3l2R2SIZGmbuah2ZmRGhGeGV3lGeNeoiX11RUR5l3VnQlp1iZdkM0WGQzmGabZ5Z6hmVGRiJnd4hGVGaJaYmIhWQ1hGiHdnNmiUNZt3Y2Q3VVd37syaiXe4mWqZlCJJu3zL+3VGyudrdna2NERJl3itdqNrmGh0Q1hkZmV3Z5i6vIdndzI0VWvel6hmhDdEiZd0UkV4aIR2zYmohFI4e8cpvdmYdnaIMmg0RnhGhoiqi775l4RDdEllQjrbmZmGaJdFNFjfzedlWpaJeIadh0V5l2V2WpWHiHd2e5h2U0JEV4QUZZdImndHd0ZUQxjJhlU2KFWauJh2cyZWZUmzRsRliJh6dnZkWnR2h6VWZLaWnNY0RiZGZmZWaSeYhoZ2lklSZ0ZllkZEeYZVmHQyYmZkdXzGRlU7RWebh0Z1Tuib2ploZ552VGtoZDhGhUdkQ2UxJGZkiph2RkImR4WkR2JRQqp4U95DVDZTJodiEySVNUWZ6lZDRYi5ZEZIJYt2UxJEMzLbtXdiJGZUU0IiNHUSZ3dmYhEzNLY0dmM3NhETVjVCFDhWc1N5Z3l2M2ZlWHNEZJlTJmd0YzZ3dWVkI2I2d3aZt4hlRmZmeIZHdFQ2ZSWGQkYnZ2ImMiIiRkQoU0ZmYog0RWYTMnZzRXdmVUh2ZUZFVVMjZ2Voi5dkemRFeIhiNmiIhzaWd0Q2aYm5eHdnbId2RKhndVlWl5hmiHuYhmhpaIZoiImHZkV2hodFNkJ5lSVIh3dWRpUkdjJGaWdmO7mHQzOEM0cyJjFiEmWYl4h0M0dCIWiXIkMjGJeIlVMiZEQkQldGIjiXuGYzFDVDJzMxMySDR5hlYjRXhGdmN3I0YjunZ2ZGZnSGRUNHUiFlR5dmVEKcdjQzRjWGdTJJl2ZkIneWZ1QzQ1ZjaWmXZ1SId1ZmVGYzI2R7rIV2Rol2h2RGZHdod8mLeGzurJuncyNGSHR4mIZ0RHckyWNt1Eh0F6qIZjZCgjUmWIQ2aUaYh2ZRFGZEQmh2ZkNGdCS3dEZIhFQSh0ZSM2hjZ2hmJ4lpdDeGQ0QphWWXd2MWqXZ3RYZmZjNmmodzFJLJdnVnZoMzZniHYiNmmYinMlQxGJKZqGQyMmi2ZDYzIjI1VbhVRTNUh0RXNGQzN1Q4d2Q0MUmHZFMzIShkVDt2Y1OGQyRTMzQyVkMyiGVWiHd0MiNmMiTWZDeVhkaHZ2cydGRFeHcxVJQ2ModUYyWHRjF1RDM0gjZGZ0JDJGVCIWRphGMyMlYjQiNnMxR2QmdENkR3lCIkRENDVTiZZnM2dTUzhIaEVGaKZFIyNGRkQTRnh4dUMjQiREY3ZkQzN9ZiRENTJDISOUV3UkIjkzIzREI0QiM0dlM2YkIkjJcyEjJ2UmdjQihXaCYzUyZzRGRCSGQkZEMkRDUyRFa5h0d3ZDVmQ1dWUyI3Ynl3c0NmZplEJyFhSEIkVBElMid2Z0dFQ0JodjUTNyMTVmYyNDQid2NiJDZ2VCESZ0NEh4V2QiZYQ0Z0MiMxNDeJd2ZHMyImZmNCVlQkMzdzeHYjEyZkMzV1ScRWSHVcRpbIQ5hERIY0I3RSMxRGdCITVWZGRURDdEIURCUzElxkNblmNDUyE1M1UyRDJ5hCRENDdDOahnI3RjNGdFJHZUNRRWREZ2ZFMyaERHdEM4yYfueGl3ZDeGYndldXd4d1I6mWRjJlN6RTIjNndFOIhnZUZiVmYjNnZkIlNkiJdCiFJDMhjIR0JmZXaIdFKUYiSbc3KdViNHVEIzNkIjI3hrpiYjONdENEdHdDQ2RlUnchRCM7lnREI2VWSHWFZTVCUiNnZ0SJhiIkOJxlSDNGeFZGREZHf/e7vCZHzbd1U0dzZEM0M5qGZnY1dnMjdFRkREMyhHQ3eBMjVkZlaGRkaGVTNEdURFaHRDN2ZCOGdjaJxzRUOZl0REVHmHd3c1RCFWQiaZljaWYydTmHZmEjJnV2ZXd5lUh3lVRDNlZ5h3hCVkZKimZWVDNmVmd3d0VlN2eGZXh2JWe6eElnh6hkU0aYZnd0M0ZUOIlmaEN3d2ZoiHZspjNFeIZmUhNWZpd2V4dCK1dXl2ZXhniHhDNUVXd1NGda2KlYl2QmQkdlhmaFRFRJZalHRlRXYldlNTInVnZ2REiHqXUzRoU0ISdmdmeZZEiYhkN2Z4QjNVWJkzV2ZiuWNEV0ITZERqfe24RoZ2ZEMoeEhUZERkQmR4lkVGRkJGRGN3ZoJzZHRCMxZDI0FXZ4ZkJGiWUlU9pndmOLdndjJWY1Rmt2YXZ3VDimZol5lm3YZEeHl5VmhnRHeGd4VmY2ZGx4W3RlRHY3m9t4ZGZWYyVGZEQ0Nmhkh5R3NGQTZUMiOFIiNDREdoNSMiNEI5wyhCR2VEZlN0REZmREZEikMzMUOIaFZkJ4ZoZjJkY3zNeXZHY3dWUzRlVGRHVGRBMmZEJnmWYyEyNUJjRGdmczRHczd3QzNkMyNWZVZDIllTRER2NjRHhFVENCJERmeGdjEiQiR1N0MyFHN2aHd3mftjRjQkQ0IjIjiHa0NlaGaEZDJHmYjsZmd0V2VjZEMxR1dzdEZEZEOMZkllVDd0MzZWVpV4MkRqREZ7t3SMtmVDRzNpZp2GOkc0MyWIlGZTbOlzNFNHVmRohlVEVGFId0ZoaGRGR2RmZpZCEVaVY6q3Uoh0NHdzI1RWtkd2ZDRpg5d2ZVURFERGaEISPnM0ZSRIM2d3JXl0MRFlNEZEh5ZUZxqoiHVDNEVWREeaZmVEeatmNGdDN0ZamIdUhyI2d1ImiEeXZUqYZNt1ZTuGIUSGZIZmuWVkQ2dbpVQ2VFFEg3mGRDQzMmREZSM0RJY1hmZFRiViRVRjRVOXZTllZWSDRyRlZ2Q0aXQ0Z0VjVFhhR2Z2VDWFZ4tXQyabtUiHhniJpWZmYyIjNkdDOIc0MkMmYzdiIiJlRpqadGM0RkMxNDR2I3yGR3ZEZDZ0VmZDQ0V0Q4l3ZZiWaWlmVWZUR1NlSHdYiWU0llRBZnQ8uGRTU0hnNEVYZ4iJeIR3ZFZFVkNEhmh2MjaZh3U1U0ZUVU2lYzNGRFWVZkRmVVQyMzZ0zodGZ0aGYkViI1ZERiJFU2MnWZdjI1dD/sh+d0RnQ2Z2YiWJVVRERDZER2TNh4dTM3dEVYZURiJ1RIiHRieWdmZFZoe9mUJFRDVSN5ZVhoZGhmZFRDIlQyN5W4ZFMniEQ0Z2ckWIaHiIZlVCeoR4h4l3R3dGd3hlVEV4Zny5qIqJh0WUVlR0M2OMuqmZuHd67JVjNWKCzUupqZqHeYmnh1VHZ3RFnZqId8hjNmQiMoZ2Q0a5iHZnmWQmhDOLh1QyImVUREmFRlRWNZhneGdWZlYzNlUiE0ZHioeIdlNFZ1ZNp0U3dkNnnImWMzSMZ3ZHhodGmId5hENEjJhFOHWWZkN1VogjlkmXZERCSoZkdmNFQ0J5iHQzVnZ3VYdzZHQzV3eFZzRrqXeHd1ZlZDiZdkZRN4ipiIeHhnd3mYZ3LGI7uqmGh4h3ipiYaIgkQzS7mYiHiId2iYlIdiRTaYmHd4mXV2SKh3ZEJFepd5dmeGVEibh2Vlm+aXdoaVZURlXJiIhmQ5mniId1M0NEaamZlkeJh4loh2VENnfdSZm4eZiGd4p2eEeWWMqsqYlnS3iZdVVVNFSZbLiWZ1aIdod1QiV3ZTR5d3h2Z4h2d2hoZldTSHvZRTSId4hWRWZWaEV4hldGR5mId4Z1VUp4ZGhmaHIYy5qXlodkR3R7p1ZEVGiZqZmYREVJp4dGQiQ2d5qHeBNYKWSIZkSIZGQphVZVNCeGVmZlRTIjMjmHRENXq3hGdmZ1REVKdnNFZESFSHhSN3RkOHZkQ2SXRFIjZEiXh3ZGdEUkImdTNTZ1ibmFZFRmQ0ZFQkVnaWuphmS5dkNUdWaLd3dFiIhmRCiGQjRmZERmU3iXZlM3VXdDzIZVZ1Rnh4ZFNGl4dmaZeHeIRHh3djI2l6eIeKipiIeHd2ZUJETaeGXouYiId2ZmNEJBSGdjZnZt53VmRWVDUyJ3ZnRENpdESJdGU0lEJTiCMyOHZEO4VmNVdkIzSXNEIzNGRWd0ZWRDQ3ZDNCVDQ0SZd3ZENYVnVUQzQ1ZHp6hnV4ZFZ5ZHdERGhWmZhlQ0ZDVDiWRTIkZoiYdTRGQ0M1ZhRkInQ2h3Z1Qla0Q0RGVTtndUV3VEKGV2RGZ0VFYzmIlnZHd3dmRmVVlERnhlNnQyNEiXh3dEVkd0d3hnhDRHlsuHZmRmdluGQ3kiR1e4lVQkaZVWeFNjVVQjUjRnM2NDRTNXJkZWR3QzVlZ1ZUmGd2JIaGR4ZkQyMrdENVp3aGhmdnloZERZdkQzNGQiZVZll2R1qcuGWJYzJGRFNCSIeIVopUhENbxnNENnQzNkeJlmRDUyKJhEZsaIQiNJl0NoIzVjNFR1NEaMqoiIQ1MneEMiJXg2m3dmdmRXRHV8Z0ZnhDiJuJYkZZZ1JliIdlZ4Y7t2ZnislUNM25uFWJlFeod2TezNZEfYpoZEU0eomGVEaHfKu2ZzqGQ0RWdZZ4iXbaQ43GZ2ZEiWZIYzVEUzQzEzeXhUNHhkNGpiZDNTjpm4hUV0mHdkU0YhVmRpq712ZXYzRnR1RDSXRmRFiXeHdmRih1hqd2REZ3hnyHNEYjZ0EzEjabZph2dUlXiIh4eZe2g0ZldkWFWJmZhmdkR3Z0RDdyNmN3S4hneXd2h4VGyUUkWUY0tneHm4m727ZmdldoeFRBiYfXiZl4RUNldXVGZDeHeWiYZ8ZEQzPIZmVVRXdER5dlhTZkN2WpVUJ4hmdmhERCmXhShmdHZEVpxjRonIU4hmXYd0ZWdUNHZXRnxIlEd3h2dld0qJh2ZUVTJEZjZ2RmRGZmIniEZJgmZFZCN4RCSEZnRDVEQyNWZENHNCZniGh3dWRCJThkdzNEU0RImWRmJClmU0IoyjVzM2R2ZUIkRFRFNCVCNCY3dTaVRGczRmmHiJmHhXM0NkRjQzVSI0V1hqiHQjNTNHe0Q2WIZjOImIuYY2ImRERkciRDI1dWdDdGVDS5Z1NcpmRDNnYoU2VXNDtollZDZ4NURjd1ZmdEd2RnRGFjJTRHQkWIZmaqY3ZDdjSaZ3ISaWY4NERWh0aGZmd0Zmd4eIV2MjVmeEVnR9eGQWRjV2dmdURVaENUZjIzVkRmZ0hoZnunkmdSdkRGR3iKdohXxoYmRpqGh2ZjM5hld5dWY2ZmW86FeHq5iIfKeFdkMzNry2d8uce3N3lkdEREc0i4MzNDV2VURTeHVqd4d2dlM2dVJKdnSJjthERnd3aGNYhVSGiFVmuGaXd5N1d0R2V2ZmU5pFdEaIV2S5dkuIiXnXZ1fJyYhldmNURGWIN6tYh4hmdnaENUJWVkQ3V0hkY3dkM0ZER6l3aHRlY0QyN3aDR4d0V3eZrImpl2mquXSJmJuouWfdZ4I3h2aGY3dni1Z2Znd5modzZsmHNXhleJWbSYmImYZDRTVEWFaWRSM2i6iYeEQ3doubuJZEh1iKeJh7dUJIdmW7/4yomWhriJeJlrd3nTiJlUNYdmeHeIaJhkWIvsa2Z3dleYjOiHy3VqhWZ5dHZ6lGd3dmQ3lml7qYRXJ0V3dmVGZYu8uGqnI1hyuJt3R2fKmpuIZYd3ZkdlI1nndGh4l2ZXhmZ4hlRN26h5mpmJZmqJdkNWfKiJZFasqWdpiXVWuDmYmGd5mYiFaquHVXZ4uYdqenaJdGVaqYdcZIq52HZFZnRDRkaLZtZ2eWd4hFdWZEZFSHZjOIQ3eFRIimRmd1SXQkrYRIhWRBd4inqESHiEQzOWdmZEiJa3ZzWZd2J4e0h4RkOYd7lUeIhDKIdHqUImnJqnmJqHdUFnhHiGQ0aHY4qHd1RVU2V2h2WYiHqWQjdkZERmdmZFZ1eIh5mmZUSKialGdHdHVXpWuZY5iXhmlHd4dFd1h3y4mJnberxXdpc2RYZFStl4h2dpZDiVZ2ZKiIqZmHRld0a4dmeGVEKLaYg0iVR3ZoZ2ZlVXh8qIp2dWRkVnhZyGdDJoVnWIdkhiFohqmGZmfcZHiHZmVEOnacqZd2dGlUmoeYmHhzu7qYmZVEVpd2Zod4hmfNmHd2ZGZUinh4d2VFmKWZhkR1Y0iJh4mGVESah2ZmVjVIiUVHqXd3Yol4iGZ3ZWNmZEdkvJeGuIlGVkV2V3NERVRnRml4dkSbZzRjREi+ZneJysWkVGZFZGZmZVRENEdkMzV0MzmHuWVDUmMoRER4Z3eCanh3dmuHY4ZWM3ZnZzeXVEI0RFa6ZkZ3ZYdod2doQzM2VmZkS6ljqHZneIQ0JGbJhkRohpdndIdkU0RjR6l3hUeFOndYaDNjNFhryGZ1QyR3aWZHeXREdmeVp4dkO5eHMyJCVTeWdpeYd1RENX3+aHeEV3Z5iXaXh2hFmIQiV3VERSiGiWdlRFNzYzRoRjJFRlNmZkU2U0vIm3U1NjI1VENDVFVUNndGRDZUdERDNmREVGI5hmZkRUNEUkQiRTM0U6l4V2cziGREZEZkQ0I4iYiHZ3mGdVZzRDnod1d4iEp5h3dGlkdzRDM7l0R4ZkQ0OGd0dIuHUySHQ2ZERCKat1NndDRUQ0ZkiCY0VWaFdlM0RmQiNEdEZDVmVXZmREVoNkM0NWZlZ0NGVUiHZ0RnU0Z2hmdXVGZ3cnc0ZodDNjGGRmZ0R1MkJnMzYjU0NTRDRjNkJVMyEjJViXZ4ZkYzSFIzVkRGQ3ZCJWZDMiN2MzVWREOHZUZER3M5xodIRlR1JXl3Z0RERWqohomWNEVme5eIiGQ3a5eoaJpmp0N1NZWJhoNHdGmWmXZlmWZlOGaIdlNGZEmGeGMzNndTFpdjN5dkNnZEMTQjOUlqp2R4bMRIZmQjNmUyIkNYZFZndliHdEjLZ1YyNldIaGZ2NnZUNjNEbKiKZn3Jtld1ZkRDRVaYRERFQ1Rqx2ZkQyVohEZlVnIkZUMidkNlQldkV3c2V4hmiGZDRVUkdkRoRVKYZEd2ZFQ0JEM3ZXZ3Q2WHpWdXZneGVDRFRqlmZHqGaGV2QyVkJ3lEfXRERnhnUkQ0ZTVkmEV3hmZ2Z3ZjJDNFdmS1eGIiM2eHd4uHRmM3h2dmdDaVZ2a6aJmHS4l1ZWdmqZmHh2d2Z3eEZnZ0RjRmmXmHmXeP+7mbd6mHe5y5mIqnh3RzeZh3RkZ1q5iIZ2i3ozNGZmRESEfLh3ZmZYaEiqvHZ6hmNpMzdERGe1IoZCRSRDQmczNGRGVWQ0Q2JmR6lVu5mIiXlUSbx0RlqWl2ZGVLld1Eg0PHRnZmRFZWZEMUZnnuuXiHZodYiHV3hnaXU9xUdUQ3iHeoiZNUMkZmZ2REaXd4driXeHdkd3ZkZWVUZ3eIU1iHiFmHhlVVe7uoiXiJh4p2VGhWZGy5ZTmbyIaal51EZ1VFSdvZqFqViImnl3iVZ2Y1Z5lnIxK3iJZny1aFU0Q2lphe3WQmQURERIVSRFZkVDdVd1RFh1RDKV3HWGZUZENGRZiGVoqclLdGmLE2ZmVHh4eIV3lndmZGRDRoV0J6mHeGU2hmeGZUeYZkMhRGZkIjd2ZGMzNrhGQ1dkNDEldkZDJTNXYlI2Z2ZlMlZUhyZGY0Q1iGUzN5g1Q2Z1d0RjI2RHdGRWZkaIhok3tUdndrhu7YdIaHm3ZTVDYzRGdyRGeHmLmKdUNGdTOJSaNCV4iYeJa8x865m9y9ZzyHeHqHdVN2eIJU3Yiet5mLiYZGNlRkq7qalnWMaYd63ax2ZLd7qpZod4y3R3dDVWRDS4mXfLenmbeWRFM1Zoh5iYvunOx6mG7nhmeHiLe7hlZGd0dmU0VndndYlmaFZla4mFaGdmRlaHh4lURmYzRYdna72VWMyEVlMoZcyYq9tLhmdmZpaGQ2aHM4iIdmVmd1pnmIQzNEY0lnZWZWRkaHV0RovsaDQyl1a4ZmVoZVRTQ4qIm2RjS3V2aGZ3q3gzYyQkJnZGQzVpdGJoJWYziXlmRkeFUzWpvWNnSFMompd4zLQ0ZshkaGRmOLmWRjZWlouZiGd3RjNXh4Zal4dma2d3aGZVRnlmZESHZnZYh4ZVZ1lnZ0VjKLlWaJlmhnqXiGZ3hmVGmFZGqIZUSZiIZ1NLZYilRDV4iZZYu4uYeZiHiXfGVoiHQz3IeJdJl5hnWJh1YzN3ZFRVias3eHeGZiIiFHdjQ0apd2THdmQjM0FJh0Q2Z6lURWdoRRMyM3ZENDZIVCJJh3VlNDGMtmQ0MzOlUzJJh1VjNJ2HQzOJSHVmWIhEZHOLiXdiNmU0d3uIhzVUq5d3ZWNHdWqmVERIQ3SrtmOLNGQzZ3d3dnVmQjOHdmRkQimIiGiIZnREhnZmR2ebu5mYuohFeN1jdmd4k3bJuZmImJh2iIh2dkZEzMqZmomJlq54VUdEMzQsu4mqiJh0iYd2REWIY8mod4d3ZVh3ZkNnhkQiN3mHiFVHc1IzOZpmY1RFUoZWdDIjMyRmeIdUQ0V0RUZjJHUzWKiXdnZFRGNFNZh3QznImJdnd2ZzNGY7uYYzy5d2mJVHhDRmRUiEQzK4ZIeIRJdmZ2dYdEZURYd4Z2NIl3dWZnRjN7s2VWNCMrmWh5NYlDmZhmRUQyMheJmGuFIomap2ZDMyJESXeFSJEmTZiIdkI1RFF4iHtkM7qZmHY0RkSpZmRJlmREmIeEREM2QhQ3OJhkQ4dGWYRkIkRBIzQ6hmYzSXNERUNFRDWHdGeGZkUyl0dENjIzNJl7eJeEhUM1MmYzySM4i4iIhnh0RWu5ZodDQiiIhIiFQkVjM1Y2QkQSO1dodoQzJ0NSR5YkRoaGdDMmRmREQyM3iYZ2d0RFRkZ2ZWNFNkR4Z3ZWdFRnmHdmM0VEJkaWhUZ2aJdYhmZDRUV1IVVWh8hpmHZmRDYzNDRVM0MzRmVmJWVTVEY1RCMzRzQzMiJDRnQyNDNUU2RmY0YxNFVjVDREM0MnNHZUNFQkMzRkZjJDRlZmaYZDJ0REeHiGh1eJiYRrd0NGZCI3h0aHRlmXS8ZURmdjI1RTNmNolyd1ZTOER1QSdWETKIdERmVBFGYzMzVkMyIidkqIQzIlVWRESHhXVGY1ZJl3Y0RXQzZmVXy3ZjZlQSRkNkRDI2NmZphkdWdmU0i2YziWY4loQjI2uFVSMyJBFLZjEyIUNqQkREUyVnkzMhMyJSFUJDhWMjRDNyZDIiY1ZUM0ZDMyV0SEIkNUZWhEZTRkNDE3dSM7g0NmhXZmVoNIczI3dWxEMjZ3u0QzNDJCNpiIdUNiRGjEd2InVncyKsYiIhNDRUMxJ2ISREYyQjQiESgkMjN7ZkQ0MmRjdkJHJCZ3UjYiJ3Z2RUKbRzRSMkh2V2YxLJZmhlM1tkWHZoRiRGM1U3Z0QkdUZEiYh1N3uutFdlZjJXhUdmZlU1uDNHV3dVhUR1UleGZ2WzIyRmZ4M3R1QkpEM2eYYzRIiUREykJlVEQiN3V3Vr2JZ3RjRFZkVkNDWURmWudjV5lzNJd2VTRDRriHdnOFZGNERXjbYzqWRURkRnZlVnY2ZkQ2aWI1YSZSRCdzaENERGZXZTTJhkU2V4dkVEMxJFVmM0d0Vzi5REZmI5mYiIh3tmZ3JEU0NDZESXd2Z2dnRlYlKMRnczREeId2UlRDMxaFMihUQmd0VDQkdkMkZ0NDJkRDISMziaQkhhNTRDRjVSIjSIVlRGXZdDZHZmREU4mYeTeZd2VYh2dlN1ZnqomndmbbMpmIlWRnRFWYmIiIRSjZhkiURmRUVoiGhbVHVnZmiIMkRkR4d2ZmZpJTRDMhN2NmZ5lmZ3ZDWWVTMiVhm3RXiGZWY3iWZntpdEE2hHh3Z1eENVZ0dnQxI1VTZmUyN3h3WH7lZ2RiR3R2Y0lCeGdohGYzRDd2d6ZENL2GRId1RniGxHhmmUR1RmmGp1ZENGYzRIlsz9VnpGpDhplZZkaHREmdl2RDRGJlM0mWZnWVdmQ0dzi+2mVFh4Zkt3nNRDNYW5V1VSOHZESah2Q4bLh7d1Q0JUVURlm4s0NVNXd2VEITZDI2lVRlYiJGVTNzVGRFVTNnaIRkWDdlEjdENESGQzI0Q1MmdlZ4hGRENmUiRbx3hkOrhumEl2jIbsx3ZMRGt0RCpyM0Ujd5lpl2RFcyRkQ3diJpRURkmVNGU2lmYyQ3YTRDRFU4hmRHZnRTNFZ2QjWGR0h0RURpUyxlRnYmWHRnNHdTRTJmhnRHY0anyXaZq8dVOHSaV2VDZtyRU0tleGFJ6UNkIydGZ3NG5UIiJDZXVGMzYzVmZTdUhUQ3h0QiIkY4hmRDRXZjVWVUMmeDSIZmVmYzR2VFVDREqEZXdURnVCQiiXRXpWMmd3dzIlEkd2dEzLxHpjJoVCQzJVVHuGhkSXZk4TWEUyR2dTR0ZEQ0RGY0RTZCJGZDV3Z1RIMTeEd4eEZnZ1WahzM1eHVWl2mLlUNIZFVnZrZMx4hmVFVoNEIiRTOMy8l5p3NDh5ZmZGa6iIaHSJiHY1hndVZlerh2aIZmZlZVZ1QyN2MyiJZ4aKdmZEiERDR2RWREZ4aJeYZ3iImJZmZ3dmd3aXdmYzeHdph4dmdmeYqYeIeEJYmZuIeJVIh3ZneYdWh3iXZ6q4U3mZm5eIdkZlqXd3meyYmXVompZGiKq3WGd3eLh0eHdmM0q2eKiJdkZmqJl5l2ZZuXdodmScmKmYhkeHN3Z3RFiHZjWcqYd3l2YzN0hWZ0cyOMqJiZqUt2aP/odsaWaYqKmpmF66h2RERmQ2mGmJmIiEQxh2RER2VYh4eKhomGd3h3d2yol3lYdnd2hERLh3hjVTRUZDd5h3MzNJu5d2VFZ2ZiSJlnYzu7hmhmZEZkRDU3dkNjhlRXR0RHh0YzJnZlYyNGZ2VUZmZmQzZ1RjIhIzY3dERDRCEjh3RXo1Q8qtzmRkZDJEcndlRENlNnYyJEY8lEImZlMiJ5hohYV3QzNEM2djMkZmaHVBQ2ZDZiMldlN1Ud7uiEcUUkd1RXZmd3Mgd2ZFeXRHdyR3Q3VIeEeXh03FR5aHe9uNp1MSR3hWcyaZh2Q0Nmt3UyVlVmYyeZmGQ2g1d4NjNHZjRGQjrGRDJ4h2VESDVFYiJohFQzjmR2hOt0WHZDISedZUSXZkMTyoeIMyJMZkMjN3UyJCi4uVNYlYhjMziXZmVkaGRXJXZWZUOGToREZMe5hlZHncp8dlQyRCVnZGZkIiiGViMxZ0QkcjdmMzhmh3dSQ0Z2MkR1REZjJoeGdCISZ4ZDJjNnVBRGl2VkRCJUMSIzNGZ0VEZWlkIiQ1U2NCVFMmVDSHc0NDRSIhZzSGMjVDm3djRGZkMxIWliOnQXyGZzV4VEMmECM4eIQkZ2UhN0NGUzIjJkVDEph2QyJXVlMxMSMTdUMSeGQmZHRzIhIhMkRGozdlQiKWZTQSIjaqeEMihkRHRJVGIjU0QTeGMiiGQyN4REInRCJJdkIyZ3M0JIdkNWQyAYp1JUdBMRV3dlRpQTFIiGd5beZXaId2YxIiFod1QSNEUDiId1UzIyNJd1MyNGZDNZd1QzITMzZ3cxNoZCNGhmdSIRJod2UkOIZiNDZEYUMWZCJINEiIdCMhGHNCIiIkdkV5l2VDI0N0EhQ1IWdEQ0J2VCIzcyJnMzMWhElyIRdiIhZTZTYyEphCdjJEMzQjMRV3YzRoQ2dzERIkMjU3ZnZDiIZFdlIhEhQjMhZnNWKGZYc0IkIRIzI1VGY0l2d2VEMlIRMiE3ZkMkd2dmQhE1I0MhN2dmM3Z1ZmZUJEZTNDV4ZDRWOHVnZjZlQ0Ijd5lUNiJ5d2Z2RGVkRjOIdWNBJ4hlZUZSV2RDRZZGRld4VGczIzIyIxM1ZmZCNlZUMzJGUyIil2VkUiNWdjUjIjQiISV1VDQhI2diNjIyMTIiM5ZDRTRoQyIiEjIiMiWkVlQzEWdUQzNSJDMyRHZ0QiE7ZSUyFTNDIUI3ZDMSEndzIhFGQRIRNWZkIgA2d0ITMiEkQSEmZDMiEmRGQzIzUhNEMiczESNjJDRBZmMxMTMnYyMkI1YydDFEQhUTRYVUMTNUJGVTIzMiEyJGZkQjQ2Q0MUMkIhIjMkRzIxJSIjJCMyEhQjMSRDJCEyEjMxMjQmhDN2MhIjMzRSJmMhEUKUMxIiNCRCN0IzIzIhIlZDQiNCKUI0QjIiMhRUNjFFIRJGYTIRQhEhFhIUQRISZnUyJGIjERAkMRIjQSIyVBZEIhEBAEQhEQIlIyMSMyJDIRASEyIRETQ1NBEhdDQyMTE0Z1QkNCI2RHZlMRNERCI0RTRTNmY0Q2U0ERRDRUQ2Zm2XdiaThiMjNEdjFCYiqGRFMkRCMiM2YyEUMmmGZGhEMiQyMlZTMkMkVmR3ZEMiEjEzF3MRIzJDQ3c0Qju3QjVGMiQzQiEWeFZCEkQiVVZSETVmVCNCR2RHQRAiRCUzdjE0ZEM1h0VCM0MjMhMzWGRWZEIzNUIoYyMxIzNREVVmQ0NiETMzc0MzRCeERFRlQ0RDMyRTJEFGUZhjQkQylEKEVDIyIil2ZFYziYYxFiNVZjMSI2NnZkhXUlhjMjZINDZBEph3ZFMyJkIjZlMhNDQka5RmQps3dVZFZEYyRXZjYzE2RXdUV2ZURCNHdlQmQiSFQyXbZFQzNnRSJCRmNERCEiVVRTmWiDMpMlMxM7mJWGNHQ2YzRBZENEQSzCMRVoQzMzQTMyFDMhFURUNHdlVUMSM1RDIREkREEjEDZUNGNEQ0REYUZUI0iHdFRGRDRFV3RENXlCaYZkVFmGdUZlqNhrZbiHY0dXMohEQ2NXNkNjiGM2ZGZpuYVEE0UyM3hmVkNjU3Z4NEJERjaXd0RkmDIbqRITM2RESGdld0e2ZhnLgjVUVFI2RzOERFWEI0VEZmdkRUVlIiI4l5dkIxNVRTaGQxIVQSe0QURLtkeXZERBIkMjMyNYQiM3ITJ4skVDdSiDQiIUQkIRFEITNTZEVBJCMSIxEjMjNEIzZjR1ZjIzV2MzJGRCJVMzR3N2ZFVlMzN4dURCJDVDRmtUZ0dTKHmDMyMjMSQzVlMSEyNIWEREljNkVSIjRHdpZEVZh3URbHVUiVRkIyMSI3dndSaLZSM2hzZ4VYlDhlJDN3RDMzI4cyNEJWZpQzR2dDOHF3ZmMzJSQ0ZCNUdEQ3QREzTWESSZY0J3ZTEiNCIiFHRDRDN0hoEhdkIzEmEBEWZhRDJKNCE3REJEMRNRIjI2dUImZTRlYyMhFGRVQ0NBQ0M1eHZFE3hEuldzM5dGRDQhEyRzMSM0UzNmNVNEI0Y3MxaHVDZGhzNmQ0Z0NXUThVZCMzIzIWkyIyRyJGNDe0RCNCNoVTJUNCRVIzMyNEU0NkIxIjRDQzUkNmVkQ2JmczIUOUUzISeHZ1VkRlNFa3EkNIRUV2d0Z3RDNFV2Ukh1V2hmZlV2Y0RjhlZUeGNndlZmZEM0QkZUZmh3ZHRmRERGl3aGaHZHiJa3RlREVVRCZlRHZWZoh1ZGVVUyNUiFNEaVMmmWZGdmNWZEbaiHt2ZVZzVYZlRDWXJHmoZVdmQSNDQ1VElERmaVQzmEIiMURDM1EiE1plVEdldEFu15RGNDEZljI4hZVFIhJFk0RVN2VkRGhWRGcql1dkaVSLlzM1Z2e6p8dodnaMZmRTI0FmZ4fJhmh3RGg0Y0ZBMkVGSJd6eJg2VWWGQxEAJUWGQkZ2ZodkmGZHu3ZkdTQppUNIdTR3dDIleJZnEzQRZkhGRoVGZVeZhkMlQ2IjVEQ7hDSWOJiEZkRkUWZmUodESYJFiIdnQiN4c0UyV5Y0drtkJGZmREhDQiV1djIimVM2Zmt0RDIoZkZUNWZDJIdkR1dVMohEWHI3ZTKId2dmZWMyZVI2KJZEJXSKl4ZmMyM1QyRXcyR3mZh3aGRGNiW5WHVCFFa5h5dWd0EzJId4VjIxJHeJVEMjIhRleHdDIiZTSodnhjMmZGZ2d2ZEMzE2ZmYzVnZEiHdmZDRENBJndmNmhCVJl3eGZmZiNUIhGXdCO5d4dThlZ4RlRmIleYmXVEQzQyZTVDREJWVGZ0VSIpx2NDYUMyQoREOHYyNERkMzNnMxUylkIhKpUlZ3ZXRCIkNnZzMjVkMjiIhYhjJRc5eEh23kVpmZl3RkREQ7tnZlRkMzOImJU0ZlVIhzMyMlYhG7Z1RFZ0NGhUZiNjdEF4djMmdEI4dDIkZWQ0M2MiMiZjIlhjEUVWN1VDJEQzRUMkQTEoRndDZ2NZRERCNDd0Ind3p1NXR1UTRCMzUzR3dWNCIypjUzNDJCMimXZ2ZkMiUyIjYiIjM3h0I2QyIjMiE3RCJ0iEMiEjKGMhREQyRSI2InYjMjREQzJTImMidnZHRDR8lkNDMlY0RIp3dEZEF4ZFRFZGZDVZdoU3NTMRE0IjQyEzNDmWZ3dWMhISNUIjIUIyVlUzZmVDIRFENTISMkdVVBJoVEMmIkRENDM3dlMTKWdlVDZUVGZDRSNjIhJ4d0RFREQkNUiBQyEjREUzZGZmU2Z0VTRDIyMmUzMzN2RCMyRYNLRUM2MzM1ZWUyMkQSlREnQiIiRDIyMjJFMkMjaIU0RDQiFkMiFDNkYhOVRERDMiM0IyQzNFM2mYVXZEYzNDV2UiRCY0mGZ1NFNDZ1MTQzM0QheYdlRkIjNDJCRCMkQSJnVjMzQjITEhJDQzJCJ2RDIjQhESIkRmNGRDETQjEUVCQyVmZENDdkQ1MjRFZ0ZEMkNGYzUzMzM0QjM1dFRkNTRndEYzI2NGQ2UyMYZTRERCIzQzYiFDQhIyMyNDQzIjYkUjImNEMiIkMzQiIiRCE0IlYjEiIUYzIjIyJnIjMyJmZDMxEiMyIlQjRBJGhmh0NDMiEiNWQiMkJGl4mHdkM3ZBESIgIjJUZodmZnNFIxNFMBMiMxIiVoQ0RGNiIxRBNWQ1MiETJ2dUM0RCIRF2QSJ2ITIjRCIzh2UhE3dUaFMiRzR0N3d2d1NJiGN2UiRnhCQ0mEZoZ2M1VSJCczNDNYiGZkN0h1IkNTISIiM8M2M2SUMiKHFEEkQjNjI0ZTh0QkJERSIkdTMkQzNCRHQzNGRiIiRlRChjJEQ0Q0JlRCQhJGN4ZEMkNEZzZjVDKWIldmQUU3ZzRFIzhrZEV2dDMzRCImdovWd1RTMSd2Q2ZVNCVml1ZVRDE2JCZTOGZURDdEU3Z1QQhUMimHWJZlU2VWdVZ5lWQzh2ZDVESHhFYWRDRphURni5VDM2NjZVd0aHhWNGZrZmqEVlZUYzKGZ1RDIyNSNERlZUZmQ0KIZWMyI1QyNVhHZnZkVViHYyaFcjmER3MkU1hJaURkQ0dEQ1KYdnREQ7iHdTIiZWd2aLh2dmZCdjNmQ1ZjaSRyiXZ3Z2VCeHVCUpdDRXhWZ4ZhhlFEQyIVRGIkdml5hmdDh3VEMzQzZGaHWXRod1SFJFNUV2h2dEdlJUZTRkZUNnd3ZDSYVEV0dGm5Vnd2VXZFJ5ZEZ0bNZCM4dmZmVTVkJEQzhkZO1md3VmNDp3eUl2RCF5mGVTNSNWM3NDMyVESaRWRER4VEZTMiRnYiRFhHhyd1RHg0VEVzeyd0QkMiVFVkY1M2MzNplHY0QjmHVWi2RkmYZXRlRoU0UyJlMxVkhRI4d4dEQoyYdWN4VjMiN5VLdDNLlUZTMSJkdnmWdCRSMzRCdGQyE0QyE0QkRDZGQ0VEQyFUUjVHRlIzYUIyRVczRLdFZnQ0ZWEURIaehVQzZkRmVGZEQzSVPEdEIYZkdrdXlDTvykWqdEQ2VEU0Z0R0Q7g3ciSHZmQiY0RtdjIlUkZDMyJWQiQ1Q2h0OYlExTRDSNdjS2VmVFQ2k4hkNzVERGynd8Z2M3eHRWczVUi8fug2ZVaFNVcnSHdkd3RlaJU0ZmQ0RWR2VDR0RjRDR0NDZWlmZmZjEiNH2Gl2ZmdUdWZ0Z1VkIUY0R3I0QmiGd4h2eGRFhWmHQnZFiUSIl2ZoSZd3mHZDRoiYd4d3aL1niJZGM0Q2iJiGRoiDZma4ZnRiNXe4fcyWR3dIm5VkZ1ZkR5hkVkdniGQnV3iHdDKIZGJEVWV0VCiXd2ZDNYdFM1RDNEmXVYNpdkSLdUIzZkREWcu4djdjZ4hGJrhFJFYld5hndZuaV07CZmQlRGiHd3dkuGdiKqiEVYdDiHdWRFVlhVdEdpl2RYhu3Jd2ZYdjJDaXZEd0eJlVV3mGZlRDhTV3R2SadDMrzIaFRmZFq3ZFRHZCIySZiDRmZSOHRagWYzMlSpRHVEJEZWd2ZVSoRGSGYzRERCNGhUMocmx0NnZHZGYzImWGQ0QyMZdyIqQ1RUQ2mGUjUhJ3ZkMyQ4hURFdWU0QjN3ZyMTJJhVR8dWVmVBaHcxNEN5hDZFiGVDIyJFg0QyREhjMzZkQ0RWJGNDQg==';
  var GFZ_KP_BYTES = null;

  function decodeKpBytes() {
    if (GFZ_KP_BYTES) return GFZ_KP_BYTES;
    if (typeof atob === 'function') {
      var bin = atob(GFZ_KP_B64);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      GFZ_KP_BYTES = arr;
    } else if (typeof Buffer !== 'undefined') {
      GFZ_KP_BYTES = new Uint8Array(Buffer.from(GFZ_KP_B64, 'base64'));
    }
    return GFZ_KP_BYTES;
  }

  /** GFZ Potsdam 실측 일별 최대 Kp 지수 (1940-01-01 ~ 2026-12-20, 0.0 ~ 9.0) */
  function historicalKp(dateStr, explicitKp) {
    if (typeof explicitKp === 'number' && isFinite(explicitKp)) return clamp(explicitKp, 0, 9);
    var p = String(dateStr || '').split('-');
    if (p.length < 3) return null;
    var ms = Date.UTC(+p[0], +p[1] - 1, +p[2]);
    if (!isFinite(ms)) return null;
    var dayIdx = Math.floor((ms - GFZ_KP_START_MS) / 86400000);
    var bytes = decodeKpBytes();
    if (!bytes || dayIdx < 0 || dayIdx >= GFZ_KP_DAYS) return null;
    var b = bytes[dayIdx >> 1];
    var nib = (dayIdx & 1) ? (b & 0x0F) : (b >> 4);
    return Math.round((nib * 9.0 / 15.0) * 10) / 10;
  }

  /** IGRF 중심 쌍극자 지자기 위도 (북자극 ~ 80.7°N, 72.7°W 기준, 단위: 도) */
  function geomagneticLat(latDeg, lonDeg) {
    var p0 = 80.7 * D2R, l0 = -72.7 * D2R;
    var p = clamp(numOr(latDeg, 0), -90, 90) * D2R;
    var l = numOr(lonDeg, 0) * D2R;
    var sinM = Math.sin(p) * Math.sin(p0) + Math.cos(p) * Math.cos(p0) * Math.cos(l - l0);
    return Math.asin(clamp(sinM, -1, 1)) * R2D;
  }

  /** 그 시각·장소의 실제 태양 고도·방위각·시간각 (Jean Meeus) */
  function sunScene(sky) {
    if (!sky) return null;
    var lat = numOr(sky.lat, NaN), lon = numOr(sky.lon, NaN);
    if (!isFinite(lat) || !isFinite(lon)) return null;
    var tz = sky.tz || 'auto';
    var ms = localMs(sky.date, sky.hour, tz, lon);
    if (!isFinite(ms)) return null;
    var jd = julianDay(ms);
    var sn = sunEquatorial(jd);
    var sa = altAzOf(sn.ra, sn.dec, lat, lon, jd);
    return { alt: sa.alt, az: sa.az, ha: sa.ha, southern: lat < 0, dec: sn.dec, jd: jd };
  }

  /**
   * 실제 관측 기반 오로라 가시성 판정 (NOAA SWPC Auroral Oval + GFZ Kp + 태양 박명 고도 + 운량).
   *  - 태양 고도가 -9.5° 보다 밝으면(여름 백야·시민/항해 박명) 오로라는 빛에 묻혀 보이지 않는다.
   *  - 지자기 적도측 가시 한계선: |mlat_vis| ≈ 67.2° - 2.05° * Kp
   *    · Kp = 1.2 (조용한 날): 한계선 64.7° (레이캬비크 68.7°에서도 극히 미약하거나 육안 불가 → Kp < 2.4 이면 표시 안 함)
   *    · Kp = 3.6 (보통 활동): 한계선 59.8° (레이캬비크·트롬쇠 가시, 캐나다 밴프 58.3° 미달)
   *    · Kp = 5.4 (G1-G2 폭풍): 한계선 56.1° (밴프 북쪽 지평선 가시, 아일랜드 골웨이 56.4° 지평선 끝 미약)
   *    · Kp = 8.4 (G4-G5 대폭풍, 2024-05-10 / 2024-10-10): 한계선 50.0° (아일랜드·영국·캐나다 전역 선명)
   */
  function auroraScene(sky, sunInfo, cloud, moonIllum, pol) {
    var lat = numOr(sky && sky.lat, NaN), lon = numOr(sky && sky.lon, NaN);
    if (!isFinite(lat) || !isFinite(lon)) return { visible: false, kp: null, mlat: 0, strength: 0 };
    var kp = historicalKp(sky && sky.date, sky && sky.kp);
    var mlat = geomagneticLat(lat, lon);
    var amlat = Math.abs(mlat);
    var sunAlt = sunInfo ? sunInfo.alt : ((sky && sky.slot === 'night') ? -22 : 15);

    if (kp === null || sunAlt > -9.5 || cloud >= 82 || kp < 2.3 || amlat < 44) {
      return { visible: false, kp: kp, mlat: mlat, strength: 0, reason: sunAlt > -9.5 ? 'twilight' : 'quiet_or_low_lat' };
    }

    var visEdge = 67.2 - 2.05 * kp;          // 적도측 가시 한계 지자기위도
    var ovalCenter = 70.0 - 1.55 * kp;       // 머리 위 오로라 타원 중심 지자기위도
    var margin = amlat - visEdge;            // < 0 이면 그날 지자기 활동이 해당 위도까지 내려오지 않음
    if (margin <= 0.15) {
      return { visible: false, kp: kp, mlat: mlat, strength: 0, visEdge: visEdge, reason: 'poleward_of_observer' };
    }

    var darkK = clamp((-sunAlt - 9.5) / 7.5, 0, 1);
    var cloudK = clamp(1 - (cloud / 88), 0, 1);
    var moonK = 1 - clamp(moonIllum || 0, 0, 1) * 0.35;
    var polK = pol === 2 ? 0.32 : (pol === 1 ? 0.72 : 1.0); // 대도시 광해에서는 강한 폭풍만 희미하게
    var reachK = clamp(margin / 6.5, 0, 1.15) * clamp((kp - 2.0) / 5.2, 0.12, 1.15);
    var strength = clamp(reachK * darkK * cloudK * moonK * polK, 0, 1);
    if (strength < 0.05) {
      return { visible: false, kp: kp, mlat: mlat, strength: 0, visEdge: visEdge };
    }
    /* 관측자가 오로라 타원 중심보다 적도 쪽에 있으면 극쪽(낮은 고도 지평선)에 뜨고, 타원 안이면 머리 위(천정)에 뜬다 */
    var distFromOval = ovalCenter - amlat; // >0 이면 극쪽 지평선 근처, <=0 이면 머리 위
    var skyYNorm = clamp(0.32 + clamp(distFromOval / 11.0, -0.12, 0.44), 0.22, 0.76);
    return {
      visible: true,
      kp: kp,
      mlat: Math.round(mlat * 10) / 10,
      visEdge: Math.round(visEdge * 10) / 10,
      strength: Math.round(strength * 1000) / 1000,
      skyYNorm: skyYNorm,
      overhead: Math.abs(distFromOval) < 4.5
    };
  }

  /* IAU J2000 실제 은하 평면 8개 기준 성운 노드: [RA(deg), Dec(deg), 상대 밝기, 코어 여부] */
  var GALACTIC_NODES = [
    [266.4, -28.9, 1.00, 1], // 0: 궁수자리 은하 중심 (Sagittarius A* Galactic Core)
    [248.0, -43.0, 0.86, 1], // 1: 전갈-직각자자리 성운군
    [282.5,  -6.0, 0.74, 0], // 2: 방패-독수리자리 성운 (Scutum Star Cloud)
    [310.4,  45.3, 0.62, 0], // 3: 백조자리 은하수 (Cygnus Rift)
    [ 10.0,  62.0, 0.42, 0], // 4: 카시오페이아-세페우스
    [ 72.0,  40.0, 0.28, 0], // 5: 페르세우스-마차부자리 (겨울 은하수)
    [105.0, -10.0, 0.24, 0], // 6: 외뿔소-고물자리 (은하 반중심 Anti-center — 가장 옅음)
    [188.0, -61.0, 0.90, 0]  // 7: 남십자-용골자리 (남반구 은하수)
  ];

  function skyCoordToPoster(altDeg, haDeg, southern) {
    var up = Math.pow(clamp(altDeg, -15, 90) / 90, 0.78);
    var dir = southern ? -1 : 1;
    var px = clamp(0.5 + dir * clamp(haDeg, -180, 180) / 180 * 0.46, -0.05, 1.05);
    var py = clamp(0.92 - up * 0.82, 0.06, 0.98);
    return { px: px, py: py };
  }

  /**
   * 그 날짜·시각·장소에서 실제로 지평선 위에 떠 있는 은하수 아치 계산.
   * 박명(sunAlt > -13°), 보름달, 대도시 광해(pol=2), 흐림에서는 실제처럼 보이지 않는다.
   */
  function galacticScene(sky, sunInfo, cloud, moonIllum, pol) {
    if (!sunInfo || pol >= 2) return { visible: false };
    var sunAlt = sunInfo.alt;
    if (sunAlt > -12.8 || cloud >= 75) return { visible: false, reason: 'twilight_or_cloud' };
    var astroDark = clamp((-sunAlt - 12.8) / 5.2, 0, 1);
    var moonFade = 1 - clamp(moonIllum || 0, 0, 1) * 0.72;
    var cloudFade = clamp(1 - cloud / 78, 0, 1);
    var polFade = pol === 0 ? 1.0 : 0.30;
    var baseVis = astroDark * moonFade * cloudFade * polFade;
    if (baseVis < 0.06) return { visible: false };

    var lat = numOr(sky.lat, 0), lon = numOr(sky.lon, 0);
    var southern = lat < 0;
    var pts = [];
    var bestIdx = -1, bestScore = 0;

    for (var i = 0; i < GALACTIC_NODES.length; i++) {
      var nd = GALACTIC_NODES[i];
      var aa = altAzOf(nd[0], nd[1], lat, lon, sunInfo.jd);
      var ext = aa.alt > 2 ? Math.pow(Math.sin(clamp(aa.alt, 2, 90) * D2R), 0.52) : 0; // 지평선 대기 소광
      var eff = nd[2] * ext;
      var pos = skyCoordToPoster(Math.max(0, aa.alt), aa.ha, southern);
      pts.push({ alt: aa.alt, az: aa.az, ha: aa.ha, lum: nd[2], eff: eff, core: !!nd[3], px: pos.px, py: pos.py });
      if (aa.alt > 5 && eff > bestScore) {
        bestScore = eff;
        bestIdx = i;
      }
    }

    if (bestIdx < 0 || bestScore < 0.08) return { visible: false };

    /* 최고 밝기 노드와 양옆 인접 은하 평면 노드를 이어 실제 하늘 위 기울기(angle)와 중심 좌표를 구한다 */
    var prevNode = pts[(bestIdx + 7) % 8];
    var currNode = pts[bestIdx];
    var nextNode = pts[(bestIdx + 1) % 8];
    var p1 = prevNode.alt > -8 ? prevNode : currNode;
    var p2 = nextNode.alt > -8 ? nextNode : currNode;
    var dx = p2.px - p1.px, dy = p2.py - p1.py;
    var ang = (Math.abs(dx) + Math.abs(dy) > 0.04) ? Math.atan2(dy, dx) : (-0.65);
    /* 수직에 가깝게 서는 은하수도 자연스럽게 표현하되 화면 좌표계가 뒤집히지 않게 정규화 */
    if (ang > Math.PI / 2) ang -= Math.PI;
    if (ang < -Math.PI / 2) ang += Math.PI;

    var coreNode = pts[0];
    var coreUp = coreNode.alt > 6;
    var coreStrength = coreUp ? (coreNode.eff * baseVis) : 0;

    return {
      visible: true,
      cx: currNode.px,
      cy: currNode.py,
      angle: ang,
      intensity: clamp(bestScore * baseVis, 0, 1),
      coreUp: coreUp,
      coreAlt: Math.round(coreNode.alt * 10) / 10,
      corePx: coreNode.px,
      corePy: coreNode.py,
      coreStrength: clamp(coreStrength, 0, 1),
      peakAlt: Math.round(currNode.alt * 10) / 10
    };
  }

  /* 다크스카이(Bortle) 판별 — 광해 지도가 없을 때 도시 규모·인구·청정 자연권으로 판별 */
  var DARK_METRO = /seoul|서울|busan|부산|incheon|인천|daegu|대구|daejeon|대전|gwangju|광주|ulsan|울산|suwon|수원|tokyo|東京|도쿄|osaka|大阪|오사카|yokohama|nagoya|fukuoka|sapporo|kobe|kyoto|京都|교토|new york|뉴욕|los angeles|chicago|houston|dallas|miami|atlanta|boston|san francisco|seattle|toronto|토론토|montreal|vancouver|밴쿠버|london|런던|paris|파리|berlin|madrid|barcelona|rome|로마|milan|amsterdam|vienna|비엔나|munich|warsaw|moscow|istanbul|athens|hong ?kong|홍콩|singapore|싱가포르|taipei|bangkok|방콕|shanghai|beijing|guangzhou|shenzhen|delhi|mumbai|jakarta|manila|kuala lumpur|ho chi minh|hanoi|dubai|두바이|riyadh|cairo|sydney|시드니|melbourne|mexico city|sao paulo|rio de janeiro|buenos aires/;
  var DARK_RESERVE = /reykjav|레이캬비크|troms|트롬쇠|lofoten|svalbard|kiruna|abisko|rovaniemi|lapland|faroe|greenland|banff|밴프|jasper|lake louise|whistler|yellowknife|yukon|galway|골웨이|killarney|cliffs of moher|dingle|connemara|kerry|skye|highlands|glencoe|queenstown|tekapo|wanaka|milford|zermatt|interlaken|hallstatt|chamonix|dolomites|patagonia|uyuni|우유니|atacama|namib|wadi rum|merzouga|sahara|sedona|moab|grand canyon|yosemite|uluru|santorini|산토리니|jeju|제주|seogwipo|yeosu|여수|dolsan|돌산|ulleung|울릉|sokcho|속초|gangneung|강릉|pyeongchang|평창|seorak|okinawa|오키나와|ishigaki|yakushima|furano|biei|hakuba|phuket|푸켓|krabi|bali|발리|maldives|몰디브|maui|하와이|hawaii|island|national park|village|읍|면|리|섬/;
  var LOW_DENSITY_COUNTRY = /iceland|아이슬란드|norway|노르웨이|finland|핀란드|sweden|스웨덴|ireland|아일랜드|canada|캐나다|new zealand|뉴질랜드|mongolia|몽골|bolivia|볼리비아|namibia|나미비아|scotland|스코틀랜드/;
  var MID_CAPITAL = /stockholm|oslo|helsinki|copenhagen|dublin|더블린|edinburgh|glasgow|ottawa|calgary|edmonton|auckland|zurich|geneva|marrakech|마라케시/;

  function effectivePollution(sky) {
    if (!sky) return 1;
    if (typeof sky.urban === 'number') return sky.urban >= 0.6 ? 2 : sky.urban >= 0.25 ? 1 : 0;
    var city = String(sky.city || sky.name || '').toLowerCase();
    var country = String(sky.country || '').toLowerCase();
    var label = city + ' ' + String(sky.admin1 || '').toLowerCase() + ' ' + country;
    var pop = numOr(sky.population, 0);
    if (DARK_METRO.test(city) || pop >= 850000) return 2;
    if (DARK_RESERVE.test(label)) return 0;
    if (MID_CAPITAL.test(city)) return 1;
    if (LOW_DENSITY_COUNTRY.test(label)) return 0;
    if (typeof sky.pollution_code === 'number') {
      var c = clamp(Math.round(sky.pollution_code), 0, 2);
      if (c === 1 && pop > 0 && pop < 90000) return 0;
      return c;
    }
    if (typeof sky.pollution === 'string') {
      var pi = POLLUTION_LEVELS.indexOf(sky.pollution);
      if (pi >= 0) return pi;
    }
    return 1;
  }

  /**
   * ERA5 실측 기상 변수(이슬점 Td, 상대습도 RH, 해발고도/기압, 태양 고도, 운량)로부터
   * 대기 광학 파라미터(Linke 탁도/수증기 미 산란 vs 분자 레일리 산란, 천정 편광 깊이, 백야/박명)를 계산한다.
   */
  function physicalOptics(sky, slot, sunInfo, pol) {
    var temp = typeof (sky && sky.hour_temp) === 'number' ? sky.hour_temp
      : (typeof (sky && sky.temp_max) === 'number' ? sky.temp_max : 16);
    var rh = typeof (sky && sky.rh) === 'number' ? clamp(sky.rh, 5, 100) : null;
    var dew = typeof (sky && sky.dew) === 'number' ? sky.dew : null;

    /* 이슬점(Td)이 서버 응답에 아직 없을 때는 Magnus 공식(RH 있을 때) 또는 기온·강수·위도 기후치로 물리 추정 */
    if (dew === null) {
      if (rh !== null) {
        var gM = Math.log(rh / 100) + (17.625 * temp) / (243.04 + temp);
        dew = (243.04 * gM) / (17.625 - gM);
      } else {
        var latA = Math.abs(numOr(sky && sky.lat, 35));
        var lonV = numOr(sky && sky.lon, 127);
        var cloudV = clamp(numOr(sky && sky.cloud, 30), 0, 100);
        /* 동아시아 대륙 여름 몬순(한반도·화동 여름)은 수증기압이 높고, 해양성 고기압·건조지·고위도는 이슬점이 낮다 */
        var depression = 7.5 - (cloudV / 100) * 3.5;
        if (latA > 50) depression += 2.5;
        if (temp > 25 && lonV >= 115 && lonV <= 131 && latA >= 30 && latA <= 41) depression -= 2.8; // 대륙 몬순 습윤 기단
        if (temp > 25 && lonV >= 132 && lonV <= 146 && cloudV < 30) depression += 2.2;              // 태평양 해양성 쾌청 고기압
        if (latA >= 18 && latA <= 35 && temp > 26 && cloudV < 15 && (lonV < 55 && lonV > -20)) depression += 11.0; // 사막 건조 기단
        dew = temp - Math.max(1.5, depression);
      }
    }

    var elev = numOr(sky && sky.elevation, 0);
    var pres = typeof (sky && sky.pres) === 'number' ? sky.pres : (1013.25 * Math.exp(-Math.max(0, elev) / 8430));
    var pRatio = clamp(pres / 1013.25, 0.58, 1.04); // 고산 지대일수록 기압이 낮아 천정이 더 검푸르게 깊어진다

    /* 가강수량(Precipitable Water) 비례 지수: Td -5°C -> 0.05 (초청정 크리스탈), Td +12°C -> 0.32, Td +26°C -> 0.94 (한여름 찜통 수증기 연무) */
    var moisture = clamp((dew + 6) / 33.5, 0.03, 1.0);
    var dryness = 1 - moisture;
    var tempSpread = clamp(temp - dew, 0, 32); // 기온-이슬점 차가 클수록(>18°C, 사막·건조 고원) 건조 먼지 소광

    var sunAlt = sunInfo ? sunInfo.alt : (slot === 'day' ? 52 : (slot === 'dawn' ? 2 : (slot === 'sunset' ? 1.5 : -28)));
    var cloud = clamp(numOr(sky && sky.cloud, 30), 0, 100);
    var precip = numOr(sky && sky.precip, 0);
    var family = (sky && sky.family) || 'clear';
    var wet = isWet(family, precip);
    var clearK = wet ? 0.18 : clamp(1 - Math.pow(cloud / 100, 1.35) * 0.78, 0.20, 1);

    /* 실제 태양 고도 기반 백야/박명 체크: 밤 슬롯이어도 태양이 -11° 위(북유럽 6월 백야 등)면 칠흑이 아니라 실제 박명 하늘! */
    var isWhiteNight = (slot === 'night' && sunAlt > -10.5);
    var stops5, zenithMulCol = '#092257', zenithMulA = 0, veilCol = '#e2ebf2', veilA = 0, horCol = '#e3ecf2', horA = 0.08, horStart = 0.74;
    var sunScale = 1.0, sunGlowA = 0.20;

    if (slot === 'day' || (slot === 'night' && sunAlt > -1.0)) {
      /* 낮 광학:
         - 건조·저이슬점·고산·태평양 쾌청(moisture 낮음): 레일리 산란 우세 → 깊고 쨍한 코발트-울트라마린 천정 + 깨끗한 수평선
         - 고이슬점·다습(moisture 높음, 예: 서울 8월 Td 26°C): 미(Mie) 수증기 산란 우세 → 부드럽게 들뜬 밀키 세룰리안 + 넓은 우유빛 연무 */
      var zH = 216 - moisture * 7;                     // 건조: 215° 딥 코발트 / 다습: 209° 소프트 세룰리안
      var zS = clamp(82 - moisture * 26 + (1 - pRatio) * 10, 46, 88);
      var zL = clamp(24 + moisture * 15 - (1 - pRatio) * 14, 15, 42);
      var mH = 209 - moisture * 5;
      var mS = clamp(76 - moisture * 24, 44, 82);
      var mL = clamp(47 + moisture * 13, 44, 63);
      var hL = clamp(87 + moisture * 7, 85, 95);

      /* 태양 고도가 낮을수록(북유럽 오후 sunAlt 10~25°) 대기 통과 거리(Air Mass)가 길어져 수평선에 은은한 웜 아이스 톤이 돈다 */
      var lowSunWarm = clamp((28 - clamp(sunAlt, 3, 28)) / 25, 0, 1);
      var desertDust = (temp > 24 && tempSpread > 18 && Math.abs(numOr(sky && sky.lat, 35)) < 38) ? clamp((tempSpread - 16) / 14, 0, 0.85) : 0;

      var lowHorizon = hslHex(199 - moisture * 4, clamp(54 - moisture * 30, 18, 56), hL);
      if (lowSunWarm > 0.15) lowHorizon = mix(lowHorizon, '#e8dfd3', lowSunWarm * 0.42);
      if (desertDust > 0.1) lowHorizon = mix(lowHorizon, '#e3cca8', desertDust * 0.65);

      stops5 = [
        hslHex(zH, zS, zL),
        hslHex(zH - 2, clamp(zS - 2, 42, 86), clamp(zL + 13, 26, 54)),
        hslHex(mH, mS, mL),
        hslHex(202 - moisture * 3, clamp(64 - moisture * 24, 30, 68), clamp(mL + 23, 68, 82)),
        lowHorizon
      ];
      zenithMulCol = hslHex(zH + 2, 78, 18);
      zenithMulA = clamp(0.32 * dryness + (1 - pRatio) * 0.35, 0.03, 0.42);
      veilCol = desertDust > 0.2 ? '#eadbc2' : '#dfe9f0';
      veilA = clamp((moisture - 0.48) * 0.30, 0, 0.16);
      horCol = lowHorizon;
      horA = clamp(0.04 + moisture * 0.22 + desertDust * 0.16, 0.04, 0.28);
      horStart = clamp(0.84 - moisture * 0.28 - desertDust * 0.14, 0.54, 0.85);
      sunScale = clamp(0.76 + moisture * 0.54, 0.74, 1.30);
      sunGlowA = clamp(0.16 + moisture * 0.12, 0.16, 0.28);
    } else if (slot === 'dawn') {
      /* 선라이즈: 밤새 대기가 가라앉아 상단은 차분한 블루아워 슬레이트-네이비, 동쪽 지평선만 여린 페일 피치-샴페인 */
      var dWarm = clamp(moisture * 0.5 + 0.25, 0.2, 0.75);
      stops5 = [
        '#0e1933',
        '#20365c',
        mix('#4a5d80', '#5e6385', dWarm),
        mix('#968899', '#ad8f96', dWarm),
        mix('#e6cbb8', '#f0caa8', dWarm)
      ];
      zenithMulCol = '#081126'; zenithMulA = 0.26;
      horCol = mix('#ebd2c0', '#f2d0b3', dWarm);
      horA = 0.14 + moisture * 0.07; horStart = 0.74;
      sunScale = 0.72 + moisture * 0.18; sunGlowA = 0.16;
    } else if (slot === 'sunset') {
      /* 선셋: 낮 대류로 에어로졸·수증기가 풍부해져 더스크 인디고 아래로 따뜻한 앰버·로즈우드·코랄 잔광이 깊게 올라온다 */
      var sHum = moisture;
      stops5 = [
        mix('#101633', '#171330', sHum),
        mix('#2b2e54', '#3d264f', sHum),
        mix('#6b435c', '#7f405c', sHum),
        mix('#b86852', '#c46854', sHum),
        mix('#eba865', '#eda35f', sHum)
      ];
      zenithMulCol = '#0c1026'; zenithMulA = 0.18 * dryness + 0.06;
      horCol = mix('#eba86a', '#eba363', sHum);
      horA = 0.14 + sHum * 0.10; horStart = 0.64;
      sunScale = 0.88 + sHum * 0.20; sunGlowA = 0.22;
    } else if (isWhiteNight) {
      /* 고위도 여름 백야(White Night, -10.5° < sunAlt <= -1°): 칠흑이 아니라 실제 프러시안 블루~황혼빛 박명! */
      var tw = clamp((sunAlt + 10.5) / 9.5, 0, 1); // 0(-10.5° 항해박명) ~ 1(-1° 시민박명)
      stops5 = [
        mix('#071126', '#14294d', tw),
        mix('#0f2040', '#244370', tw),
        mix('#1b3359', '#3f628c', tw),
        mix('#2c496e', '#6e87a3', tw),
        mix('#3d5d7d', '#b8a89d', tw)
      ];
      zenithMulCol = '#071229'; zenithMulA = 0.16;
      horCol = mix('#496885', '#cfa993', tw);
      horA = 0.12 + tw * 0.10; horStart = 0.68;
    } else {
      /* 천문 한밤(Night): 청정 다크스카이(pol=0)는 노출을 조인 깊은 코즈믹 네이비-블랙, 대도시(pol=2)는 도심 스카이글로우 */
      if (pol === 0) {
        stops5 = ['#03050c', '#060b17', '#0a1324', '#101d33', '#17273f'];
        zenithMulCol = '#020308'; zenithMulA = 0.44;
        horCol = '#16263b'; horA = 0.04;
      } else if (pol === 1) {
        stops5 = ['#060a16', '#0d1426', '#162036', '#212d45', '#2c3952'];
        zenithMulCol = '#050812'; zenithMulA = 0.22;
        horCol = '#333e54'; horA = 0.08;
      } else {
        stops5 = ['#0a0e1c', '#13192e', '#1f263d', '#2e3247', '#403d4d'];
        zenithMulCol = '#080b17'; zenithMulA = 0.08;
        horCol = '#544642'; horA = 0.14;
      }
      horStart = 0.70;
    }

    var srv = (sky && sky.palette && sky.palette.length >= 4) ? sky.palette : null;
    if (srv && !isWhiteNight) {
      var srv5 = [srv[0], mix(srv[0], srv[1], 0.5), srv[1], srv[2], srv[3]];
      var wPhys = slot === 'night' ? (0.50 + 0.42 * clearK) : (0.20 + 0.68 * clearK);
      for (var si = 0; si < 5; si++) stops5[si] = mix(srv5[si], stops5[si], clamp(wPhys, 0, 0.90));
    }

    var optics = {
      stops5: stops5,
      dew: Math.round(dew * 10) / 10,
      moisture: Math.round(moisture * 100) / 100,
      pres: Math.round(pres),
      sunAlt: Math.round(sunAlt * 10) / 10,
      isWhiteNight: isWhiteNight,
      zenithMulCol: zenithMulCol,
      zenithMulA: zenithMulA * clearK,
      veilCol: veilCol,
      veilA: veilA * clearK,
      horCol: horCol,
      horA: horA * (0.45 + 0.55 * clearK),
      horStart: horStart,
      sunScale: sunScale,
      sunGlowA: sunGlowA,
      clearK: clearK
    };
    return applyCloudLayerOptics(sky, slot, optics);
  }

  /* ------------------------------------------- 층별 구름(cl_low·cl_mid·cl_high) 색감
   * ERA5 실측 구름 고도층을 배경 하늘 그라데이션 색감에 반영한다.
   *  - 하층운(cl_low) 우세: 두꺼운 낮 구름이 태양빛을 직접 가리는 차광 효과 →
   *    채도·명도를 낮추고 차분한 잿빛/회보라(먹구름) 톤으로 감쇠. 낮·새벽·노을 모두.
   *  - 상층운(cl_high) 우세 + 하층운 적음: 권운 산란·반사 효과 →
   *    낮은 맑은 푸른빛 유지, 새벽·노을·박명은 붉은빛·주황빛 채도를 은은하게 끌어올린다.
   *  - cl_low/mid/high 가 없는 구데이터, 맑은 날, 깊은 한밤(오로라·은하수)은 그대로 둔다. */
  var LAYER_LOW_TARGET = {
    day: ['#3e3854', '#544a6b', '#696084', '#86809d', '#9e98b2'],
    sunset: ['#27243c', '#443a57', '#684a64', '#8e6c76', '#a88884'],
    dawn: ['#212640', '#383e5d', '#625a79', '#8f7b8a', '#b39c92']
  };
  var LAYER_LOW_W = {
    day: [1.0, 0.96, 0.90, 0.84, 0.78],
    sunset: [0.95, 0.90, 0.82, 0.72, 0.60],
    dawn: [0.95, 0.90, 0.82, 0.72, 0.60]
  };

  /** #rrggbb → {h:0~360, s:0~100, l:0~100} */
  function hexToHsl(hex) {
    var c = hexToRgb(hex);
    var r = c[0] / 255, g = c[1] / 255, b = c[2] / 255;
    var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    var d = mx - mn, l = (mx + mn) / 2, h = 0, s = 0;
    if (d > 1e-6) {
      s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
      if (mx === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
      else if (mx === g) h = ((b - r) / d + 2) * 60;
      else h = ((r - g) / d + 4) * 60;
    }
    return { h: h, s: s * 100, l: l * 100 };
  }

  /** 권운 산란·반사 — 노을·박명의 붉은빛·주황빛 채도를 은은하게 보강 */
  function warmScatterBoost(hex, k, idx) {
    var c = hexToHsl(hex);
    var warm = (c.h <= 65 || c.h >= 295);
    if (!warm) return hex;
    var kk = k * (idx >= 3 ? 1 : 0.72);        // 지평선에 가까울수록 강하게
    var s = clamp(c.s * (1 + 0.34 * kk), 0, 96);
    var l = clamp(c.l + (idx <= 2 ? 2.0 : 3.0) * kk, 0, 94);
    var h = c.h >= 295 ? c.h + (368 - c.h) * 0.14 * kk : c.h + (16 - c.h) * 0.16 * kk;
    return hslHex(h, s, l);
  }

  /** 하늘에 실제로 적용된 층별 보정 강도 (0~1) — 테스트·검증용으로도 노출 */
  function cloudLayerFactors(sky, slot, atmo) {
    var f = { lowK: 0, highK: 0, warmK: 0 };
    if (!sky) return f;
    var has = (typeof sky.cl_low === 'number') || (typeof sky.cl_mid === 'number') || (typeof sky.cl_high === 'number');
    if (!has) return f;                                   // 구데이터 fallback — 기존 색감 유지
    if (slot === 'night' && !(atmo && atmo.isWhiteNight)) return f;  // 깊은 한밤·오로라·은하수 보호
    var cLo = clamp(numOr(sky.cl_low, 0), 0, 100) / 100;
    var cHi = clamp(numOr(sky.cl_high, 0), 0, 100) / 100;
    var lowRaw = clamp((cLo - 0.15) / 0.55, 0, 1);
    f.lowK = lowRaw * lowRaw * (3 - 2 * lowRaw);         // cl_low 15%부터 70%에서 최대
    var hiRaw = clamp((cHi - 0.15) / 0.55, 0, 1);
    var hiS = hiRaw * hiRaw * (3 - 2 * hiRaw);
    var loOpen = 1 - clamp((cLo - 0.08) / 0.27, 0, 1);   // cl_low 8% 이하 완전 개방, 35% 이상 차단
    f.highK = hiS * loOpen;
    f.warmK = (slot === 'sunset' || slot === 'dawn') ? f.highK
      : ((atmo && atmo.isWhiteNight) ? f.highK * 0.75 : 0);   // 낮에는 푸른빛 유지
    return f;
  }

  /** physicalOptics 결과(그라데이션 stops5·지평선·천정 다크닝)에 층별 구름 색감을 반영 */
  function applyCloudLayerOptics(sky, slot, res) {
    res.lowShade = 0;
    res.highWarm = 0;
    var f = cloudLayerFactors(sky, slot, res);
    if (f.lowK <= 0 && f.warmK <= 0) return res;
    var stops = res.stops5;
    if (f.lowK > 0) {
      var tKey = slot === 'sunset' ? 'sunset' : ((slot === 'dawn' || res.isWhiteNight) ? 'dawn' : 'day');
      var target = LAYER_LOW_TARGET[tKey];
      var w = LAYER_LOW_W[tKey];
      for (var i = 0; i < 5; i++) {
        stops[i] = mix(stops[i], target[i], clamp(w[i] * f.lowK, 0, 1));
      }
      /* 차광 — 지평선 잔광·천정 푸른 다크닝·연무·태양 번짐도 함께 눌러 먹구름 하늘로 */
      var lowHor = slot === 'day' ? '#8b899d' : '#8d7d8c';
      res.horCol = mix(res.horCol, lowHor, clamp(0.70 * f.lowK, 0, 1));
      res.horA = res.horA * (1 - 0.60 * f.lowK);
      res.zenithMulCol = mix(res.zenithMulCol, '#3b3552', clamp(0.80 * f.lowK, 0, 1));
      res.zenithMulA = res.zenithMulA * (1 - 0.35 * f.lowK);
      res.sunGlowA = res.sunGlowA * (1 - 0.45 * f.lowK);
      res.veilA = res.veilA * (1 - 0.50 * f.lowK);
      res.lowShade = Math.round(f.lowK * 100) / 100;
    }
    if (f.warmK > 0) {
      for (var j = 0; j < 5; j++) stops[j] = warmScatterBoost(stops[j], f.warmK, j);
      res.horCol = mix(res.horCol, '#ff8a4c', clamp(0.30 * f.warmK, 0, 1));
      res.horA = clamp(res.horA * (1 + 0.40 * f.warmK), 0, 0.42);
      res.veilCol = mix(res.veilCol, '#ffd2a6', clamp(0.35 * f.warmK, 0, 1));
      res.veilA = clamp(res.veilA + 0.04 * f.warmK, 0, 0.22);
      res.highWarm = Math.round(f.warmK * 100) / 100;
    }
    return res;
  }

  /**
   * 35mm 장노출 오로라 렌더러 — 오직 auroraScene(실측 GFZ Kp + 지자기위도 + 박명고도)이
   * visible === true 일 때만 작동하며, FBM 대기 노이즈 결로 실제 필름 에어글로우처럼 은은하게 그린다.
   */
  function drawVerifiedAurora(ctx, x, y, w, h, aur, seed) {
    if (!aur || !aur.visible || aur.strength <= 0.04) return;
    var sc = 0.38;
    var cw = Math.max(4, Math.round(w * sc)), ch = Math.max(4, Math.round(h * sc));
    var cv = createCanvas(cw, ch);
    var g = cv && cv.getContext ? cv.getContext('2d') : null;
    if (!g) return;
    var ar = mulberry32(((seed >>> 0) ^ 0xA0202A77) || 17);
    var s = aur.strength;
    var cy = ch * aur.skyYNorm;
    var cx = cw * (0.38 + ar() * 0.24);
    var ang = (ar() - 0.5) * 0.22;

    g.save();
    g.translate(cx, cy);
    g.rotate(ang);
    /* 산소 557.7nm 자연 담록색(Pale Jade) 하단 주 발광층 + 상단 630.0nm 은은한 자홍빛 산소 잔광 */
    softEllipse(g, 0, 0, cw * 0.82, ch * (aur.overhead ? 0.16 : 0.11), 0, '#62cc9a', 0.28 * s, 0.20);
    softEllipse(g, cw * (ar() - 0.5) * 0.28, -ch * 0.05, cw * 0.58, ch * 0.11, 0.07, '#52b39e', 0.18 * s, 0.15);
    if (aur.kp >= 5.5) {
      softEllipse(g, 0, -ch * 0.12, cw * 0.68, ch * 0.12, -0.04, '#73528c', 0.13 * s, 0.12);
    }
    g.restore();

    var tile = noiseTile((seed || 1) ^ 0x7711, 256);
    if (tile) {
      var pat = g.createPattern(tile, 'repeat');
      if (pat) {
        g.save();
        g.globalCompositeOperation = 'destination-in';
        g.scale(1.45, 2.35);
        g.fillStyle = pat;
        g.fillRect(0, 0, cw, ch);
        g.restore();
      }
    }

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(cv, x, y, w, h);
    ctx.restore();
  }

  function pollutionLevel(sky) {
    return effectivePollution(sky);
  }

  /* --------------------------------------- 계절·기온 색온도 (4 시간대) */

  /** HSL(0~360, 0~100, 0~100) → #rrggbb */
  function hslHex(h, s, l) {
    h = ((h % 360) + 360) % 360;
    s = clamp(s, 0, 100) / 100;
    l = clamp(l, 0, 100) / 100;
    var c = (1 - Math.abs(2 * l - 1)) * s;
    var x = c * (1 - Math.abs((h / 60) % 2 - 1));
    var m = l - c / 2;
    var r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; }
    else if (h < 120) { r = x; g = c; }
    else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; }
    else if (h < 300) { r = x; b = c; }
    else { r = c; b = x; }
    return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
  }

  /**
   * 그날·그 시간대의 색온도.
   *
   * 낮    겨울(<7°C) 페일 아이스 / 봄 세룰리안·에메랄드 / 여름(>=25°C) 코발트 /
   *       가을 높고 선명한 코발트 — 3월과 10월 낮이 같은 하늘로 보이지 않게 한다.
   * 새벽  보랏빛 위쪽 + 복숭아·산호 지평선 (월·기온·시드로 매일 조금씩 달라진다)
   * 노을  자줏빛 위쪽 + 산호·금빛 지평선 (더우면 금빛, 추우면 자줏빛으로 기운다)
   * 밤    감색·남보라. 달이 밝으면 구름에 은빛이 돈다 (구름 빛은 cloudLightFor).
   */
  function seasonTone(sky, slot) {
    var date = String((sky && sky.date) || '');
    var month = parseInt(date.slice(5, 7), 10);
    if (!(month >= 1 && month <= 12)) month = 6;
    var tmax = (sky && typeof sky.temp_max === 'number') ? sky.temp_max : null;
    var htemp = (sky && typeof sky.hour_temp === 'number') ? sky.hour_temp : null;
    var temp = (tmax === null) ? htemp : tmax;
    var seed = ((sky && sky.seed) >>> 0) || 1;
    var r = mulberry32(seed ^ 0x1B873593);
    var j1 = r() * 2 - 1, j2 = r() * 2 - 1, j3 = r() * 2 - 1;
    var cov = clamp(typeof (sky && sky.cloud) === 'number' ? sky.cloud : 40, 0, 100) / 100;
    var atmo = clamp(1 - cov * 0.5, 0.45, 1);            // 구름이 덮을수록 색온도는 눌린다
    var cold = temp === null ? 0 : clamp((14 - temp) / 14, -1, 1);   // + 추움 / − 더움
    var season = month >= 3 && month <= 5 ? 'spring'
      : month >= 6 && month <= 8 ? 'summer'
        : month >= 9 && month <= 11 ? 'autumn' : 'winter';
    if (temp !== null && temp < 7) season = 'winter';        // 저온은 계절보다 먼저
    else if (temp !== null && temp >= 25) season = 'summer'; // 고온도 마찬가지
    var T = { key: season, month: month, temp: temp, atmo: atmo, cold: cold, slot: slot };

    if (slot === 'day') {
      var D = {
        winter: { h: 199, s: 48, l: 92, a: [0.34, 0.28, 0.18], veil: '#e9f7ff', va: 0.16, vm: 'screen', band: '#ffffff', ba: 0.05, da: 0.16 },
        spring: { h: 184, s: 52, l: 79, a: [0.28, 0.25, 0.16], veil: '#d9fff2', va: 0.07, vm: 'screen', band: '#ffd8b8', ba: 0.11, da: 0.26 },
        summer: { h: 218, s: 86, l: 51, a: [0.36, 0.30, 0.18], veil: '#143a8c', va: 0.13, vm: 'multiply', band: '#ffcf9a', ba: 0.05, da: 0.40 },
        autumn: { h: 205, s: 82, l: 53, a: [0.34, 0.27, 0.14], veil: '#2a68cc', va: 0.07, vm: 'multiply', band: '#ffe3bd', ba: 0.08, da: 0.36 }
      }[season];
      var dh = D.h + j1 * 4 + clamp(cold * 5, -6, 6);
      T.top = hslHex(dh - 5, D.s * 0.95, D.l - 8); T.topA = D.a[0] * atmo;
      T.mid = hslHex(dh, D.s * 0.9, D.l); T.midA = D.a[1] * atmo;
      T.low = hslHex(dh + 10, D.s * 0.62, D.l + 12); T.lowA = D.a[2] * atmo;
      T.veil = D.veil; T.veilA = D.va * atmo; T.veilMode = D.vm;
      T.band = D.band; T.bandA = D.ba * atmo;
      /* 상단을 살짝 가라앉혀 깊이를 만든다 — 확대 크롭으로 위쪽이 밝아지는 것 보정 */
      T.depth = hslHex(dh, Math.min(96, D.s + 14), Math.max(14, D.l - 36));
      T.depthA = D.da * atmo;
      T.cloudTop = mix('#ffffff', hslHex(dh, D.s, Math.min(96, D.l + 10)), 0.30);
      T.cloudLow = mix('#ffffff', D.band, 0.26);
    } else if (slot === 'sunset') {
      var S = {
        spring: { gold: 24, rose: 350, violet: 282, s: 58 },
        summer: { gold: 33, rose: 356, violet: 292, s: 66 },
        autumn: { gold: 10, rose: 331, violet: 262, s: 56 },
        winter: { gold: 19, rose: 343, violet: 252, s: 48 }
      }[season];
      var warmShift = clamp(-cold * 7, -9, 9);       // 더우면 금빛, 추우면 자줏빛
      var gHue = S.gold + warmShift + j1 * 6;
      var rHue = S.rose + j2 * 7 - warmShift * 0.35;
      var vHue = S.violet + j3 * 9 - warmShift * 0.5;
      T.top = hslHex(vHue, S.s * 0.7, 32); T.topA = 0.30 * atmo;
      T.mid = hslHex(rHue, S.s, 66); T.midA = 0.30 * atmo;
      T.low = hslHex(gHue, Math.min(96, S.s + 28), 74); T.lowA = 0.27 * atmo;
      T.veil = hslHex(gHue + 4, 88, 78); T.veilA = 0.10 * atmo; T.veilMode = 'screen';
      T.band = hslHex(gHue + 2, 92, 77); T.bandA = (0.18 + r() * 0.12) * atmo;
      T.depth = hslHex(vHue, 52, 20); T.depthA = 0.28 * atmo;
      T.cloudTop = mix(hslHex(rHue, S.s, 80), '#ffffff', 0.16);
      T.cloudLow = hslHex(gHue, 92, 82);
    } else if (slot === 'dawn') {
      var A = {
        spring: { peach: 20, rose: 340, violet: 254, s: 44 },
        summer: { peach: 29, rose: 352, violet: 266, s: 52 },
        autumn: { peach: 12, rose: 326, violet: 238, s: 42 },
        winter: { peach: 18, rose: 338, violet: 228, s: 36 }
      }[season];
      var aw = clamp(-cold * 5, -7, 7);
      var aPeach = A.peach + aw + j1 * 6;
      var aRose = A.rose + j2 * 7 - aw * 0.3;
      var aViolet = A.violet + j3 * 9 - aw * 0.4;
      T.top = hslHex(aViolet, A.s * 0.72, 30); T.topA = 0.27 * atmo;
      T.mid = hslHex(aRose, A.s, 62); T.midA = 0.25 * atmo;
      T.low = hslHex(aPeach, Math.min(92, A.s + 26), 72); T.lowA = 0.23 * atmo;
      T.veil = hslHex(aPeach + 6, 70, 76); T.veilA = 0.07 * atmo; T.veilMode = 'screen';
      T.band = hslHex(aPeach + 3, 84, 74); T.bandA = (0.13 + r() * 0.11) * atmo;
      T.depth = hslHex(aViolet, 46, 17); T.depthA = 0.24 * atmo;
      T.cloudTop = mix(hslHex(aRose, A.s + 10, 76), '#ffffff', 0.12);
      T.cloudLow = hslHex(aPeach, 88, 80);
    } else {
      var N = {
        spring: { h: 232, s: 36, l: 34 },
        summer: { h: 246, s: 44, l: 30 },
        autumn: { h: 228, s: 34, l: 32 },
        winter: { h: 224, s: 28, l: 38 }
      }[season];
      var nh = N.h + j1 * 5 + clamp(cold * 4, -5, 5);
      T.top = hslHex(nh, N.s, N.l); T.topA = 0.16 * atmo;
      T.mid = hslHex(nh + 5, N.s * 0.9, N.l + 6); T.midA = 0.13 * atmo;
      T.low = hslHex(nh + 10, N.s * 0.75, N.l + 12); T.lowA = 0.15 * atmo;
      T.veil = null; T.veilA = 0; T.veilMode = 'screen';
      T.band = hslHex(nh - 16, 26, 44); T.bandA = 0.08 * atmo;
      T.depth = hslHex(nh, N.s, N.l - 8); T.depthA = 0;
      T.cloudTop = mix('#9fb2d6', '#e6efff', 0.30);
      T.cloudLow = hslHex(nh, N.s + 8, N.l + 22);
    }
    return T;
  }

  /** 시간대·구름 종류·달빛 → 구름 텍스처에 입힐 빛깔 (검정 위 흰 구름을 물들인다) */
  function cloudLightFor(slot, type, tone, env) {
    var c;
    if (slot === 'night') {
      var m = clamp((env && env.moonIllum) || 0, 0, 1);
      c = mix('#1c2233', '#d4ddf1', 0.08 + m * 0.64);
      if (type === 'overcast') c = mix(c, '#39415a', 0.55);
      else if (type === 'stratus') c = mix(c, '#4a5472', 0.34);
      else if (type === 'cirrus') c = mix(c, '#7f8dae', 0.22);
      return c;
    }
    if (slot === 'sunset' || slot === 'dawn') {
      c = (type === 'cirrus')
        ? mix(tone.cloudLow, '#ffffff', 0.26)
        : mix(tone.cloudLow, tone.cloudTop, type === 'overcast' ? 0.55 : 0.34);
    } else {
      c = (type === 'cirrus') ? mix(tone.cloudTop, '#ffffff', 0.34) : mix(tone.cloudTop, '#ffffff', 0.12);
      if (type === 'cumulus') c = mix(c, '#d6dde7', 0.24);
    }
    if (type === 'overcast') c = mix(c, '#a8aeb9', 0.34);
    if (type === 'stratus') c = mix(c, '#c6ccd6', 0.16);
    /* 하층운 우세 — 구름층 자체도 짙은 잿빛·회보라로 가라앉혀 먹구름 느낌 */
    if (slot !== 'night' && env && env.lowShade > 0.01) {
      c = mix(c, '#5f5b76', clamp(0.55 * env.lowShade, 0, 1));
    }
    return c;
  }

  /**
   * 운량·바람·시드 → 구름 레이어 계획 (0~3겹).
   * 0~8% 는 하늘을 거의 비우고(가끔 아주 옅은 권운 한 결),
   * 운량이 올라갈수록 권운 → 층운 → 적운 → 흐린 층 순으로 겹쳐 올린다.
   */
  function cloudPlan(sky, tone, env) {
    var cov = clamp(typeof (sky && sky.cloud) === 'number' ? sky.cloud : 40, 0, 100) / 100;
    var seed = ((sky && sky.seed) >>> 0) || 1;
    var family = (sky && sky.family) || 'clear';
    var precip = (sky && sky.precip) || 0;
    var wind = (sky && typeof sky.wind === 'number') ? sky.wind : 0;
    var slot = (sky && sky.slot) || 'day';
    var r = mulberry32((seed ^ 0xC2B2AE35) + Math.round(cov * 100) * 0x9E3779B1);
    var drift = clamp(wind / 45, 0, 1);          // 바람이 세면 구름을 더 옆으로 밀어 놓는다
    var out = [];

    function pick(type) {
      var pool = CLOUD_TYPES[type];
      return pool[Math.floor(r() * pool.length) % pool.length];
    }
    function layer(type, alpha, sLo, sHi, yLo, yHi) {
      var L = {
        type: type,
        id: pick(type),
        alpha: clamp(alpha * 0.86, 0.03, 0.9),
        scale: sLo + r() * (sHi - sLo),                 // 1.0 ~ 1.45
        ox: (r() - 0.5) * (0.30 + drift * 0.22),
        oy: yLo + r() * (yHi - yLo),
        flip: r() < 0.5
      };
      L.light = cloudLightFor(slot, type, tone, env);
      out.push(L);
    }

    if (isWet(family, precip)) {
      layer('overcast', 0.40 + r() * 0.18, 1.06, 1.30, -0.06, 0.05);
      layer('stratus', 0.26 + r() * 0.14, 1.10, 1.40, -0.04, 0.16);
      if (cov > 0.72 || family === 'storm') layer('cumulus', 0.14 + r() * 0.10, 1.12, 1.42, 0.02, 0.18);
      return out;
    }
    /* ERA5 하층운(cl_low)·중층운(cl_mid)·상층운(cl_high) 실측치가 있으면 실제 구름 고도층 그대로 실사 텍스처를 얹는다 */
    if (sky && (typeof sky.cl_low === 'number' || typeof sky.cl_mid === 'number' || typeof sky.cl_high === 'number')) {
      var cHi = clamp(numOr(sky.cl_high, 0), 0, 100) / 100;
      var cMid = clamp(numOr(sky.cl_mid, 0), 0, 100) / 100;
      var cLo = clamp(numOr(sky.cl_low, 0), 0, 100) / 100;
      if (cHi >= 0.08) {
        layer('cirrus', 0.10 + cHi * 0.30, 1.00, 1.24, -0.18, 0.02);
      }
      if (cMid >= 0.10) {
        layer('stratus', 0.12 + cMid * 0.30, 1.04, 1.32, -0.08, 0.10);
      }
      if (cLo >= 0.68) {
        layer('overcast', 0.24 + cLo * 0.28, 1.06, 1.32, -0.05, 0.06);
      } else if (cLo >= 0.06) {
        layer('cumulus', 0.12 + cLo * 0.34, 1.06, 1.36, 0.02, 0.18);
      }
      return out;
    }
    if (cov <= 0.08) {
      if (r() < 0.5) return out;                        // 완전히 빈 하늘
      layer('cirrus', 0.10 + r() * 0.07, 1.00, 1.18, -0.12, 0.08);
      return out;
    }
    if (cov < 0.15) { layer('cirrus', 0.16 + r() * 0.10, 1.00, 1.24, -0.14, 0.06); return out; }
    if (cov < 0.30) {
      layer('cirrus', 0.24 + r() * 0.14, 1.00, 1.28, -0.16, 0.02);
      if (r() < 0.7) layer('stratus', 0.16 + r() * 0.10, 1.06, 1.32, 0.02, 0.16);
      return out;
    }
    if (cov < 0.45) {
      layer('stratus', 0.24 + r() * 0.12, 1.04, 1.30, -0.06, 0.10);
      layer('cirrus', 0.18 + r() * 0.12, 1.00, 1.26, -0.18, 0.00);
      if (r() < 0.6) layer('cumulus', 0.13 + r() * 0.10, 1.08, 1.34, 0.04, 0.18);
      return out;
    }
    if (cov < 0.60) {
      layer('cumulus', 0.22 + r() * 0.14, 1.08, 1.36, 0.00, 0.14);
      layer('stratus', 0.20 + r() * 0.12, 1.06, 1.32, -0.08, 0.06);
      if (r() < 0.7) layer('cirrus', 0.13 + r() * 0.10, 1.00, 1.24, -0.18, -0.02);
      return out;
    }
    if (cov < 0.75) {
      layer('cumulus', 0.28 + r() * 0.16, 1.10, 1.40, -0.02, 0.12);
      layer('stratus', 0.24 + r() * 0.14, 1.08, 1.36, -0.08, 0.08);
      layer('overcast', 0.18 + r() * 0.12, 1.10, 1.40, -0.06, 0.06);
      return out;
    }
    layer('overcast', 0.38 + r() * 0.18, 1.06, 1.32, -0.06, 0.04);
    layer('stratus', 0.26 + r() * 0.14, 1.10, 1.40, -0.06, 0.08);
    if (r() < 0.75) layer('cumulus', 0.16 + r() * 0.12, 1.12, 1.42, 0.00, 0.16);
    return out;
  }

  /** 그 하늘에 쓸 구름 텍스처 이름들 (미리 받을 때) */
  function cloudIdsFor(sky) {
    if (!sky) return [];
    var plan = cloudPlan(sky, seasonTone(sky, sky.slot || 'day'), {});
    var out = [];
    for (var i = 0; i < plan.length; i++) if (out.indexOf(plan[i].id) < 0) out.push(plan[i].id);
    if (sky.slot === 'dawn' && out.indexOf('stratus-a') < 0) out.push('stratus-a');
    return out;
  }

  /**
   * 실사 구름 레이어 — 검정 배경 위 구름 텍스처를 그 시간대의 빛깔로 물들여
   * main 캔버스에 screen 으로 얹는다. 검정(#000)은 screen 에서 아무것도 더하지 않는다.
   */
  function drawCloudLayers(ctx, x, y, w, h, plan, q) {
    if (!plan || !plan.length) return 0;
    var drawn = 0;
    for (var i = 0; i < plan.length; i++) {
      if (drawCloudLayer(ctx, x, y, w, h, plan[i], q)) drawn++;
    }
    return drawn;
  }

  /** 구름 텍스처 한 겹을 그릴 수 있는 상태인가 (이미지 로드 완료) */
  function cloudLayerDrawable(L) {
    if (!L) return false;
    var img = CLOUD_IMG[L.id];
    if (!img || !CLOUD_OK[L.id]) return false;
    var iw = img.naturalWidth || img.width || 0;
    var ih = img.naturalHeight || img.height || 0;
    return !!(iw && ih);
  }

  /** 실사 구름 텍스처 한 겹 — 청크 렌더에서는 이 한 겹이 한 단계가 된다 */
  function drawCloudLayer(ctx, x, y, w, h, L, q) {
    if (!L) return false;
    var img = CLOUD_IMG[L.id];
    if (!img || !CLOUD_OK[L.id]) return false;
    var iw = img.naturalWidth || img.width || 0;
    var ih = img.naturalHeight || img.height || 0;
    if (!iw || !ih) return false;
    /* 드래그 중 초안은 더 작은 해상도·캐시된 저해상도 텍스처로 — 한 프레임을 짧게 (전체 품질 q=1 은 그대로 0.8) */
    var sc = q < 0.6 ? 0.18 : (q < 1 ? 0.5 : 0.8);
    var cw = Math.max(2, Math.round(w * sc)), chh = Math.max(2, Math.round(h * sc));
    var cv = q < 1 ? scratchCanvas('cloud:' + cw + 'x' + chh, cw, chh) : createCanvas(cw, chh);
    var g = cv && cv.getContext ? cv.getContext('2d') : null;
    if (!g) return false;
    prepareCtx(g);
    if (q < 1) { try { g.imageSmoothingQuality = 'low'; } catch (e) { /* noop */ } }
    var simg = img;
    var s = Math.max(cw / iw, chh / ih) * (L.scale || 1.1);
    var dw = iw * s, dh = ih * s;
    /* 구름 판은 스스로 검정 여백을 가진 사진이라 판 밖으로 나가도 빈 틈이 생기지 않는다 */
    var dx = (cw - dw) / 2 + clamp(L.ox || 0, -0.5, 0.5) * cw;
    var dy = (chh - dh) / 2 + clamp(L.oy || 0, -0.5, 0.5) * chh;
    if (L.flip) {
      g.save();
      g.translate(cw / 2, 0);
      g.scale(-1, 1);
      g.drawImage(simg, cw / 2 - dx - dw, dy, dw, dh);
      g.restore();
    } else {
      g.drawImage(simg, dx, dy, dw, dh);
    }
    /* 검정 배경은 검정으로 남기고 구름만 시간대 빛깔로 (multiply) */
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = L.light || '#ffffff';
    g.fillRect(dx, dy, dw, dh);
    g.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = clamp(L.alpha, 0, 1);
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = q < 1 ? 'low' : 'high';
    ctx.drawImage(cv, x, y, w, h);
    ctx.restore();
    return true;
  }

  /**
   * 청크 렌더용 — 구름 한 겹을 3단계로 나눈다:
   *  1) 오프스크린에 텍스처 그리기  2) 시간대 빛깔로 multiply 물들이기  3) main 에 screen 합성
   * 세 단계가 같은 그림을 만들고, 한 단계가 길어지지 않는다.
   */
  function cloudLayerSteps(ctx, x, y, w, h, L, q) {
    if (!L) return null;
    var img = CLOUD_IMG[L.id];
    if (!img || !CLOUD_OK[L.id]) return null;
    var iw = img.naturalWidth || img.width || 0;
    var ih = img.naturalHeight || img.height || 0;
    if (!iw || !ih) return null;
    var sc = q < 0.6 ? 0.18 : (q < 1 ? 0.5 : 0.8);
    var cw = Math.max(2, Math.round(w * sc)), chh = Math.max(2, Math.round(h * sc));
    var cv = null, g = null, dw = 0, dh = 0, dx = 0, dy = 0;
    return [
      function () {
        cv = q < 1 ? scratchCanvas('cloud:' + cw + 'x' + chh, cw, chh) : createCanvas(cw, chh);
        g = cv && cv.getContext ? cv.getContext('2d') : null;
        if (!g) return;
        prepareCtx(g);
        if (q < 1) { try { g.imageSmoothingQuality = 'low'; } catch (e) { /* noop */ } }
        var simg = img;
        var s = Math.max(cw / iw, chh / ih) * (L.scale || 1.1);
        dw = iw * s; dh = ih * s;
        dx = (cw - dw) / 2 + clamp(L.ox || 0, -0.5, 0.5) * cw;
        dy = (chh - dh) / 2 + clamp(L.oy || 0, -0.5, 0.5) * chh;
        if (L.flip) {
          g.save();
          g.translate(cw / 2, 0);
          g.scale(-1, 1);
          g.drawImage(simg, cw / 2 - dx - dw, dy, dw, dh);
          g.restore();
        } else {
          g.drawImage(simg, dx, dy, dw, dh);
        }
      },
      function () {
        if (!g) return;
        /* 검정 배경은 검정으로 남기고 구름만 시간대 빛깔로 (multiply) */
        g.globalCompositeOperation = 'multiply';
        g.fillStyle = L.light || '#ffffff';
        g.fillRect(dx, dy, dw, dh);
        g.globalCompositeOperation = 'source-over';
      },
      function () {
        if (!cv || !g) return;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = clamp(L.alpha, 0, 1);
        ctx.imageSmoothingEnabled = true;
        if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = q < 1 ? 'low' : 'high';
        ctx.drawImage(cv, x, y, w, h);
        ctx.restore();
      }
    ];
  }
  /** 실사 사진 위에 그날의 기상 팔레트와 계절·기온 색온도를 얇게 입힌다 */
  function tintSky(ctx, x, y, w, h, pal, tone) {
    var steps = [];
    tintSkySteps(ctx, x, y, w, h, pal, tone, steps);
    runSteps(steps);
  }

  /** tintSky 단계 목록 — 합성 한 번이 한 단계 (청크 렌더에서 한 태스크가 길어지지 않게) */
  function tintSkySteps(ctx, x, y, w, h, pal, tone, steps) {
    /* 1) 팔레트 소프트라이트 + 지평선 쪽 색 */
    steps.push(function () {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.globalCompositeOperation = 'soft-light';
      var g = ctx.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, rgba(pal[0], 0.42));
      g.addColorStop(0.34, rgba(pal[1], 0.36));
      g.addColorStop(0.68, rgba(pal[2], 0.32));
      g.addColorStop(1, rgba(pal[3], 0.26));
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
      /* 지평선 쪽 색을 한 번 더 — 사진 아래쪽이 팔레트와 따로 놀지 않게 */
      var g2 = ctx.createLinearGradient(0, y + h * 0.55, 0, y + h);
      g2.addColorStop(0, rgba(pal[2], 0));
      g2.addColorStop(1, rgba(pal[3], 0.34));
      ctx.fillStyle = g2;
      ctx.fillRect(x, y + h * 0.55, w, h * 0.45);
    });

    if (tone) {
      /* 2) 계절·기온 색온도 — 사진의 명암은 그대로 두고 색만 옮긴다 (color) */
      steps.push(function () {
        ctx.globalCompositeOperation = 'color';
        var sg = ctx.createLinearGradient(0, y, 0, y + h);
        sg.addColorStop(0, rgba(tone.top, clamp(tone.topA, 0, 0.6)));
        sg.addColorStop(0.55, rgba(tone.mid, clamp(tone.midA, 0, 0.6)));
        sg.addColorStop(1, rgba(tone.low, clamp(tone.lowA, 0, 0.6)));
        ctx.fillStyle = sg;
        ctx.fillRect(x, y, w, h);
      });
      /* 3) 하층운 차광 — 반투명 색 합성 한 번으로는 사진 바탕의 푸른 기가 남아,
            차분한 회보라 색 덮개를 한 번 더 씌워 확실히 뺀다 */
      if (tone.shadeA > 0.004 && tone.shade) {
        steps.push(function () {
          ctx.globalCompositeOperation = 'color';
          var sc2 = ctx.createLinearGradient(0, y, 0, y + h);
          var layA = clamp(tone.shadeA * 1.5, 0, 0.86);
          sc2.addColorStop(0, rgba(tone.shade, layA));
          sc2.addColorStop(0.55, rgba(tone.shade, layA * 0.92));
          sc2.addColorStop(1, rgba(tone.shade, layA * 0.78));
          ctx.fillStyle = sc2;
          ctx.fillRect(x, y, w, h);
        });
      }
      /* 4) 상단 깊이 — 바탕이 얕게 보이지 않게 위쪽을 가라앉힌다 */
      if (tone.depthA > 0.004 && tone.depth) {
        steps.push(function () {
          ctx.globalCompositeOperation = 'multiply';
          var dp = ctx.createLinearGradient(0, y, 0, y + h);
          dp.addColorStop(0, rgba(tone.depth, clamp(tone.depthA, 0, 0.5)));
          dp.addColorStop(0.45, rgba(tone.depth, clamp(tone.depthA * 0.3, 0, 0.4)));
          dp.addColorStop(1, rgba('#ffffff', 0));
          ctx.fillStyle = dp;
          ctx.fillRect(x, y, w, h);
        });
      }
      /* 5) 하층운 우세 차광 — 사진 바탕의 명도까지 잿빛·회보라 쪽으로 가라앉힌다 */
      if (tone.shadeA > 0.004 && tone.shade) {
        steps.push(function () {
          ctx.globalCompositeOperation = 'multiply';
          var lg = ctx.createLinearGradient(0, y, 0, y + h);
          lg.addColorStop(0, rgba(tone.shade, clamp(tone.shadeA, 0, 0.6)));
          lg.addColorStop(0.6, rgba(tone.shade, clamp(tone.shadeA * 0.78, 0, 0.6)));
          lg.addColorStop(1, rgba(tone.shade, clamp(tone.shadeA * 0.50, 0, 0.6)));
          ctx.fillStyle = lg;
          ctx.fillRect(x, y, w, h);
        });
      }
      /* 6) 겨울은 뿌옇게, 여름은 짙게 — 밝기 쪽 보정 */
      if (tone.veilA > 0.004) {
        steps.push(function () {
          ctx.globalCompositeOperation = tone.veilMode || 'screen';
          ctx.fillStyle = rgba(tone.veil, clamp(tone.veilA, 0, 0.5));
          ctx.fillRect(x, y, w, h);
        });
      }
      /* 7) 새벽·노을의 지평선 빛 띠 */
      if (tone.bandA > 0.004) {
        steps.push(function () {
          ctx.globalCompositeOperation = 'screen';
          var bg = ctx.createLinearGradient(0, y + h * 0.52, 0, y + h);
          bg.addColorStop(0, rgba(tone.band, 0));
          bg.addColorStop(0.72, rgba(tone.band, clamp(tone.bandA * 0.55, 0, 0.5)));
          bg.addColorStop(1, rgba(tone.band, clamp(tone.bandA, 0, 0.5)));
          ctx.fillStyle = bg;
          ctx.fillRect(x, y + h * 0.52, w, h * 0.48);
        });
      }
    }
    steps.push(function () { ctx.restore(); });
  }

  /* ------------------------------------------------------------ 기본 유틸 */

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hexToRgb(h) {
    h = String(h || '#000000').replace('#', '');
    if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
    return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
  }
  function to2(v) {
    var s = Math.round(Math.max(0, Math.min(255, v))).toString(16);
    return s.length < 2 ? '0' + s : s;
  }
  function rgbToHex(r, g, b) { return '#' + to2(r) + to2(g) + to2(b); }
  function mix(a, b, t) {
    var A = hexToRgb(a), B = hexToRgb(b);
    return rgbToHex(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
  }
  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  /** 밝기만 조절 */
  function shade(hex, amount) {
    var c = hexToRgb(hex);
    if (amount >= 0) return rgbToHex(c[0] + (255 - c[0]) * amount, c[1] + (255 - c[1]) * amount, c[2] + (255 - c[2]) * amount);
    var k = 1 + amount;
    return rgbToHex(c[0] * k, c[1] * k, c[2] * k);
  }
  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function ease(t) { return t * t * (3 - 2 * t); }

  function setFont(ctx, family, size, weight) {
    ctx.font = (weight || 400) + ' ' + Math.max(1, Math.round(size)) + 'px ' + family;
  }
  /** 자간 — 지원하는 브라우저(Chrome/Safari 최신)에서만 적용되고 없으면 무시된다 */
  function setTracking(ctx, px) {
    try { if ('letterSpacing' in ctx) ctx.letterSpacing = (px ? px : 0) + 'px'; } catch (e) { /* noop */ }
  }
  /** 하늘 위 영문 텍스트 공통 다크 드롭섀도우 — CSS text-shadow: 0 2px 12px rgba(0,0,0,.38) 와 같은 값 */
  function setTextShadow(ctx, blur, alpha, offsetY) {
    ctx.shadowColor = 'rgba(0,0,0,' + (alpha == null ? 0.38 : alpha) + ')';
    ctx.shadowBlur = blur == null ? 12 : blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = offsetY == null ? 2 : offsetY;
  }
  function clearTextShadow(ctx) {
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  }
  /* ------------------------------------------------------- 단계 실행(청크) */

  function nowMs() {
    return (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  }
  /** 단계 목록을 한 번에 실행 (동기 렌더) */
  function runSteps(steps) {
    for (var i = 0; i < steps.length; i++) steps[i]();
  }
  /**
   * 단계 목록을 시간 예산(budget ms)마다 끊어 비동기로 실행한다 — 한 태스크가 길어지지 않게.
   *  · schedule(fn): 다음 조각을 예약하는 함수 (rAF · setTimeout(0) · requestIdleCallback 등)
   *  · isCancelled(): true 가 되면 다음 조각부터 중단
   */
  function runStepsChunked(steps, schedule, onDone, isCancelled, budget) {
    var i = 0, stopped = false;
    var maxSlice = budget || 8;
    function slice() {
      if (stopped || (isCancelled && isCancelled())) return;
      var t0 = nowMs();
      while (i < steps.length) {
        steps[i++]();
        if (nowMs() - t0 >= maxSlice) break;
      }
      if (stopped || (isCancelled && isCancelled())) return;
      if (i < steps.length) { schedule(slice); return; }
      if (onDone) onDone(true);
    }
    schedule(slice);
    return { stop: function () { stopped = true; } };
  }

  /** 캔버스를 화면 크기로 줄여 그릴 때 글자·선이 뭉개지지 않게 — 스무딩을 항상 켠다.
   *  (Windows PC 는 imageSmoothingQuality 기본값이 low 라서 작은 글씨가 더 지저분해진다) */
  function prepareCtx(ctx) {
    if (!ctx) return ctx;
    try {
      ctx.imageSmoothingEnabled = true;
      if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    } catch (e) { /* noop */ }
    return ctx;
  }
  function measureSpaced(ctx, text, sp) {
    var w = 0;
    for (var i = 0; i < text.length; i++) w += ctx.measureText(text.charAt(i)).width + sp;
    return Math.max(0, w - sp);
  }
  function fillSpaced(ctx, text, x, y, sp, align) {
    text = String(text == null ? '' : text);
    var total = measureSpaced(ctx, text, sp);
    var cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    var prev = ctx.textAlign;
    ctx.textAlign = 'left';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      ctx.fillText(ch, cx, y);
      cx += ctx.measureText(ch).width + sp;
    }
    ctx.textAlign = prev;
  }
  function wrapLines(ctx, text, maxW, maxLines) {
    var words = String(text || '').split(' ');
    var lines = [], cur = '';
    for (var i = 0; i < words.length; i++) {
      var t = cur ? cur + ' ' + words[i] : words[i];
      if (!cur || ctx.measureText(t).width <= maxW) cur = t;
      else { lines.push(cur); cur = words[i]; }
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last + '…';
    }
    return lines;
  }
  function fmtTemp(v) {
    if (v == null || isNaN(v)) return '—';
    var r = Math.round(v * 10) / 10;
    return (Math.abs(r % 1) < 0.05 ? String(Math.round(r)) : r.toFixed(1)) + '°C';
  }
  function fmtNum(v, d) {
    if (v == null || isNaN(v)) return '—';
    var r = Math.round(v * 10) / 10;
    return (Math.abs(r % 1) < 0.05) ? String(Math.round(r)) : r.toFixed(d);
  }

  function createCanvas(w, h) {
    if (typeof document !== 'undefined' && document.createElement) {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      return c;
    }
    if (typeof globalThis !== 'undefined' && typeof globalThis.__createCanvas === 'function') return globalThis.__createCanvas(w, h);
    return null;
  }

  /* 초안용 오프스크린 스크래치 캔버스 재사용 — 레이어마다 새 캔버스를 만들지 않는다 */
  var SCRATCH = {};
  function scratchCanvas(key, w, h) {
    var c = SCRATCH[key];
    if (!c) { c = createCanvas(w, h); SCRATCH[key] = c; return c; }
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    else {
      var g = c.getContext('2d');
      if (g) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalAlpha = 1;
        g.globalCompositeOperation = 'source-over';
        g.clearRect(0, 0, w, h);
      }
    }
    return c;
  }

  /* --------------------------------------------------------- 필름 그레인 */

  var GRAIN = null;
  function grainPattern(ctx) {
    if (GRAIN) return GRAIN;
    var c = createCanvas(128, 128);
    if (!c) return null;
    var g = c.getContext('2d');
    if (!g || !g.createImageData) return null;
    var img = g.createImageData(128, 128);
    var d = img.data;
    for (var i = 0; i < d.length; i += 4) {
      var v = 104 + Math.random() * 96;
      d[i] = d[i + 1] = d[i + 2] = v;
      d[i + 3] = 26;
    }
    g.putImageData(img, 0, 0);
    GRAIN = ctx.createPattern(c, 'repeat');
    if (GRAIN && GRAIN.setTransform && typeof DOMMatrix !== 'undefined') {
      try { GRAIN.setTransform(new DOMMatrix([1.4, 0, 0, 1.4, 0, 0])); } catch (e) { /* noop */ }
    }
    return GRAIN;
  }
  function addGrain(ctx, x, y, w, h, alpha) {
    var pat = grainPattern(ctx);
    if (!pat) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pat;
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  /* --------------------------------------------------------- 그리기 도구 */

  /** 아주 부드러운 타원 — 구름/광원의 기본 입자
   *  core 는 가운데가 평평한 정도(0 = 종 모양, 0.5 = 가운데가 넓게 차 있음).
   *  감쇠를 여러 단계로 잘게 나눠, 큰 타원에서도 가장자리 테가 보이지 않는다. */
  function softEllipse(ctx, cx, cy, rx, ry, rot, color, alpha, core) {
    if (rx <= 0 || ry <= 0 || alpha <= 0.002) return;
    ctx.save();
    ctx.translate(cx, cy);
    if (rot) ctx.rotate(rot);
    ctx.scale(1, Math.max(0.02, ry / rx));
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    var c = clamp(core == null ? 0.28 : core, 0, 0.9);
    var STEPS = 7;
    for (var i = 0; i <= STEPS; i++) {
      var t = i / STEPS;
      var v = t < c
        ? 0.92 + 0.08 * (1 - t / Math.max(c, 1e-4))
        : 0.92 * Math.pow(1 - (t - c) / (1 - c), 1.55);
      g.addColorStop(t, rgba(color, alpha * v));
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** 지평선을 따라 눌린 발광 타원 (빛이 깔리는 느낌) */
  function flareBand(ctx, cx, cy, rx, ry, color, alpha) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    var g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, rgba(color, alpha));
    g.addColorStop(0.45, rgba(color, alpha * 0.55));
    g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /* --------------------------------------------------------- 달 위상 */

  var SYNODIC_MONTH = 29.53058867;                       // 삭망월(일)
  var NEW_MOON_EPOCH = Date.UTC(2000, 0, 6, 18, 14, 0);  // 기준 신월 (UTC)

  /**
   * 포스터 날짜(YYYY-MM-DD)의 실제 달 위상.
   * phase: 0 = 삭(신월) → 0.5 = 망(보름) → 1 직전 = 그믐 (0~1)
   * illum: 빛을 받은 면의 비율 (0~1)
   * 하루를 UTC 정오로 잡아 날짜 경계 근처의 흔들림을 줄인다.
   */
  function moonPhase(dateStr) {
    var t = Date.parse(String(dateStr == null ? '' : dateStr) + 'T12:00:00Z');
    if (!isFinite(t)) t = NEW_MOON_EPOCH;
    var days = (t - NEW_MOON_EPOCH) / 86400000;
    var phase = ((days / SYNODIC_MONTH) % 1 + 1) % 1;
    var illum = (1 - Math.cos(Math.PI * 2 * phase)) / 2;
    return { phase: phase, illum: illum, age: phase * SYNODIC_MONTH, waxing: phase < 0.5 };
  }

  /* --------------------------------------------- 천문 위치 (Jean Meeus)
   * 달의 출몰·하늘 위치·기울기·시직경을 "그 장소 그 시각"의 실제 값으로 계산한다.
   *   · 태양 : Astronomical Algorithms ch.25 약식 (겉보기 황경 → 적경·적위)
   *   · 달   : ch.47 약식 급수 (황경·황위·지구-달 거리)
   *   · 관측자: 그리니치 항성시 → 지방 시간각 → 고도·방위각
   * 외부 API 없이 순수 계산만 한다 (브라우저·Node 동일).
   */
  var D2R = Math.PI / 180, R2D = 180 / Math.PI;
  var TZ_FMT = {};

  function norm360(d) { d = d % 360; return d < 0 ? d + 360 : d; }
  function numOr(v, fb) { var n = Number(v); return isFinite(n) ? n : fb; }

  /** IANA 타임존의 그 시각 UTC 오프셋(분). 모르는 이름이면 경도로 어림한다 */
  function tzOffsetMin(tz, utcMs, lon) {
    if (tz && typeof tz === 'string' && tz !== 'auto' && typeof Intl !== 'undefined') {
      try {
        var fmt = TZ_FMT[tz];
        if (!fmt) {
          fmt = new Intl.DateTimeFormat('en-US', {
            timeZone: tz, hour12: false,
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit'
          });
          TZ_FMT[tz] = fmt;
        }
        var parts = fmt.formatToParts(new Date(utcMs)), p = {};
        for (var i = 0; i < parts.length; i++) p[parts[i].type] = parts[i].value;
        var hh = p.hour === '24' ? '00' : p.hour;
        var wall = Date.UTC(+p.year, +p.month - 1, +p.day, +hh, +p.minute, +p.second);
        if (isFinite(wall)) return Math.round((wall - utcMs) / 60000);
      } catch (e) { /* 아래 경도 근사로 */ }
    }
    return Math.round((lon || 0) / 15 * 60);
  }

  /** 지역 날짜(YYYY-MM-DD) + 시각(0~24) → UTC 밀리초 */
  function localMs(dateStr, hour, tz, lon) {
    var p = String(dateStr == null ? '' : dateStr).split('-');
    var y = +p[0], mo = +p[1], d = +p[2];
    if (!isFinite(y) || !isFinite(mo) || !isFinite(d)) return NaN;
    var h = clamp(numOr(hour, 12), 0, 24);
    var guess = Date.UTC(y, mo - 1, d) + h * 3600000;
    var off = tzOffsetMin(tz, guess, lon);
    off = tzOffsetMin(tz, guess - off * 60000, lon);   // 서머타임 경계에서는 한 번 더
    return guess - off * 60000;
  }

  /** UTC 밀리초 → 율리우스일 */
  function julianDay(ms) { return ms / 86400000 + 2440587.5; }

  /** 태양 겉보기 황경·적경·적위 (도) */
  function sunEquatorial(jd) {
    var n = jd - 2451545.0;
    var L = norm360(280.460 + 0.9856474 * n);
    var g = norm360(357.528 + 0.9856003 * n) * D2R;
    var lam = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * D2R;
    var eps = (23.439 - 0.0000004 * n) * D2R;
    return {
      lon: norm360(lam * R2D), lat: 0,
      ra: norm360(Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam)) * R2D),
      dec: Math.asin(Math.sin(eps) * Math.sin(lam)) * R2D
    };
  }

  /** 달 황경·황위·지구-달 거리 → 적경·적위(도) — ch.47 약식 급수 */
  function moonEquatorial(jd) {
    var T = (jd - 2451545.0) / 36525;
    var s = Math.sin, c = Math.cos;
    var Lp = 218.3164477 + 481267.88123421 * T;
    var D  = 297.8501921 + 445267.1114034 * T;
    var M  = 357.5291092 + 35999.0502909 * T;
    var Mp = 134.9633964 + 477198.8675055 * T;
    var F  = 93.2720950 + 483202.0175233 * T;
    /* 황경(도) — 1e-6 도 단위 급수 */
    var lon = Lp
      + 6.288774 * s(Mp * D2R) + 1.274027 * s((2 * D - Mp) * D2R) + 0.658314 * s(2 * D * D2R)
      + 0.213618 * s(2 * Mp * D2R) - 0.185116 * s(M * D2R) - 0.114332 * s(2 * F * D2R)
      + 0.058793 * s((2 * D - 2 * Mp) * D2R) + 0.057066 * s((2 * D - M - Mp) * D2R)
      + 0.053322 * s((2 * D + Mp) * D2R) + 0.045758 * s((2 * D - M) * D2R)
      - 0.040923 * s((M - Mp) * D2R) - 0.034720 * s(D * D2R) - 0.030383 * s((M + Mp) * D2R)
      + 0.015327 * s((2 * D - 2 * F) * D2R) - 0.012528 * s((Mp + 2 * F) * D2R)
      + 0.010980 * s((Mp - 2 * F) * D2R) + 0.010675 * s((4 * D - Mp) * D2R)
      + 0.010034 * s(3 * Mp * D2R) + 0.008548 * s((4 * D - 2 * Mp) * D2R);
    /* 황위(도) */
    var lat = 5.128122 * s(F * D2R) + 0.280602 * s((Mp + F) * D2R) + 0.277693 * s((Mp - F) * D2R)
      + 0.173237 * s((2 * D - F) * D2R) + 0.055413 * s((2 * D - Mp + F) * D2R)
      + 0.046271 * s((2 * D - Mp - F) * D2R) + 0.032573 * s((2 * D + F) * D2R)
      + 0.017198 * s((2 * Mp + F) * D2R) + 0.009266 * s((2 * D + Mp - F) * D2R)
      + 0.008822 * s((2 * Mp - F) * D2R);
    /* 지구-달 거리(km) */
    var dist = 385000.56
      - 20905.355 * c(Mp * D2R) - 3699.111 * c((2 * D - Mp) * D2R) - 2955.968 * c(2 * D * D2R)
      - 569.925 * c(2 * Mp * D2R) + 48.888 * c(M * D2R) - 3.149 * c(2 * F * D2R)
      + 246.158 * c((2 * D - 2 * Mp) * D2R) - 152.138 * c((2 * D - M - Mp) * D2R)
      - 170.733 * c((2 * D + Mp) * D2R) - 204.586 * c((2 * D - M) * D2R)
      - 129.620 * c((M - Mp) * D2R) + 108.743 * c(D * D2R) + 104.755 * c((M + Mp) * D2R);
    var lam = lon * D2R, bet = lat * D2R;
    var eps = (23.4392911 - 0.0130042 * T) * D2R;
    return {
      lon: norm360(lon), lat: lat, dist: dist,
      ra: norm360(Math.atan2(Math.sin(lam) * Math.cos(eps) - Math.tan(bet) * Math.sin(eps), Math.cos(lam)) * R2D),
      dec: Math.asin(Math.sin(bet) * Math.cos(eps) + Math.cos(bet) * Math.sin(eps) * Math.sin(lam)) * R2D
    };
  }

  /** 그리니치 항성시 → 지방 시간각·고도·방위각 (도) */
  function altAzOf(raDeg, decDeg, latDeg, lonDeg, jd) {
    var T = (jd - 2451545.0) / 36525;
    var d = jd - 2451545.0;
    var gmst = 280.46061837 + 360.98564736629 * d + 0.000387933 * T * T - T * T * T / 38710000;
    var ha = norm360(gmst + lonDeg - raDeg);
    if (ha > 180) ha -= 360;                        // −180~+180 · 자오선이 0 (동쪽 음수)
    var H = ha * D2R, dec = decDeg * D2R, lat = latDeg * D2R;
    var sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(H);
    var alt = Math.asin(clamp(sinAlt, -1, 1)) * R2D;
    var az = Math.atan2(-Math.cos(dec) * Math.sin(H),
      Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(H)) * R2D;
    return { alt: alt, az: norm360(az), ha: ha };
  }

  /** 고도·방위각 → 동/북/천정 단위벡터 (관측자 수평 좌표계) */
  function dirVec(altDeg, azDeg) {
    var a = altDeg * D2R, z = azDeg * D2R;
    return { e: Math.cos(a) * Math.sin(z), n: Math.cos(a) * Math.cos(z), u: Math.sin(a) };
  }

  /**
   * 밝은 면의 화면 회전각(라디안, 캔버스 기준 시계방향).
   *
   * 관측자가 달을 바라보는 시선(m = dirVec(altM, azM))에 수직인 천구 접평면을 세우고,
   * 그 평면의 오른쪽 단위벡터 r 과 천정 쪽 위쪽 단위벡터 u 에 태양 방향 s 를 내적한다.
   *   r = ( cos azM, -sin azM, 0 )                — 수평, 시선 방위에서 시계방향 90°
   *   u = ( -sin aM sin azM, -sin aM cos azM, cos aM ) — 시선 방향의 천정 투영
   * 밝은 면(+X)이 태양 쪽을 향하므로 rot = atan2(-s·u, s·r).
   * 방위각이 그대로 들어가므로 북반구·남반구 모두 실제 시선 방향이 자동으로 반영된다
   * (예전의 southern 분기·m.e - s.e 근사는 기울기가 달이 기운 방향과 어긋났다).
   */
  function brightLimbAngle(altM, azM, altS, azS) {
    var aM = altM * D2R, zM = azM * D2R;
    var s = dirVec(altS, azS);
    var dx = s.e * Math.cos(zM) - s.n * Math.sin(zM);   // s·r (화면 오른쪽 성분)
    var dy = -s.e * Math.sin(aM) * Math.sin(zM) - s.n * Math.sin(aM) * Math.cos(zM) + s.u * Math.cos(aM); // s·u (화면 위쪽 성분)
    return Math.atan2(-dy, dx);
  }

  /**
   * 그 하늘 그 시각의 실제 달 — 고도·방위각·시간각·위상·기울기·거리.
   * lat/lon/date/hour 가 없으면 null (그때는 예전 방식으로 대신한다).
   */
  function moonScene(sky) {
    if (!sky) return null;
    var lat = numOr(sky.lat, NaN), lon = numOr(sky.lon, NaN);
    if (!isFinite(lat) || !isFinite(lon)) return null;
    var tz = sky.tz || 'auto';
    var ms = localMs(sky.date, sky.hour, tz, lon);
    if (!isFinite(ms)) return null;
    var jd = julianDay(ms);
    var mn = moonEquatorial(jd), sn = sunEquatorial(jd);
    var ma = altAzOf(mn.ra, mn.dec, lat, lon, jd);
    var sa = altAzOf(sn.ra, sn.dec, lat, lon, jd);
    /* 지심 → 지표 관측자 시차 보정 (달은 가까워서 고도가 최대 0.95°까지 내려간다) */
    var par = Math.asin(clamp(6378.14 / mn.dist, 0, 1)) * R2D * Math.cos(ma.alt * D2R);
    /* 태양-달 이각 → 위상과 밝은 면 비율 (합삭 0° · 망 180°) */
    var cosEl = Math.sin(mn.lat * D2R) * Math.sin(sn.lat * D2R)
      + Math.cos(mn.lat * D2R) * Math.cos(sn.lat * D2R) * Math.cos((mn.lon - sn.lon) * D2R);
    var elong = Math.acos(clamp(cosEl, -1, 1)) * R2D;
    var waxing = norm360(mn.lon - sn.lon) < 180;
    var phase = waxing ? elong / 360 : 1 - elong / 360;
    var southern = lat < 0;
    return {
      alt: ma.alt - par, az: ma.az, ha: ma.ha, parallax: par, southern: southern,
      sunAlt: sa.alt, sunAz: sa.az,
      elongate: elong, waxing: waxing,
      phase: phase, illum: (1 - Math.cos(elong * D2R)) / 2, age: phase * SYNODIC_MONTH,
      dist: mn.dist, sizeScale: 384400 / mn.dist,
      rot: brightLimbAngle(ma.alt, ma.az, sa.alt, sa.az),
      jd: jd
    };
  }

  /**
   * 실제 고도·시간각 → 하늘 위 자리.
   * 고도 0°(지평선)~90°(천정)를 아래~위로, 동→남/북→서 진행을 왼쪽~오른쪽으로 편다.
   * (방위각 대신 시간각을 쓰는 이유: 방위각은 자오선에서 좌우가 뒤집혀 그림이 튄다.
   *  같은 진행을 끊김 없이 나타낸다.) 오른쪽 위 UI 버튼과 겹치지 않게 여백만 남긴다.
   */
  function moonPlace(scene, x, y, w, h) {
    var alt = clamp(scene.alt, 0, 90);
    var up = Math.pow(alt / 90, 0.75);            // 지평선 근처를 조금 넓게
    var dir = scene.southern ? -1 : 1;            // 남반구는 북쪽을 바라보므로 좌우가 뒤집힌다
    var px = clamp(0.5 + dir * clamp(scene.ha, -180, 180) / 180 * 0.34, 0.13, 0.87);
    var py = clamp(0.87 - up * 0.75, 0.10, 0.87);
    return { x: x + w * px, y: y + h * py, px: px, py: py };
  }

  /**
   * 달 원판 텍스처 — 어두운 바다(마레)와 미세한 크레이터를 오프스크린에 그린다.
   * 위상 마스크로 잘라 쓰기 때문에 어두운 면이 남지 않는다.
   */
  function moonDisc(mr, col, seed) {
    var size = Math.max(4, Math.ceil(mr * 2 + 4));
    var cv = createCanvas(size, size);
    var g = cv && cv.getContext ? cv.getContext('2d') : null;
    if (!g) return null;
    prepareCtx(g);
    var cx = size / 2, cy = size / 2;
    var rnd = mulberry32((seed >>> 0) ^ 0x5eed1);

    // 바탕: 가운데가 조금 밝고 가장자리로 갈수록 어두워지는 달 표면
    var bg = g.createRadialGradient(cx - mr * 0.16, cy - mr * 0.22, mr * 0.06, cx, cy, mr * 1.03);
    bg.addColorStop(0, rgba(col.lit, 0.99));
    bg.addColorStop(0.55, rgba(col.lit, 0.96));
    bg.addColorStop(0.88, rgba(mix(col.lit, col.shadow, 0.16), 0.93));
    bg.addColorStop(1, rgba(mix(col.lit, col.shadow, 0.34), 0.86));
    g.beginPath(); g.arc(cx, cy, mr, 0, Math.PI * 2); g.fillStyle = bg; g.fill();

    // 바다(마레) — 큰 어두운 얼룩 몇 개. 달 앞면의 배치를 닮게 흩는다
    g.save();
    g.beginPath(); g.arc(cx, cy, mr * 0.995, 0, Math.PI * 2); g.clip();
    var maria = [
      [-0.28, 0.16, 0.52, 0.40, 0.35, 0.5],
      [-0.06, -0.44, 0.42, 0.24, -0.2, 0.42],
      [0.30, 0.30, 0.34, 0.24, 0.15, 0.34],
      [0.14, 0.62, 0.34, 0.18, 0.05, 0.28],
      [-0.52, -0.18, 0.24, 0.2, 0.3, 0.26],
      [0.44, -0.16, 0.2, 0.16, -0.1, 0.2]
    ];
    for (var m = 0; m < maria.length; m++) {
      var q1 = maria[m];
      softEllipse(g, cx + q1[0] * mr, cy + q1[1] * mr, q1[2] * mr, q1[3] * mr, q1[4], col.maria, q1[5], 0.25);
    }
    // 크레이터 — 작은 어두운 점 + 한쪽 밝은 테
    var craters = Math.round(26 + mr * 1.6);
    for (var c2 = 0; c2 < craters; c2++) {
      var ang2 = rnd() * Math.PI * 2;
      var rad2 = Math.sqrt(rnd()) * mr * 0.92;
      var cxp = cx + Math.cos(ang2) * rad2;
      var cyp = cy + Math.sin(ang2) * rad2;
      var cr2 = mr * (0.015 + Math.pow(rnd(), 2) * 0.075);
      g.beginPath();
      g.arc(cxp, cyp, cr2, 0, Math.PI * 2);
      g.fillStyle = rgba(mix(col.maria, col.shadow, 0.35), 0.1 + rnd() * 0.16);
      g.fill();
      g.beginPath();
      g.arc(cxp - cr2 * 0.25, cyp - cr2 * 0.25, cr2 * 0.72, 0, Math.PI * 2);
      g.strokeStyle = rgba(shade(col.lit, 0.3), 0.08 + rnd() * 0.1);
      g.lineWidth = Math.max(0.4, cr2 * 0.3);
      g.stroke();
    }
    g.restore();
    return cv;
  }

  /**
   * 위상대로 달을 그린다 — 뒤에 검은·회색 원이 절대 남지 않는다.
   *
   * 1) 달무리: 빛을 받은 면적이 클수록 넓고 밝게 번진다 (구름이 많으면 달무리 위주로)
   * 2) 지구조: 얇은 달에서 어두운 면이 아주 희미하게 보인다
   * 3) 원판 텍스처를 그린 뒤 위상 마스크(반원 + 타원 경계)로 잘라 얹는다
   *
   * moonOpts.rot  : 밝은 면이 향할 화면 회전각(라디안) — 실제 태양 방향에서 나온 값
   * moonOpts.veil : 구름이 달을 가리는 정도(0~1) — 원반은 흐려지고 달무리만 남는다
   */
  function drawMoon(ctx, cx, cy, mr, mp, col, seed, moonOpts) {
    if (!(mr > 0.2)) return;
    var opt = moonOpts || {};
    var rot = isFinite(opt.rot) ? opt.rot : 0;
    var veil = clamp(opt.veil || 0, 0, 1);
    var illum = clamp(mp.illum, 0, 1);
    var waning = mp.phase > 0.5;
    var p = waning ? 1 - mp.phase : mp.phase;   // 0(삭) ~ 0.5(망)
    var k = Math.cos(Math.PI * 2 * p);          // 1(삭) → 0(반달) → -1(망)
    var lit = col.lit, shd = col.shadow;

    /* 1. 달무리 — 보름달에 가까울수록 강하고 넓다. 구름이 많을수록 더 번진다 */
    var haloA = (0.05 + Math.pow(illum, 0.8) * 0.3) * (1 + veil * 0.85);
    var haloR = mr * (5.2 + illum * 3.4) * (1 + veil * 0.55);
    var mh = ctx.createRadialGradient(cx, cy, mr * 0.55, cx, cy, haloR);
    mh.addColorStop(0, rgba(lit, haloA * 0.9));
    mh.addColorStop(0.16, rgba(lit, haloA * 0.46));
    mh.addColorStop(0.44, rgba(lit, haloA * 0.15));
    mh.addColorStop(1, rgba(lit, 0));
    ctx.fillStyle = mh;
    ctx.beginPath();
    ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);                            // 실제 기울기 — 밝은 면이 태양 쪽을 향한다
    /* rot 이 실제 태양 방향에서 온 값이면 기움(waning)도 이미 그 각에 들어 있다.
       여기서 또 뒤집으면 밝은 면이 태양 반대쪽으로 가므로, rot 이 없을 때(예전 방식)만 뒤집는다 */
    if (waning && !isFinite(opt.rot)) ctx.scale(-1, 1);
    /* 구름 뒤의 달: 원판·지구조는 흐려지고 달무리만 남는다 */
    if (veil > 0) ctx.globalAlpha = clamp(1 - veil * 0.82, 0.16, 1);

    /* 2. 지구조(earthshine) */
    if (illum < 0.5) {
      var es = 0.06 * (1 - illum / 0.5);
      var eg = ctx.createRadialGradient(-mr * 0.1, -mr * 0.1, mr * 0.1, 0, 0, mr);
      eg.addColorStop(0, rgba(shd, es));
      eg.addColorStop(1, rgba(shd, es * 0.35));
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(0, 0, mr, 0, Math.PI * 2);
      ctx.fill();
    }

    if (illum < 0.028) {
      /* 삭 — 달은 그리지 않는다. 아주 희미한 은빛 윤곽만 */
      ctx.beginPath();
      ctx.arc(0, 0, mr, 0, Math.PI * 2);
      ctx.strokeStyle = rgba(lit, 0.07);
      ctx.lineWidth = Math.max(0.5, mr * 0.045);
      ctx.stroke();
      ctx.restore();
      return;
    }

    /* 3. 원판 텍스처 → 위상 마스크 */
    var disc = moonDisc(mr, col, seed || 1);
    if (disc) {
      var dg = disc.getContext('2d');
      dg.save();
      dg.globalCompositeOperation = 'destination-in';
      dg.translate(disc.width / 2, disc.height / 2);
      var rx = Math.max(0.02, mr * Math.abs(k));
      dg.beginPath();
      dg.arc(0, 0, mr, -Math.PI / 2, Math.PI / 2, false);
      if (k > 0) dg.ellipse(0, 0, rx, mr, 0, Math.PI / 2, -Math.PI / 2, true);   // 초승: 안쪽으로 오므라든다
      else dg.ellipse(0, 0, rx, mr, 0, Math.PI / 2, Math.PI * 1.5, false);        // 차오름: 반대편까지 넘어간다
      dg.closePath();
      dg.fillStyle = '#ffffff';
      dg.fill();
      dg.restore();
      ctx.drawImage(disc, -mr - 2, -mr - 2, disc.width, disc.height);
    } else {
      // 캔버스를 못 만들 때의 대비책 — 같은 경로를 직접 채운다
      var rx2 = Math.max(0.02, mr * Math.abs(k));
      ctx.beginPath();
      ctx.arc(0, 0, mr, -Math.PI / 2, Math.PI / 2, false);
      if (k > 0) ctx.ellipse(0, 0, rx2, mr, 0, Math.PI / 2, -Math.PI / 2, true);
      else ctx.ellipse(0, 0, rx2, mr, 0, Math.PI / 2, Math.PI * 1.5, false);
      ctx.closePath();
      ctx.fillStyle = rgba(lit, 0.95);
      ctx.fill();
    }

    // 밝은 쪽 가장자리에 아주 옅은 빛 — 딱딱한 경계를 지운다
    ctx.beginPath();
    ctx.arc(0, 0, mr, -Math.PI / 2, Math.PI / 2, false);
    ctx.strokeStyle = rgba(lit, 0.14);
    ctx.lineWidth = Math.max(0.4, mr * 0.05);
    ctx.stroke();

    // 얇은 달은 빛을 받은 가장자리에서 옅게 번진다 (사진의 달빛 번짐)
    if (illum < 0.34) {
      var gx = mr * 0.72, gr = mr * 2.5;
      var gg = ctx.createRadialGradient(gx, 0, mr * 0.05, gx, 0, gr);
      var gA = 0.22 * (1 - illum / 0.34);
      gg.addColorStop(0, rgba(lit, gA));
      gg.addColorStop(0.45, rgba(lit, gA * 0.32));
      gg.addColorStop(1, rgba(lit, 0));
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(gx, 0, gr, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  /* ------------------------------------------------------------- 하늘 */
  /* ------------------------------------------------------------- 하늘 */

  /** 직접 찍은 사진은 그 자체가 완성된 하늘 — 해·구름·틴트를 덧그리지 않는다.
      비·눈 입자, 선택한 톤, 필름 그레인만 얹는다. 호출 전에 ctx.save()·clip 이 되어 있어야 한다. */
  /** 사진의 평균 밝기(0~255) — 한 번 재고 사진에 적어 둔다 (못 재면 0) */
  function photoLum(img) {
    if (!img) return 0;
    if (typeof img._lum === 'number') return img._lum;
    var lum = 0;
    try {
      var c = createCanvas(16, 16), g = c.getContext('2d');
      g.drawImage(img, 0, 0, 16, 16);
      var d = g.getImageData(0, 0, 16, 16).data, sum = 0;
      for (var i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      lum = sum / (d.length / 4) || 0;
      img._lum = lum;
    } catch (e) { /* noop */ }
    return lum;
  }

  function ownPhotoSteps(steps, ctx, x, y, w, h, tex, o) {
    /* 그날 그곳에서 찍은 사진은 색을 덧입히지 않고 그대로 보여 준다 */
    if (o.sky && isRealShot(o.sky.date, o.sky.lat + ',' + o.sky.lon, o.sky.slot)) {
      steps.push(function () { drawCover(ctx, tex, x, y, w, h, {}); ctx.restore(); });
      return;
    }
    steps.push(function () {
      var t = skyTextureTransform(o.seed);
      /* 날짜·장소·시간대마다 각도를 살짝 틀고, 구름이 많은 낮·밤 사진은 가끔 위아래도 뒤집는다 */
      var sk = o.sky || {}, at = sk.lat + ',' + sk.lon;
      var k = strHash(String(sk.date || '') + '|' + at + '|' + String(sk.slot || ''));
      var pin = isPinned(sk.date, at) || isRealShot(sk.date, at, sk.slot);
      var tilt = pin ? 0 : [0, 0, -4, -2.5, 2.5, 4][k % 6];
      var vflip = !pin && (sk.slot === 'day' || sk.slot === 'night') && o.cloud >= 50 && (k >> 3) % 3 === 0;
      var grow = tilt ? 1.14 : 1;
      drawCover(ctx, tex, x, y, w, h, { tilt: tilt, vflip: vflip, flip: t.flip, zoom: grow + (t.zoom - 1.16) * 1.5, ox: t.ox * (t.zoom - 1.16) * 6, oy: t.oy * (t.zoom - 1.16) * 4 });
    });
    /* 밤 사진은 밝기를 비슷하게 맞춘다 — 한 장만 훤하면 밤이 낮처럼 튄다 */
    if (o.night) {
      steps.push(function () {
        var lum = photoLum(tex);
        if (lum <= 55) return;
        ctx.save();
        ctx.fillStyle = rgba('#060a16', clamp(1 - 55 / lum, 0, 0.65));
        ctx.fillRect(x, y, w, h);
        ctx.restore();
      });
    }
    /* 해 높이에 맞춰 낮·아침·노을 사진의 빛을 이어 준다 — 해 질 녘엔 따뜻하게, 진 뒤엔 점점 어둡게 */
    var alt = typeof o.sunAlt === 'number' ? o.sunAlt : null;
    if (alt !== null && !o.night) {
      var warm = clamp(1 - Math.abs(alt - 1) / 11, 0, 1) * (1 - 0.6 * clamp(o.cloud / 100, 0, 1));
      var dusk = clamp((3 - alt) / 13, 0, 1) * (o.dawn ? 0.6 : 1);
      if (warm > 0.01 || dusk > 0.01) {
        steps.push(function () {
          ctx.save();
          if (warm > 0.01) {
            var gw = ctx.createLinearGradient(0, y, 0, y + h);
            gw.addColorStop(0, rgba('#5a3d7a', 0.30 * warm));
            gw.addColorStop(0.45, rgba('#d96a4a', 0.42 * warm));
            gw.addColorStop(0.72, rgba('#ff9a3c', 0.70 * warm));
            gw.addColorStop(1, rgba('#c95a2e', 0.50 * warm));
            ctx.globalCompositeOperation = 'soft-light';
            ctx.fillStyle = gw;
            ctx.fillRect(x, y, w, h);
            ctx.globalCompositeOperation = 'source-over';
            var gg = ctx.createLinearGradient(0, y, 0, y + h);
            gg.addColorStop(0.35, rgba('#ff8a45', 0));
            gg.addColorStop(0.75, rgba('#ff8a45', 0.30 * warm));
            gg.addColorStop(1, rgba('#b4553a', 0.20 * warm));
            ctx.fillStyle = gg;
            ctx.fillRect(x, y, w, h);
          }
          if (dusk > 0.01) {
            var gd = ctx.createLinearGradient(0, y, 0, y + h);
            gd.addColorStop(0, rgba('#03060f', 0.96 * dusk));
            gd.addColorStop(1, rgba('#111a33', 0.86 * dusk));
            ctx.globalCompositeOperation = 'source-over';
            ctx.fillStyle = gd;
            ctx.fillRect(x, y, w, h);
          }
          ctx.restore();
        });
      }
    }
    /* 그날 그 시각의 습도로 색을 가른다 — 건조하면 진하고 맑게, 습하면 뿌옇고 연하게 */
    var rh = o.sky && typeof o.sky.rh === 'number' ? o.sky.rh : null;
    var air = (rh === null || o.night) ? 0 : clamp((60 - rh) / 30, -1, 1) * (1 - 0.6 * clamp(o.cloud / 100, 0, 1));
    if (air !== 0) {
      steps.push(function () {
        var g = ctx.createLinearGradient(0, y, 0, y + h);
        ctx.save();
        if (air > 0) {
          ctx.globalCompositeOperation = 'soft-light';
          g.addColorStop(0, rgba('#06246e', 0.35 * air));
          g.addColorStop(1, rgba('#1c5fc4', 0.2 * air));
        } else {
          ctx.globalCompositeOperation = 'screen';
          g.addColorStop(0, rgba('#c9d3df', -0.10 * air));
          g.addColorStop(1, rgba('#e8e4dc', -0.34 * air));
        }
        ctx.fillStyle = g;
        ctx.fillRect(x, y, w, h);
        ctx.restore();
      });
    }
    /* 밤 사진 위에도 그날의 실제 달 (위상·자리), 구름이 짙으면 달무리만 */
    var scene = o.night ? moonScene(o.sky) : null;
    if (scene && scene.alt > 0 && !isWet(o.family, o.precip)) {
      steps.push(function () {
        var pl = moonPlace(scene, x, y, w, h);
        drawMoon(ctx, pl.x, pl.y, w * 0.0205 * clamp(scene.sizeScale || 1, 0.9, 1.1),
          { phase: scene.phase, illum: scene.illum, age: scene.age, waxing: scene.waxing }, {
            lit: mix(o.pal[2], '#dfe8ff', 0.62),
            shadow: mix(o.pal[0], '#0a0e1a', 0.35),
            maria: mix(o.pal[2], '#98a6c4', 0.5)
          }, o.seed, { rot: scene.rot, veil: clamp((o.cloud - 40) / 55, 0, 1) });
      });
    }
    if (o.precip >= 0.2 && (o.family === 'rain' || o.family === 'storm')) {
      steps.push(function () {
        drawRain(ctx, x, y, w, h, { rnd: o.rnd, precip: o.precip, u: o.u, q: o.q, storm: o.family === 'storm', sunX: x + w * 0.5, night: o.night });
      });
    }
    if (o.family === 'snow' && o.precip >= 0.2) {
      steps.push(function () {
        drawSnow(ctx, x, y, w, h, { rnd: o.rnd, precip: o.precip, u: o.u, q: o.q, night: o.night });
      });
    }
    steps.push(function () {
      addGrain(ctx, x, y, w, h, 0.02);
      applyTone(ctx, x, y, w, h, o.tone);
      ctx.restore();
    });
  }

  /**
   * @param {object} sky  서버 페이로드 (palette, slot, cloud, precip, family, seed …)
   * @param {object} opts { flat:boolean, draft:boolean, tone:string }
   */
  /** 동기 렌더 — 단계 목록을 한 번에 실행한다 (테스트·Node·내보내기·초안) */
  function paintSky(ctx, x, y, w, h, sky, opts) {
    var steps = [];
    paintSkySteps(ctx, x, y, w, h, sky, opts, steps, false);
    runSteps(steps);
  }

  /**
   * paintSky 단계 목록 — 무거운 캔버스 연산을 단계(step)로 나눠
   * 동기 렌더(paintSky)와 청크 비동기 렌더(runStepsChunked)가 같은 그림을 그린다.
   */
  function paintSkySteps(ctx, x, y, w, h, sky, opts, steps, chunked) {
    opts = opts || {};
    var u = w / 1080;
    var pal = (sky.palette && sky.palette.length >= 4) ? sky.palette
      : ['#1d2438', '#4a4f72', '#9a7f8f', '#d8b49a'];
    var seed = (sky.seed >>> 0) || 1;
    var rnd = mulberry32(seed);
    var slot = sky.slot || 'day';
    var cloud = typeof sky.cloud === 'number' ? clamp(sky.cloud, 0, 100) : 40;
    var precip = typeof sky.precip === 'number' ? sky.precip : 0;
    var family = sky.family || 'clear';
    var draft = !!opts.draft;
    var night = slot === 'night';
    var warm = slot === 'sunset' || slot === 'dawn';
    var q = draft ? 0.45 : 1;
    var cov0 = cloud / 100;

    /* 자르기 영역도 단계 안에서 건다 — 두 하늘 저장 때 양쪽 영역이 겹쳐 까맣게 되지 않게 */
    steps.push(function () {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
    });

    /* ── 1. 실측 기상·천문 물리 광학 베이스 */
    var pol = pollutionLevel(sky);
    var sunInfo = sunScene(sky);
    var atmo = physicalOptics(sky, slot, sunInfo, pol);
    var pal5 = atmo.stops5;
    pal = [pal5[0], pal5[2], pal5[3], pal5[4]];

    var g = ctx.createLinearGradient(0, y, 0, y + h);
    var keys = [0, 0.28, 0.56, 0.82, 1];
    var STOPS = 16;
    for (var s = 0; s <= STOPS; s++) {
      var t = s / STOPS;
      var seg = 0;
      while (seg < keys.length - 2 && t > keys[seg + 1]) seg++;
      var local = (t - keys[seg]) / (keys[seg + 1] - keys[seg]);
      var eased = seg === 0 ? Math.pow(local, 1.1) : ease(local);
      g.addColorStop(t, mix(pal5[seg], pal5[seg + 1], clamp(eased, 0, 1)));
    }
    steps.push(function () {
        ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h);
    });

    /* ── 1.5 실제 35mm 하늘 사진 바탕 + 물리 대기 그레이딩 (백야일 때는 night-base 대신 박명 톤 반영) */
    var tone = seasonTone(sky, slot);
    tone.top = pal5[0]; tone.topA = (night && !atmo.isWhiteNight) ? 0.24 : 0.44;
    tone.mid = pal5[2]; tone.midA = (night && !atmo.isWhiteNight) ? 0.20 : 0.38;
    tone.low = pal5[4]; tone.lowA = (night && !atmo.isWhiteNight) ? 0.18 : 0.34;
    tone.depth = atmo.zenithMulCol; tone.depthA = atmo.zenithMulA;
    tone.veil = atmo.veilCol; tone.veilA = atmo.veilA; tone.veilMode = 'screen';
    tone.band = atmo.horCol; tone.bandA = (slot === 'dawn' || slot === 'sunset' || atmo.isWhiteNight) ? atmo.horA : 0;
    tone.cloudTop = slot === 'day' ? (atmo.moisture < 0.35 ? '#ffffff' : mix('#ffffff', pal5[3], 0.18)) : mix(pal5[3], '#ffffff', 0.24);
    tone.cloudLow = mix(pal5[4], '#ffffff', slot === 'day' ? 0.42 : 0.15);
    /* 층별 구름 색감 — 하층운 우세면 구름층 자체도 짙은 잿빛·회보라로, 상층운 권운은 노을에 물든다 */
    var lowShade = atmo.lowShade || 0;
    var highWarm = atmo.highWarm || 0;
    tone.shade = null; tone.shadeA = 0;
    if (lowShade > 0.01) {
      tone.cloudTop = mix(tone.cloudTop, '#767391', clamp(0.72 * lowShade, 0, 1));
      tone.cloudLow = mix(tone.cloudLow, '#54516b', clamp(0.78 * lowShade, 0, 1));
      tone.shade = slot === 'day' ? '#696780' : '#574d63';
      tone.shadeA = lowShade * (slot === 'day' ? 0.56 : 0.50);
      /* 차광 시 색 덮개(색상·채도)를 더 진하게 덮어 바탕 사진의 푸른 채도가 남지 않게 */
      tone.topA = tone.topA + (0.84 - tone.topA) * lowShade;
      tone.midA = tone.midA + (0.80 - tone.midA) * lowShade;
      tone.lowA = tone.lowA + (0.74 - tone.lowA) * lowShade;
    }
    if (highWarm > 0.01) {
      var wGlow = slot === 'sunset' ? '#ffad6b' : '#ffbd8c';
      tone.cloudLow = mix(tone.cloudLow, wGlow, clamp(0.34 * highWarm, 0, 1));
      tone.cloudTop = mix(tone.cloudTop, mix(wGlow, '#ffffff', 0.35), clamp(0.18 * highWarm, 0, 1));
    }
    var layerDim = 1 - 0.5 * lowShade;
    var warmLift = 1 + 0.22 * highWarm;

    var band = skyCloudBand(cloud);
    var baseSlot = atmo.isWhiteNight ? 'dawn' : slot;
    var photoId = (opts.photo === false || atmo.isWhiteNight) ? null : photoFor({ slot: slot, family: family, cloud: cloud, precip: precip, seed: seed, date: sky.date, city: sky.city, lat: sky.lat, lon: sky.lon, kp: sky.kp, hour_temp: sky.hour_temp, rh: sky.rh });
    var texId = photoId || skyTextureId(baseSlot, family, cloud, precip);
    if (!photoId && !isWet(family, precip) && band !== 'crisp' && !anyCloudReady()) {
      texId = skyFallbackId(baseSlot, family, cloud, precip);
    }
    var tex = opts.photo === false ? null : SKY_IMG[texId];
    if (!tex || !SKY_OK[texId]) {
      var fbId = skyFallbackId(baseSlot, family, cloud, precip);
      if (fbId !== texId && SKY_IMG[fbId] && SKY_OK[fbId]) { texId = fbId; tex = SKY_IMG[fbId]; }
    }
    var photoReady = !!(photoId && tex && SKY_OK[texId]);
    if (photoReady) {
      LAST_RISEN = 0;
      LAST_OWN_PHOTO = true;
      ownPhotoSteps(steps, ctx, x, y, w, h, tex, { sunAlt: atmo.sunAlt, dawn: slot === 'dawn', night: night, pal: pal, cloud: cloud, sky: sky, tone: opts.tone, seed: seed, rnd: rnd, precip: precip, family: family, u: u, q: q });
      return;
    }
    LAST_OWN_PHOTO = false;

    var hasBase = false;
    var baseCover = function () {
      if (tex && SKY_OK[texId] && (tex.width || tex.naturalWidth)) {
        if (drawCover(ctx, tex, x, y, w, h, skyTextureTransform(seed))) hasBase = true;
      }
    };
    var baseTint = function () {
      if (!hasBase || photoReady) return;
      tintSky(ctx, x, y, w, h, pal, tone);
    };
    var baseZenith = function () {
      if (!hasBase || photoReady || !(atmo.zenithMulA > 0.04)) return;
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      var zm = ctx.createLinearGradient(0, y, 0, y + h * ((night && !atmo.isWhiteNight) ? 0.95 : 0.62));
      zm.addColorStop(0, rgba(atmo.zenithMulCol, clamp(atmo.zenithMulA, 0, 0.46)));
      zm.addColorStop(1, rgba('#ffffff', 0));
      ctx.fillStyle = zm;
      ctx.fillRect(x, y, w, h * ((night && !atmo.isWhiteNight) ? 0.95 : 0.62));
      ctx.restore();
    };
    if (chunked) {
      /* 청크 렌더: 바탕 사진 → 틴트 합성(한 번씩) → 천정 다크닝을 각각 단계로 나눈다 */
      steps.push(baseCover);
      var tintSteps = [];
      tintSkySteps(ctx, x, y, w, h, pal, tone, tintSteps);
      for (var ti = 0; ti < tintSteps.length; ti++) {
        (function (fn) {
          steps.push(function () { if (hasBase && !photoReady) fn(); });
        })(tintSteps[ti]);
      }
      steps.push(baseZenith);
    } else {
      steps.push(function () {
        baseCover();
        baseTint();
        baseZenith();
      });
    }

    if (slot === 'day' && !photoReady && !isWet(family, precip)) {
      steps.push(function () {
        var m = atmo.moisture, clear = 1 - clamp(cloud / 90, 0, 1);
        var top = h * (0.80 - m * 0.55);
        var hz = ctx.createLinearGradient(0, y + top, 0, y + h);
        var col = m > 0.6 ? '#e9e6dc' : (m > 0.3 ? '#d5ecf7' : '#cfe4ff');
        var a = (0.12 + m * 0.90) * (0.35 + clear * 0.65);
        hz.addColorStop(0, rgba(col, 0));
        hz.addColorStop(0.55, rgba(col, a * 0.55));
        hz.addColorStop(1, rgba(col, a));
        ctx.fillStyle = hz;
        ctx.fillRect(x, y + top, w, h - top);
        var dry = clamp(0.55 - m, 0, 0.55) * clear;
        var zg = ctx.createLinearGradient(0, y, 0, y + h * 0.7);
        zg.addColorStop(0, rgba('#03144a', dry * 1.15));
        zg.addColorStop(1, rgba('#03144a', 0));
        ctx.fillStyle = zg;
        ctx.fillRect(x, y, w, h * 0.7);
        if (m > 0.6) { ctx.fillStyle = rgba('#dfe6e8', (m - 0.6) * 0.75 * clear); ctx.fillRect(x, y, w, h); }
      });
    }

    /* 해가 뜬 뒤의 아침 (비·눈 제외) */
    var risen = (slot === 'dawn' && sunInfo && !isWet(family, precip)) ? clamp((sunInfo.alt + 0.6) / 1.8, 0, 1) : 0;
    LAST_RISEN = cloud < 80 ? risen : 0;

    /* ── 2. 태양/달의 자리
       달은 그 시각 그 장소에서 실제로 하늘 어디에 떠 있는지로 자리를 잡는다:
       고도(지평선~천정) → 세로, 동→서 진행(시간각) → 가로, 태양 방향 → 기울기. */
    var side = rnd() < 0.5 ? 0.28 : 0.72;
    var jitter = (rnd() - 0.5) * 0.07;
    var sunPx = slot === 'dawn' ? clamp(0.26 + jitter, 0.16, 0.36)
      : slot === 'sunset' ? clamp(0.74 + jitter, 0.64, 0.84)
      : (sunInfo ? clamp(0.5 + (sunInfo.southern ? -1 : 1) * clamp(sunInfo.ha, -110, 110) / 110 * 0.30, 0.16, 0.84)
                 : clamp(side + jitter, 0.16, 0.84));
    var sunX = x + w * sunPx;
    var sunY, sunR, isMoon = false, mpMoon = null;
    var moonX = 0, moonY = 0, moonR = 0, moonRot = 0, moonVeil = 0, moonShown = false, moonUp = false;
    var scene = (slot === 'night' || slot === 'sunset' || slot === 'dawn') ? moonScene(sky) : null;
    if (slot === 'sunset') { sunY = y + h * 0.74; sunR = w * 0.026 * atmo.sunScale; }
    else if (slot === 'dawn') { sunY = y + h * (0.84 - 0.29 * risen); sunR = w * (0.020 + 0.004 * risen) * atmo.sunScale; }
    else if (slot === 'day') {
      var sAlt = sunInfo ? clamp(sunInfo.alt, 5, 88) : 55;
      var altNorm = clamp((sAlt - 25) / 52, 0, 1);
      sunY = y + h * (0.55 - altNorm * 0.46);
      sunR = w * 0.021 * atmo.sunScale;
    }
    else {
      // 예전 자리(시드 랜덤) — 난수 소비를 그대로 두어 별·구름 배치를 바꾸지 않는다
      sunX = x + w * (0.235 + rnd() * 0.12);
      sunY = y + h * (0.15 + rnd() * 0.11);
      sunR = w * (0.019 + rnd() * 0.003);
      isMoon = true;
      mpMoon = moonPhase(sky.date);
    }
    if (scene) {
      var mpReal = { phase: scene.phase, illum: scene.illum, age: scene.age, waxing: scene.waxing };
      moonUp = scene.alt > 0;
      /* 밤에는 지평선 위에 있을 때만, 박명에는 해가 진 뒤 조금 높이 떠 있을 때만 보인다 */
      moonShown = slot === 'night'
        ? moonUp
        : (moonUp && scene.alt > 4 && scene.sunAlt < -0.9);
      if (moonShown) {
        var pl = moonPlace(scene, x, y, w, h);
        moonX = pl.x; moonY = pl.y;
        moonR = w * 0.0205 * clamp(scene.sizeScale || 1, 0.9, 1.1);   // 근지점·원지점 ±7%
        moonRot = scene.rot;   // 이미 차오름·기움 모두 태양이 있는 밝은 면 방향을 가리킨다
        moonVeil = clamp((cloud - 40) / 55, 0, 1);
        mpMoon = mpReal;
        if (slot === 'night') { sunX = moonX; sunY = moonY; }         // 달빛 산란도 달 자리에서
      } else if (slot === 'night') {
        mpMoon = mpReal;      // 지평선 아래 — 달빛도 없다
      }
    }

    var litColor, shadowColor, glowColor;
    if (warm) {
      litColor = mix(pal[3], '#ffe6bd', 0.5);
      shadowColor = mix(mix(pal[1], pal[0], 0.4), '#5b4a58', 0.28);
      glowColor = mix(pal[3], '#ffb877', 0.35);
    } else if (night) {
      litColor = mix(pal[2], '#a9bde4', 0.45);
      shadowColor = mix(pal[0], '#05070f', 0.45);
      glowColor = mix(pal[2], '#8ea6d8', 0.3);
    } else {
      litColor = mix(pal[3], '#ffffff', 0.66);
      shadowColor = mix(mix(pal[1], pal[0], 0.35), '#75859c', 0.3);
      glowColor = mix(pal[3], '#ffffff', 0.4);
    }

    if (cloud > 60) {
      ctx.fillStyle = rgba(mix(pal[1], '#9aa2ac', 0.55), ((cloud - 60) / 40) * 0.24);
      ctx.fillRect(x, y, w, h);
    }
    var bloomA = (night ? 0.05 : (cloud > 70 ? 0.055 : 0.1)) * layerDim;
    // 구름이 많을수록 태양 원반은 흐려진다 (하층운 두꺼우면 차광으로 더 눌림, 상층운 권운 노을은 보강)
    var sunVis = clamp(1 - cloud / 118, 0.1, 1) * layerDim * warmLift;
    steps.push(function () {
        if (cloud > 60) {
          ctx.fillStyle = rgba(mix(pal[1], '#9aa2ac', 0.55), ((cloud - 60) / 40) * 0.24);
          ctx.fillRect(x, y, w, h);
        }
        /* ── 3. 대기 산란: 태양 쪽 하늘이 밝아지는 넓은 빛 번짐 */
        var bloomA = (night ? 0.05 : (cloud > 70 ? 0.055 : 0.1)) * layerDim;
        // 구름이 많을수록 태양 원반은 흐려진다 (하층운 두꺼우면 차광으로 더 눌림, 상층운 권운 노을은 보강)
        var sunVis = clamp(1 - cloud / 118, 0.1, 1) * layerDim * warmLift;
        flareBand(ctx, sunX, sunY, w * 1.35, h * (warm ? 0.55 : 0.86), glowColor, bloomA);
    });

    /* ── 4. 시간대별 광원 */
    steps.push(function () {
        /* ── 4. 시간대별 광원 */
        if (warm) {
          // 지평선 위로 여러 겹으로 깔리는 난색 글로우
          flareBand(ctx, sunX, y + h * 0.9, w * 0.92, h * 0.16, mix(pal[3], '#ffd9a0', 0.55), 0.42 * layerDim * warmLift);
          flareBand(ctx, sunX, sunY + h * 0.06, w * 0.5, h * 0.11, mix(pal[3], '#fff1d2', 0.7), 0.4 * layerDim * warmLift);
          flareBand(ctx, sunX, y + h * 0.84, w * 1.25, h * 0.045, mix(pal[3], '#fff6e6', 0.8), 0.26 * layerDim * warmLift);
          // 반대편 하늘의 옅은 분홍 띠 (지구 그림자 경계)
          var antiX = x + w - (sunX - x);
          flareBand(ctx, antiX, y + h * 0.62, w * 0.6, h * 0.1, mix(pal[2], '#ff9fbe', 0.42), 0.14 * layerDim * warmLift);

          var wMul = slot === 'dawn' ? 0.66 : 1.0;
          var halo = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 9.5);
          halo.addColorStop(0, rgba(mix(pal[3], '#fff9ed', 0.82), clamp(0.42 * sunVis * wMul, 0, 1)));
          halo.addColorStop(0.18, rgba(mix(pal[3], '#ffe8c2', 0.62), clamp(0.22 * sunVis * wMul, 0, 1)));
          halo.addColorStop(0.52, rgba(mix(pal[3], '#ffdca8', 0.42), clamp(0.07 * sunVis * wMul, 0, 1)));
          halo.addColorStop(1, rgba(mix(pal[3], '#ffdca8', 0.2), 0));
          ctx.save();
          ctx.translate(sunX, sunY);
          ctx.scale(1.18, 0.78);
          ctx.fillStyle = halo;
          ctx.beginPath(); ctx.arc(0, 0, sunR * 9.5, 0, Math.PI * 2); ctx.fill();
          ctx.restore();

          /* 해가 진 뒤 지평선 위에 떠 있는 달 (초저녁 초승달·새벽 반달) — 실제 자리·기울기 */
          if (moonShown) {
            drawMoon(ctx, moonX, moonY, moonR, mpMoon, {
              lit: mix('#fff4e0', pal[3], 0.30),
              shadow: mix(pal[0], '#2a2030', 0.42),
              maria: mix(pal[2], '#b9a7a0', 0.5)
            }, seed, { rot: moonRot, veil: moonVeil });
          }
        } else if (slot === 'day') {
          flareBand(ctx, sunX, sunY, w * 0.48 * atmo.sunScale, h * 0.52 * atmo.sunScale, '#fffdf5', atmo.sunGlowA * sunVis);
          var dh = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 7.5);
          dh.addColorStop(0, 'rgba(255,255,250,' + clamp(0.34 * sunVis, 0, 1).toFixed(3) + ')');
          dh.addColorStop(0.22, 'rgba(255,253,242,' + clamp(0.14 * sunVis, 0, 1).toFixed(3) + ')');
          dh.addColorStop(0.58, 'rgba(255,252,240,' + clamp(0.04 * sunVis, 0, 1).toFixed(3) + ')');
          dh.addColorStop(1, 'rgba(255,252,240,0)');
          ctx.fillStyle = dh;
          ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 7.5, 0, Math.PI * 2); ctx.fill();
          /* dazzling noon sun: small white heart, no hard rim, wide warm bloom (not on wet days) */
          if (!isWet(family, precip)) {
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          var bloom = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 13);
          bloom.addColorStop(0, rgba('#fffdf4', 0.95 * sunVis));
          bloom.addColorStop(0.09, rgba('#fff8e4', 0.70 * sunVis));
          bloom.addColorStop(0.20, rgba('#fff0d2', 0.32 * sunVis));
          bloom.addColorStop(0.45, rgba('#ffeac6', 0.11 * sunVis));
          bloom.addColorStop(1, rgba('#ffeac6', 0));
          ctx.fillStyle = bloom;
          ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 13, 0, Math.PI * 2); ctx.fill();
          var core = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 2.2);
          core.addColorStop(0, rgba('#ffffff', sunVis));
          core.addColorStop(0.35, rgba('#ffffff', 0.92 * sunVis));
          core.addColorStop(0.65, rgba('#fffaec', 0.40 * sunVis));
          core.addColorStop(1, rgba('#fff6e4', 0));
          ctx.fillStyle = core;
          ctx.beginPath(); ctx.arc(sunX, sunY, sunR * 2.2, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
          }
        } else {
          // 달: 실제 위상·기울기. 지평선 아래(altitude ≤ 0)인 시각에는 그리지 않는다.
          // 구름이 많으면 원반이 흐려지고 달무리만 남는다.
          if (isMoon && moonShown && mpMoon) {
            drawMoon(ctx, moonX, moonY, moonR, mpMoon, {
              lit: mix(pal[2], '#dfe8ff', 0.62),
              shadow: mix(pal[0], '#0a0e1a', 0.35),
              maria: mix(pal[2], '#98a6c4', 0.5)
            }, seed, { rot: moonRot, veil: moonVeil });
          }
        }
    });

    /* ── 5. 실제 태양 박명 고도(sunAlt) + 달빛 + 운량 + 광해 기반 천문 성야 */
    var moonIllum = (isMoon && moonUp && mpMoon) ? mpMoon.illum : 0;
    var realSunAlt = sunInfo ? sunInfo.alt : (night ? -24 : (warm ? -4 : 45));
    /* 태양이 -6° 보다 밝으면(백야·낮) 별은 0, -6°~-16° 박명 구간에서 서서히 드러나 -16° 이하 천문박명에서 만개 */
    var darkGate = clamp((-realSunAlt - 5.5) / 10.5, 0, 1);
    var starVis = clamp(darkGate * (1 - cloud / 100) * (1 - moonIllum * (pol === 0 ? 0.42 : 0.58)), 0, 1);

    /* ── 5.4 실제 IAU J2000 은하 좌표 투영 은하수 (그 시각 지평선 위에 떠 있는 실제 구간·각도·코어 유무) */
    var gal = night ? galacticScene(sky, sunInfo, cloud, moonIllum, pol) : { visible: false };
    if (gal.visible && !draft) {
      steps.push(function () {
        if (gal.visible && !draft) {
          var mwA = gal.intensity;
          var mSc = 0.45;
          var mwCv = createCanvas(Math.max(4, Math.round(w * mSc)), Math.max(4, Math.round(h * mSc)));
          var mgCtx = mwCv && mwCv.getContext ? mwCv.getContext('2d') : null;
          var mcx = w * gal.cx, mcy = h * gal.cy;
          var bandW = w * 1.65, bandH = h * (gal.coreUp ? 0.115 : 0.075);
          if (mgCtx) {
            mgCtx.save();
            mgCtx.scale(mSc, mSc);
            mgCtx.translate(mcx, mcy);
            mgCtx.rotate(gal.angle);
            softEllipse(mgCtx, 0, 0, bandW * 0.48, bandH * 0.92, 0, '#cddaf0', 0.15 * mwA, 0.14);
            /* 궁수자리 은하 중심(Galactic Core)이 실제로 지평선 위에 떠 있는 계절·위도에서만 코어 발광이 나타난다 */
            if (gal.coreUp && gal.coreStrength > 0.08) {
              softEllipse(mgCtx, 0, 0, bandW * 0.23, bandH * 0.72, 0, '#e8dccb', 0.13 * gal.coreStrength, 0.18);
            }
            mgCtx.restore();
            var mTile = noiseTile((seed || 1) ^ 0x3355, 256);
            if (mTile) {
              var mPat = mgCtx.createPattern(mTile, 'repeat');
              if (mPat) {
                mgCtx.save();
                mgCtx.globalCompositeOperation = 'destination-in';
                mgCtx.scale(1.4, 1.4);
                mgCtx.fillStyle = mPat;
                mgCtx.fillRect(0, 0, mwCv.width, mwCv.height);
                mgCtx.restore();
              }
            }
            ctx.save();
            ctx.globalCompositeOperation = 'screen';
            ctx.drawImage(mwCv, x, y, w, h);
            ctx.restore();
          }
          ctx.save();
          ctx.translate(x + mcx, y + mcy);
          ctx.rotate(gal.angle);
          var dustCount = Math.round((gal.coreUp ? 820 : 340) * mwA * q);
          for (var k = 0; k < dustCount; k++) {
            var mxs = (rnd() - 0.5) * bandW * 0.96;
            var spread = bandH * Math.sqrt(Math.max(0, 1 - Math.pow(mxs / (bandW * 0.5), 2)));
            var mys = ((rnd() + rnd() - 1) * 1.15) * spread;
            var dr = (0.28 + Math.pow(rnd(), 3.0) * 0.82) * u;
            ctx.beginPath();
            ctx.arc(mxs, mys, dr, 0, Math.PI * 2);
            ctx.fillStyle = rgba(rnd() < 0.35 ? '#d6e4fa' : '#f2efe9', (0.08 + Math.pow(rnd(), 1.8) * 0.36) * mwA);
            ctx.fill();
          }
          ctx.restore();
        }
      });
    }

    /* ── 5.7 GFZ Potsdam 실측 Kp 지수 + 지자기 위도 검증 오로라 (실제로 폭풍이 도달한 밤에만 발현) */
    var aur = night ? auroraScene(sky, sunInfo, cloud, moonIllum, pol) : { visible: false };
    if (aur.visible && !draft) {
      steps.push(function () { drawVerifiedAurora(ctx, x, y, w, h, aur, seed); });
    }

    /* ── 5.9 35mm 핀포인트 성야 (청정 자연 1,100+ 바늘구멍 별 vs 대도시 14개, 인위적 십자 스파이크 없음) */
    var starBase = pol === 2 ? 14 : (pol === 1 ? 145 : 1120);
    if (starVis > 0.02) {
      steps.push(function () {
          var n = Math.round(starBase * starVis * (w / 1080) * (h / 1386) * q);
          var skyTop = y + h * 0.015;
          var skyBottom = y + h * (pol === 2 ? 0.54 : (pol === 1 ? 0.78 : 0.92));
          for (var i = 0; i < n; i++) {
            var sx = x + rnd() * w;
            var sy = skyTop + Math.pow(rnd(), pol === 2 ? 1.4 : 0.96) * (skyBottom - skyTop);
            var depth = 1 - (sy - skyTop) / Math.max(1, (y + h) - skyTop);
            var mag = Math.pow(rnd(), 3.6);
            var rr = (0.32 + mag * (pol === 0 ? 1.25 : 0.92)) * u;
            var sa = clamp((0.12 + Math.pow(rnd(), 1.7) * 0.76) * (0.36 + depth * 0.68) * (0.45 + starVis * 0.55) * (pol === 2 ? 0.65 : 1.05), 0.04, 0.92);
            var temp = rnd();
            var scol = temp < 0.26 ? '#d4e4fc' : (temp < 0.74 ? '#f7f8fa' : '#f5e2cb');
            ctx.beginPath();
            ctx.arc(sx, sy, rr, 0, Math.PI * 2);
            ctx.fillStyle = rgba(scol, sa);
            ctx.fill();
            if (mag > 0.74 && pol !== 2) {
              ctx.beginPath();
              ctx.arc(sx, sy, rr * 2.2, 0, Math.PI * 2);
              ctx.fillStyle = rgba(scol, sa * 0.11);
              ctx.fill();
            }
          }
      });
    }

    /* ── 7. 구름 2층: 검은 배경 실사 구름 텍스처를 시간대 빛깔로 물들여 screen 합성.
       도형 구름은 그리지 않는다 — 텍스처도 바탕도 없을 때만 예전 띠로 대신한다. */
    var plan = (opts.photo === false || photoReady) ? [] : cloudPlan(sky, tone, { moonIllum: moonIllum, lowShade: lowShade });
    var drew = 0;
    if (plan.length) {
      if (chunked) {
        /* 청크 렌더: 구름 한 겹을 텍스처·빛깔·합성 3단계로 나눠 한 단계가 길어지지 않게 */
        for (var ci = 0; ci < plan.length; ci++) {
          var csteps = cloudLayerSteps(ctx, x, y, w, h, plan[ci], q);
          if (!csteps) continue;
          drew++;
          for (var cj = 0; cj < csteps.length; cj++) steps.push(csteps[cj]);
        }
      } else {
        steps.push(function () {
          drew = drawCloudLayers(ctx, x, y, w, h, plan, q);
        });
      }
    }
    steps.push(function () {
      if (!drew && (opts.photo === false || !hasBase)) {
        drawSoftClouds(ctx, x, y, w, h, {
          pal: pal, slot: slot, cloud: cloud, family: family, rnd: rnd, seed: seed,
          sunX: sunX, sunY: sunY, litColor: litColor, shadowColor: shadowColor,
          warm: warm, night: night, q: q, u: u, draft: draft
        });
      }
    });

    if (family === 'rain' || family === 'storm') {
      steps.push(function () {
          ctx.fillStyle = rgba(mix(pal[0], pal[1], 0.5), family === 'storm' ? 0.14 : 0.08);
          ctx.fillRect(x, y, w, h);
      });
    }

    /* ── 7.5 빛공해 — 대도시는 지평선에 따뜻한 스카이글로우, 시골은 빛번짐 없이 더 깊게 */
    if (night && !atmo.isWhiteNight) {
      steps.push(function () {
  if (pol > 0) {
          var gA = (pol === 2 ? 0.16 : 0.06) * (0.55 + cov0 * 0.9);
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          var gband = ctx.createLinearGradient(0, y + h * 0.42, 0, y + h);
          gband.addColorStop(0, rgba('#20263f', 0));
          gband.addColorStop(0.55, rgba(mix('#2c2c48', '#6b5340', 0.45), gA * 0.45));
          gband.addColorStop(1, rgba(pol === 2 ? '#8a6642' : '#4a4356', gA));
          ctx.fillStyle = gband;
          ctx.fillRect(x, y + h * 0.42, w, h * 0.58);
          /* 지평선 아래 한 점에서 퍼지는 둥근 돔 — 도시 불빛이 하늘로 번지는 모양 */
          var domeR = w * (pol === 2 ? 0.98 : 0.7);
          var dg = ctx.createRadialGradient(x + w * 0.5, y + h * 1.02, w * 0.04, x + w * 0.5, y + h * 1.02, domeR);
          dg.addColorStop(0, rgba(pol === 2 ? '#9c7346' : '#544a60', gA * 0.75));
          dg.addColorStop(0.55, rgba(pol === 2 ? '#6a5238' : '#3d3850', gA * 0.28));
          dg.addColorStop(1, rgba('#2a2438', 0));
          ctx.fillStyle = dg;
          ctx.fillRect(x, y + h * 0.45, w, h * 0.55);
          ctx.restore();
        } else {
          /* 시골 — 아래로 갈수록 살짝 가라앉혀 칠흑에 가깝게 */
          ctx.save();
          ctx.globalCompositeOperation = 'multiply';
          var dk = ctx.createLinearGradient(0, y + h * 0.35, 0, y + h);
          dk.addColorStop(0, rgba('#ffffff', 0));
          dk.addColorStop(1, rgba('#b9c6dd', 0.28));
          ctx.fillStyle = dk;
          ctx.fillRect(x, y + h * 0.35, w, h * 0.65);
          ctx.restore();
        }
      });
    }

    /* ── 8. 강수 질감 */
    if (precip >= 0.2 && (family === 'rain' || family === 'storm')) {
      steps.push(function () {
          drawRain(ctx, x, y, w, h, { rnd: rnd, precip: precip, u: u, q: q, storm: family === 'storm', sunX: sunX, night: night });
      });
    }
    if (family === 'snow' && precip > 0.05) {
      steps.push(function () {
          drawSnow(ctx, x, y, w, h, { rnd: rnd, precip: precip, u: u, q: q, night: night });
      });
    }
    if (family === 'fog') {
      steps.push(function () {
          var fg = ctx.createLinearGradient(0, y + h * 0.28, 0, y + h);
          fg.addColorStop(0, rgba('#ffffff', 0));
          fg.addColorStop(0.5, rgba(mix(pal[3], '#ffffff', 0.55), 0.18));
          fg.addColorStop(1, rgba(mix(pal[3], '#ffffff', 0.62), 0.42));
          ctx.fillStyle = fg;
          ctx.fillRect(x, y, w, h);
          for (var f2 = 0; f2 < 5; f2++) {
            flareBand(ctx, x + w * rnd(), y + h * (0.55 + rnd() * 0.4), w * (0.5 + rnd() * 0.5), h * 0.07,
              mix(pal[3], '#ffffff', 0.5), 0.1);
          }
      });
    }

    /* ── 9. 이슬점·수증기·먼지 기반 물리 수평선 대기 소광 */
    var hzA = clamp(atmo.horA * (1 - cov0 * 0.40), 0, 0.32);
    var hzCol = atmo.horCol;
    var hzTop = clamp(atmo.horStart || 0.75, 0.52, 0.88);
    steps.push(function () {
        if (hzA > 0.004) {
          var hz = ctx.createLinearGradient(0, y + h * hzTop, 0, y + h);
          hz.addColorStop(0, rgba(hzCol, 0));
          hz.addColorStop(0.58, rgba(hzCol, hzA * 0.50));
          hz.addColorStop(1, rgba(hzCol, hzA));
          ctx.fillStyle = hz;
          ctx.fillRect(x, y + h * hzTop, w, h * (1 - hzTop));
        }
    });
    /* 시골 낮 — 연무 없이 상단부터 깊은 대비 */
    if (!night && pol === 0) {
      steps.push(function () {
          ctx.save();
          ctx.globalCompositeOperation = 'multiply';
          var cl = ctx.createLinearGradient(0, y, 0, y + h * 0.6);
          cl.addColorStop(0, rgba('#a9c6e8', 0.16 * (1 - 0.7 * lowShade)));
          cl.addColorStop(1, rgba('#ffffff', 0));
          ctx.fillStyle = cl;
          ctx.fillRect(x, y, w, h * 0.6);
          ctx.restore();
      });
    }

    if (risen > 0 && cloud < 20) steps.push(function () {
      /* 구름 없는 아침: 파랑→금빛 하늘과 눈부신 해 */
      var mg = ctx.createLinearGradient(0, y, 0, y + h);
      var a = 0.90 * risen;
      mg.addColorStop(0, rgba('#0f4f9e', a));
      mg.addColorStop(0.26, rgba('#2f7fd0', a));
      mg.addColorStop(0.42, rgba('#86c4e0', a));
      mg.addColorStop(0.54, rgba('#ffe39a', a));
      mg.addColorStop(0.68, rgba('#ffb13d', a));
      mg.addColorStop(0.86, rgba('#c9702c', a));
      mg.addColorStop(1, rgba('#4a3a34', a));
      ctx.fillStyle = mg;
      ctx.fillRect(x, y, w, h);

      var v = sunVis * risen;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      var glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, w * 0.62);
      glow.addColorStop(0, rgba('#ffffff', v));
      glow.addColorStop(0.07, rgba('#fffbe0', v));
      glow.addColorStop(0.14, rgba('#ffdf6a', 0.80 * v));
      glow.addColorStop(0.40, rgba('#ffb52e', 0.30 * v));
      glow.addColorStop(1, rgba('#ffb52e', 0));
      ctx.fillStyle = glow;
      ctx.fillRect(x, y, w, h);
      /* 눈부심: 가늘게 뻗는 빛살 */
      var ray = function (ang, len, wid, al) {
        ctx.save();
        ctx.translate(sunX, sunY);
        ctx.rotate(ang);
        ctx.scale(len, wid);
        var rg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        rg.addColorStop(0, rgba('#fffef2', al * v));
        rg.addColorStop(0.35, rgba('#fff0b0', al * 0.55 * v));
        rg.addColorStop(1, rgba('#ffe080', 0));
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      };
      ray(1.18, w * 1.05, w * 0.055, 0.26);
      ray(1.18, w * 0.75, w * 0.018, 0.34);
      ray(0, w * 0.34, w * 0.020, 0.30);
      var fx = sunX - w * 0.17, fy = sunY - w * 0.23;
      var fl = ctx.createRadialGradient(fx, fy, 0, fx, fy, w * 0.018);
      fl.addColorStop(0, rgba('#b8ff9a', 0.30 * v));
      fl.addColorStop(0.7, rgba('#b8ff9a', 0.24 * v));
      fl.addColorStop(1, rgba('#b8ff9a', 0));
      ctx.fillStyle = fl;
      ctx.beginPath(); ctx.arc(fx, fy, w * 0.018, 0, Math.PI * 2); ctx.fill();
      var disc = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, w * 0.075);
      disc.addColorStop(0, rgba('#ffffff', v));
      disc.addColorStop(0.36, rgba('#ffffff', v));
      disc.addColorStop(0.55, rgba('#fffbe4', 0.75 * v));
      disc.addColorStop(1, rgba('#ffe9a0', 0));
      ctx.fillStyle = disc;
      ctx.beginPath(); ctx.arc(sunX, sunY, w * 0.075, 0, Math.PI * 2); ctx.fill();
      /* 하늘 결: 실사 층운을 아주 옅게 얹어 매끈한 그라데이션을 깬다 */
      if (CLOUD_OK['stratus-a']) {
        ctx.globalAlpha = 0.11 * risen;
        ctx.drawImage(CLOUD_IMG['stratus-a'], x - w * 0.1, y + h * 0.10, w * 1.2, h * 0.62);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    });
    if (risen > 0 && cloud >= 20 && cloud < 80) steps.push(function () {
      /* 구름 있는 아침: 사진의 구름 결은 두고 색만 아침빛으로, 그 위에 해 */
      var cg = ctx.createLinearGradient(0, y, 0, y + h);
      cg.addColorStop(0, '#1f5fae'); cg.addColorStop(0.40, '#5f9fd0'); cg.addColorStop(0.55, '#e8c47c');
      cg.addColorStop(0.75, '#e89a35'); cg.addColorStop(1, '#8a5a30');
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha = 0.88 * risen;
      ctx.fillStyle = cg;
      ctx.fillRect(x, y, w, h);
      ctx.globalAlpha = risen * (1 - clamp((cloud - 20) / 150, 0, 0.4));
      ctx.globalCompositeOperation = 'screen';
      var gl = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, w * 0.60);
      gl.addColorStop(0, 'rgba(255,255,255,1)');
      gl.addColorStop(0.07, 'rgba(255,251,225,0.95)');
      gl.addColorStop(0.17, 'rgba(255,215,110,0.55)');
      gl.addColorStop(0.5, 'rgba(255,180,50,0.18)');
      gl.addColorStop(1, 'rgba(255,180,50,0)');
      ctx.fillStyle = gl;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
    });
    if (risen > 0 && cloud >= 80) steps.push(function () {
      /* 잔뜩 흐린 아침: 구름 너머의 희미한 해 */
      var k = risen * (1 - 0.35 * clamp((cloud - 80) / 20, 0, 1));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      var vg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, w * 0.52);
      vg.addColorStop(0, rgba('#fff6d8', 0.95 * k));
      vg.addColorStop(0.09, rgba('#ffe6a8', 0.75 * k));
      vg.addColorStop(0.30, rgba('#f0b660', 0.34 * k));
      vg.addColorStop(1, rgba('#e09a48', 0));
      ctx.fillStyle = vg;
      ctx.fillRect(x, y, w, h);
      var vd = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, w * 0.038);
      vd.addColorStop(0, rgba('#ffffff', 0.90 * k));
      vd.addColorStop(0.6, rgba('#fffaf0', 0.75 * k));
      vd.addColorStop(1, rgba('#fff0c8', 0));
      ctx.fillStyle = vd;
      ctx.beginPath(); ctx.arc(sunX, sunY, w * 0.038, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });

    /* ── 10. 마감: 비네트 + 그레인 */
    steps.push(function () {
        if (!opts.flat) {
          var vg = ctx.createRadialGradient(x + w * 0.5, y + h * 0.44, Math.min(w, h) * 0.24,
            x + w * 0.5, y + h * 0.54, Math.max(w, h) * 0.82);
          vg.addColorStop(0, 'rgba(0,0,0,0)');
          vg.addColorStop(1, night ? 'rgba(0,0,0,0.42)' : 'rgba(0,0,0,0.3)');
          ctx.fillStyle = vg;
          ctx.fillRect(x, y, w, h);
        }
        addGrain(ctx, x, y, w, h, opts.flat ? 0.028 : 0.04);
    });

    /* ── 11. 톤(색감) — 화면 미리보기와 저장 PNG 가 같은 자리에서 같은 레이어를 얹는다 */
    steps.push(function () {
        /* ── 11. 톤(색감) — 화면 미리보기와 저장 PNG 가 같은 자리에서 같은 레이어를 얹는다 */
        applyTone(ctx, x, y, w, h, opts.tone);

        ctx.restore();
    });
  }

  /* --------------------------------------------------------------- 구름 */

  /*
   * 구름은 '가로로 길게 퍼지는 얇은 띠'로만 그린다.
   *
   * 예전에는 작은 솜덩이(적운)를 수십 개씩 찍어 구름을 만들었는데, 그 둥근 덩어리가
   * 하늘에 붙여 놓은 스티커처럼 보여 가짜 티가 났다. 지금은 둥근 구름 스프라이트를
   * 아예 쓰지 않고, 한 겹이 가로:세로 12:1 이상인 아주 평평한 타원(새털구름·층운)만
   * 겹겹이 깐다. 띠의 개수·길이·두께·농도·높이 범위는 모두 운량에 비례한다.
   */

  /* FBM(다층 노이즈) — 띠의 결. 한 번 만들어 두고 쓴다.
     가로로 늘여 찍기 때문에 알갱이가 아니라 섬유(fiber)처럼 보인다. */
  var NOISE_CACHE = { key: '', cv: null };
  function noiseTile(seed, size) {
    var key = (seed >>> 0) + ':' + size;
    if (NOISE_CACHE.key === key && NOISE_CACHE.cv) return NOISE_CACHE.cv;
    var cv = createCanvas(size, size);
    var g = cv && cv.getContext ? cv.getContext('2d') : null;
    if (!g || !g.createImageData) return null;
    var nr = mulberry32((seed >>> 0) ^ 0x9e3779b9);
    var acc = new Float32Array(size * size);
    var amp = 1, norm = 0;
    for (var oct = 0; oct < 4; oct++) {
      var gn = 4 << oct;                       // 4, 8, 16, 32 격자
      // 이어 붙여도 이음매가 보이지 않게 격자 끝을 처음 값과 맞춘다
      var lat = new Float32Array((gn + 1) * (gn + 1));
      for (var ly = 0; ly <= gn; ly++) {
        for (var lx = 0; lx <= gn; lx++) {
          lat[ly * (gn + 1) + lx] = (ly === gn || lx === gn)
            ? lat[(ly % gn) * (gn + 1) + (lx % gn)]
            : nr();
        }
      }
      for (var y2 = 0; y2 < size; y2++) {
        var fy = y2 / size * gn, y0 = Math.floor(fy), ty = fy - y0;
        var sy2 = ty * ty * (3 - 2 * ty);
        var rowA = y0 * (gn + 1), rowB = (y0 + 1) * (gn + 1);
        for (var x2 = 0; x2 < size; x2++) {
          var fx = x2 / size * gn, x0 = Math.floor(fx), tx = fx - x0;
          var sx2 = tx * tx * (3 - 2 * tx);
          var a0 = lat[rowA + x0], b0 = lat[rowA + x0 + 1];
          var c0 = lat[rowB + x0], d0 = lat[rowB + x0 + 1];
          var top = a0 + (b0 - a0) * sx2, bot = c0 + (d0 - c0) * sx2;
          acc[y2 * size + x2] += (top + (bot - top) * sy2) * amp;
        }
      }
      norm += amp; amp *= 0.52;
    }
    var img = g.createImageData(size, size);
    var d = img.data;
    for (var i = 0; i < acc.length; i++) {
      var v = acc[i] / norm;                    // 0~1
      // 결이 성긴 곳은 알파를 깎아, 띠가 섬유처럼 흩어지게 한다 (0.42 ~ 1)
      var al = Math.pow(clamp((v - 0.20) / 0.60, 0, 1), 1.25);
      var o4 = i * 4;
      d[o4] = d[o4 + 1] = d[o4 + 2] = 255;
      d[o4 + 3] = Math.round((0.26 + al * 0.74) * 255);
    }
    g.putImageData(img, 0, 0);
    NOISE_CACHE.key = key; NOISE_CACHE.cv = cv;
    return cv;
  }

  /**
   * 띠를 한 겹 그린다 — 가운데가 평평하고 가장자리로 아주 길게 사라지는 평평한 타원과
   * 그 위에 겹치는 가느다란 실 몇 가닥. 어느 것도 세로가 가로의 1/6 을 넘지 않으므로
   * 뭉게 덩어리(솜사탕)로 보이지 않는다.
   * rh 는 rw 의 1/12 을 넘지 않는다 (= 띠 자체는 가로:세로 12:1 이상 보장).
   */
  function cloudStroke(ctx, bx, by, rw, rh, a, cTop, cLow, rot, rnd, strands) {
    if (a <= 0.0015 || rw <= 1) return;
    rh = Math.max(0.8, Math.min(rh, rw / 12));
    rnd = rnd || Math.random;

    /* 바탕 — 띠 전체를 아주 옅게 덮는 평평한 타원 (틈을 메운다) */
    softEllipse(ctx, bx, by, rw, rh * 1.2, rot, mix(cTop, cLow, 0.3), a * 0.34, 0.22);

    /* 실 — 길이·두께·높이를 조금씩 달리한 가느다란 가닥을 겹쳐 결을 만든다.
       가닥마다 가로:세로 12:1 이상인 평평한 타원이라 뭉게 덩어리로 보이지 않는다. */
    var n = Math.max(2, strands || 6);
    for (var i = 0; i < n; i++) {
      var off = (rnd() - 0.5) * 2;                     // -1 ~ 1 (띠 안 위치)
      var lenK = 0.45 + 0.55 * Math.sqrt(Math.max(0, 1 - off * off * 0.75));
      var sw = rw * lenK * (0.55 + rnd() * 0.45);
      var sh = Math.min(rh * (0.30 + rnd() * 0.55), sw / 6);   // 가로:세로 6:1 이상 보장
      var sx = bx + rw * off * 0.34;
      var sy = by + rh * (rnd() - 0.5) * 1.9;
      var sa = a * (0.20 + rnd() * 0.34) * (1 - Math.abs(off) * 0.35);
      var sk = Math.abs(off) * 0.5 + rnd() * 0.2;
      softEllipse(ctx, sx, sy, sw, sh, rot + (rnd() - 0.5) * 0.006,
        mix(cTop, cLow, clamp(sk, 0, 1)), sa, 0.26);
    }

    /* 윗면 — 볕을 받아 조금 밝은 실 한 가닥 (구름이 공중에 떠 있는 느낌) */
    softEllipse(ctx, bx, by - rh * 0.6, rw * 0.94, rh * 0.28, rot, cTop, a * 0.13, 0.2);
    /* 아래로 아주 옅게 번지는 바탕 — 띠의 밑면이 하늘에 녹는다 */
    softEllipse(ctx, bx, by + rh * 0.35, rw * 0.9, rh * 1.85, rot, cLow, a * 0.18, 0.06);
  }

  /**
   * 구름 띠 전체. 반해상도 캔버스에 그린 뒤 FBM 결로 알파를 깎고(가로로 크게 늘여
   * 섬유질로), 다시 키워 얹는다 — 타원 하나하나의 테가 사라지고 실제 구름처럼 결이 산다.
   */
  function drawSoftClouds(ctx, x, y, w, h, o) {
    // 초안(드래그 중)은 더 낮은 해상도로 — 손가락을 따라오는 속도가 먼저다
    var sc = o.draft ? 0.4 : 0.55;
    var cc = createCanvas(Math.max(2, Math.round(w * sc)), Math.max(2, Math.round(h * sc)));
    var cctx = cc && cc.getContext ? cc.getContext('2d') : null;
    if (!cctx) { drawCloudBands(ctx, x, y, w, h, o); return; }
    prepareCtx(cctx);
    cctx.scale(sc, sc);
    cctx.translate(-x, -y);
    drawCloudBands(cctx, x, y, w, h, o);

    // FBM 결 — 구름 알파를 가로로 크게 늘인(3.4배 × 세로 0.72배) 얼룩으로 깎는다.
    // 가로로 늘이기 때문에 알갱이가 아니라 실오라기처럼 끊긴다.
    var tile = noiseTile(o.seed || 1, 256);
    if (tile) {
      var pat = cctx.createPattern(tile, 'repeat');
      if (pat) {
        var kx = 3.4, ky = 0.72;
        cctx.save();
        cctx.setTransform(1, 0, 0, 1, 0, 0);
        cctx.globalCompositeOperation = 'destination-in';
        cctx.scale(kx, ky);
        cctx.fillStyle = pat;
        cctx.fillRect(0, 0, Math.ceil(cc.width / kx) + 2, Math.ceil(cc.height / ky) + 2);
        cctx.restore();
      }
    }

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cc, x, y, w, h);
    ctx.restore();
  }

  function drawCloudBands(ctx, x, y, w, h, o) {
    var rnd = o.rnd, u = o.u, q = o.q;
    var cov = clamp(o.cloud / 100, 0, 1);
    if (cov <= 0.015) return;                    // 맑음 — 구름 없음

    var bgTone = mix(o.pal[2], o.pal[3], 0.3);
    // 구름이 하늘을 덮을수록 대비가 낮아진다 (흐린 날 구름은 회색 덩어리)
    var flat = clamp((cov - 0.45) * 1.2, 0, 0.6);
    var lit = mix(o.litColor, bgTone, flat * 0.9);
    var shd = mix(o.shadowColor, bgTone, flat * 0.55);
    var sunX = o.sunX, warm = o.warm, night = o.night;
    var minH = 1.5 * u;
    // 2분할(두 하늘)처럼 폭이 절반인 판에서는 같은 운량이 더 빽빽해 보인다 —
    // 띠 개수를 판 폭에 맞춰 줄여 두 판의 구름 밀도를 같게 맞춘다
    var dens = clamp(Math.sqrt(w / 1080), 0.58, 1);

    function prox(bx) { return clamp(1 - Math.abs(bx - sunX) / (w * 0.85), 0, 1); }
    // 띠의 색: 그림자색 ↔ 볕 받은 색. 해 쪽 띠는 밝게 뜬다
    var bright = night ? '#c3cfe6' : '#ffffff';
    // 흐릴수록 구름은 흰색이 아니라 회색이 된다 (맑은 날 얇은 구름만 하얗다)
    var wb = night ? 1 : (1 - flat * 0.85);
    function bandColor(px, jitter) {
      var p = prox(px);
      var c = mix(shd, lit, clamp(0.42 + jitter * 0.4 + p * 0.22, 0, 1));
      // 낮 구름은 하늘보다 확실히 밝아야 '구름'으로 읽힌다 (밤은 달빛 쪽만 살짝)
      var toB = (night ? 0.10 + p * 0.22 : 0.42 + p * 0.30) * wb;
      return { top: mix(c, bright, toB), low: mix(c, lit, 0.35 + p * 0.4), p: p };
    }

    /* (1) 새털구름 — 하늘 위쪽을 길게 가로지르는 아주 얇은 띠 */
    var hiN = Math.max(2, Math.round((3 + cov * 7) * q * dens));
    for (var i = 0; i < hiN; i++) {
      var cy = y + h * (0.02 + Math.pow(rnd(), 0.72) * (0.40 + cov * 0.16));
      var rw = w * (0.42 + rnd() * 0.55);
      var rh = Math.max(minH, rw * (0.016 + rnd() * 0.026));
      var bx = x + w * (0.5 + (rnd() - 0.5) * 0.8);
      var a = (0.12 + cov * 0.16) * (0.55 + rnd() * 0.7) * (night ? 1 : 1.15);
      var bc = bandColor(bx, rnd());
      cloudStroke(ctx, bx, cy, rw, rh, a, bc.top, bc.low, (rnd() - 0.5) * 0.014, rnd, Math.max(2, Math.round(5 * q)));
    }

    /* (2) 중층 띠 — 운량이 늘수록 하늘 아래쪽까지 띠가 내려온다 */
    var midN = Math.max(2, Math.round((3 + Math.pow(cov, 1.6) * 22 * q) * dens));
    for (var m = 0; m < midN; m++) {
      var my = y + h * (0.05 + Math.pow(rnd(), 0.85) * (0.38 + cov * 0.34));
      var mw = w * (0.40 + rnd() * 0.58);
      var mh = Math.max(minH, mw * (0.02 + rnd() * 0.038));
      var mx = x + w * (0.5 + (rnd() - 0.5) * 0.8);
      var ma = (0.12 + cov * 0.22) * (0.5 + rnd() * 0.8) * (night ? 1 : 1.12);
      var mc = bandColor(mx, rnd());
      cloudStroke(ctx, mx, my, mw, mh, ma, mc.top, mc.low, (rnd() - 0.5) * 0.02, rnd, Math.max(2, Math.round(6 * q)));
      // 볕을 받는 윗면 — 같은 띠의 위 가장자리에 아주 얇은 밝은 결
      if (mc.p > 0.34 && !night) {
        cloudStroke(ctx, mx + mw * (rnd() - 0.5) * 0.2, my - mh * 0.75, mw * (0.45 + rnd() * 0.4),
          mh * (0.3 + rnd() * 0.35), ma * (0.4 + mc.p * 0.5), mix(mc.top, lit, 0.55), mc.top,
          (rnd() - 0.5) * 0.015, rnd, Math.max(2, Math.round(4 * q)));
      }
    }

    /* (3) 층운 — 흐린 날 하늘을 덮는 두꺼운 띠. 천정은 두껍고 지평선 쪽은 얇아진다 */
    if (cov > 0.5) {
      var ov = (cov - 0.5) / 0.5;                 // 0 ~ 1
      var deckCol = night ? mix(o.pal[1], lit, 0.22) : mix(o.pal[2], lit, 0.4);
      var deckDark = mix(deckCol, shade(o.pal[1], -0.22), 0.5);
      // 천정은 무겁고 지평선은 옅다 — 흐린 하늘의 세로 결
      var zg = ctx.createLinearGradient(0, y, 0, y + h * 0.7);
      zg.addColorStop(0, rgba(deckDark, 0.16 * ov));
      zg.addColorStop(1, rgba(deckDark, 0));
      ctx.fillStyle = zg;
      ctx.fillRect(x, y, w, h * 0.7);
      // 전체를 옅게 덮는 베일 — 띠 사이의 틈을 메워 '흐린 하늘'로 만든다
      var vg = ctx.createLinearGradient(0, y, 0, y + h * 0.94);
      vg.addColorStop(0, rgba(mix(deckCol, shd, 0.42), 0.14 * ov));
      vg.addColorStop(0.42, rgba(mix(deckCol, shd, 0.12), 0.1 * ov));
      vg.addColorStop(0.78, rgba(deckCol, 0.035 * ov));
      vg.addColorStop(1, rgba(deckCol, 0));
      ctx.fillStyle = vg;
      ctx.fillRect(x, y, w, h);

      var dn = Math.max(3, Math.round((5 + ov * 9) * q * dens));
      for (var n2 = 0; n2 < dn; n2++) {
        var t = dn > 1 ? n2 / (dn - 1) : 0;
        var ny = y + h * (0.03 + t * (0.70 + ov * 0.22)) + (rnd() - 0.5) * h * 0.03;
        var nw = w * (0.80 + rnd() * 0.75);
        var nh = Math.max(minH * 2, nw * (0.03 + rnd() * 0.038) * (0.8 + ov * 0.7));
        var na = (0.10 + ov * 0.18) * (0.6 + rnd() * 0.6) * (1 - t * 0.3);
        var nc = bandColor(x + w * 0.5, rnd() * 0.5);
        cloudStroke(ctx, x + w * (0.5 + (rnd() - 0.5) * 0.4), ny, nw, nh, na,
          mix(mix(nc.low, deckCol, 0.2), lit, 0.16), mix(mix(nc.low, shd, 0.3), deckDark, 0.35),
          (rnd() - 0.5) * 0.01, rnd, Math.max(3, Math.round(8 * q)));
      }
    }

    /* (4) 폭풍: 운저를 더 낮고 무겁게 */
    if (o.family === 'storm') {
      var stg = ctx.createLinearGradient(0, y + h * 0.12, 0, y + h);
      stg.addColorStop(0, rgba(mix(o.pal[0], '#0a0c14', 0.3), 0.06));
      stg.addColorStop(1, rgba(mix(o.pal[0], '#05060a', 0.55), 0.3));
      ctx.fillStyle = stg;
      ctx.fillRect(x, y + h * 0.12, w, h * 0.88);
      flareBand(ctx, sunX, y + h * 0.68, w * 0.22, h * 0.06, mix(lit, '#ffffff', 0.4), 0.07);
    }
  }

  /* --------------------------------------------------------------- 강수 */

  function drawRain(ctx, x, y, w, h, o) {
    var rnd = o.rnd, u = o.u;
    var n = Math.min(680, Math.round((46 + Math.min(o.precip, 9) * 42) * o.q));
    // 뒤쪽 안개
    var mist = ctx.createLinearGradient(0, y + h * 0.5, 0, y + h);
    mist.addColorStop(0, 'rgba(180,195,215,0)');
    mist.addColorStop(1, 'rgba(180,195,215,0.14)');
    ctx.fillStyle = mist;
    ctx.fillRect(x, y + h * 0.5, w, h * 0.5);

    var slant = -0.16 - rnd() * 0.12;
    for (var i = 0; i < n; i++) {
      var depth = rnd();                     // 0 = 멀리(가늘고 흐림), 1 = 가까이
      var rx = x - w * 0.1 + rnd() * w * 1.2;
      var ry = y + rnd() * h;
      var len = (12 + depth * 46) * u;
      var lw = (0.7 + depth * 1.5) * u;
      var backlit = Math.abs(rx - o.sunX) < w * 0.3 ? 1 : 0;
      var a = (0.05 + depth * 0.14) * (backlit ? 1.6 : 1);
      ctx.strokeStyle = o.night ? 'rgba(198,214,240,' + a.toFixed(3) + ')' : 'rgba(255,255,255,' + a.toFixed(3) + ')';
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx + slant * len * 0.5, ry + len);
      ctx.stroke();
    }
    if (o.storm) {
      // 번개가 지나간 잔광
      var lx = x + w * (0.2 + rnd() * 0.6);
      flareBand(ctx, lx, y + h * 0.42, w * 0.16, h * 0.22, '#dfe8ff', 0.08);
    }
  }

  function drawSnow(ctx, x, y, w, h, o) {
    var rnd = o.rnd, u = o.u;
    var n = Math.min(380, Math.round((80 + o.precip * 18) * o.q));
    for (var i = 0; i < n; i++) {
      var depth = Math.pow(rnd(), 0.6);
      var fx = x + rnd() * w;
      var fy = y + rnd() * h;
      var fr = (0.8 + depth * 3.6) * u;
      var fa = 0.3 + depth * 0.55;
      // 보케: 부드러운 원
      var sg = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
      sg.addColorStop(0, rgba('#ffffff', fa));
      sg.addColorStop(0.55, rgba('#ffffff', fa * 0.75));
      sg.addColorStop(1, rgba('#ffffff', 0));
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(fx, fy, fr, 0, Math.PI * 2); ctx.fill();
    }
    var haze = ctx.createLinearGradient(0, y, 0, y + h);
    haze.addColorStop(0, 'rgba(255,255,255,0.03)');
    haze.addColorStop(1, 'rgba(240,246,255,0.16)');
    ctx.fillStyle = haze;
    ctx.fillRect(x, y, w, h);
  }

  /* ----------------------------------------------------------- 톤 필터 */

  var TONES = ['natural', 'warm', 'cool', 'film'];

  /**
   * 톤 4종 — ctx.filter 없이 순수 캔버스 블렌딩 레이어로만 색을 바꾼다.
   * 화면 미리보기(paintSky)와 저장 PNG(1080×1920)가 같은 코드를 지나므로 결과가 같다.
   *
   *  natural : 오버레이 없음 (기상 기록 그대로의 색)
   *  warm    : 하늘 전체 오렌지 soft-light 2겹 + 지평선 코랄·골드 글로우(screen)
   *  cool    : 하늘 전체 블루 soft-light 2겹 + 상단 딥 네이비·청록 틴트(multiply)
   *  film    : 암부를 차콜로 살짝 들어 올리고(screen) 따뜻한 크림(soft-light),
   *            가장자리 비네팅, 35mm 그레인 2배
   */
  function applyTone(ctx, x, y, w, h, tone) {
    if (!tone || tone === 'natural') return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    if (tone === 'warm') {
      // 1) 하늘 전체 — 따뜻한 오렌지 (soft-light)
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = 'rgba(255,166,77,0.24)';
      ctx.fillRect(x, y, w, h);
      // 2) 아래로 갈수록 진해지는 두 번째 겹 — 눈으로 확실히 따뜻하게
      var wg = ctx.createLinearGradient(0, y, 0, y + h);
      wg.addColorStop(0, 'rgba(255,198,136,0.10)');
      wg.addColorStop(0.55, 'rgba(255,176,96,0.20)');
      wg.addColorStop(1, 'rgba(255,140,52,0.34)');
      ctx.fillStyle = wg;
      ctx.fillRect(x, y, w, h);
      // 3) 지평선의 따뜻한 코랄·골드 글로우 (screen)
      //    반지름(w*0.92)이 하늘 절반을 넘는데 예전에는 아래 40%만 잘라 칠해서
      //    y + h*0.6 자리에 칼로 자른 듯한 가로 절단선이 생겼다.
      //    하늘 전체에 칠하고(경계 없음) 외곽 stop 을 0 으로 두어 하늘 안에서 자연히 사라진다.
      ctx.globalCompositeOperation = 'screen';
      var wglow = ctx.createRadialGradient(x + w * 0.5, y + h * 0.97, 0, x + w * 0.5, y + h * 0.97, w * 0.92);
      wglow.addColorStop(0, 'rgba(255,132,84,0.17)');
      wglow.addColorStop(0.42, 'rgba(255,178,112,0.082)');
      wglow.addColorStop(0.74, 'rgba(255,196,124,0.026)');
      wglow.addColorStop(1, 'rgba(255,206,132,0)');
      ctx.fillStyle = wglow;
      ctx.fillRect(x, y, w, h);
    } else if (tone === 'cool') {
      // 1) 하늘 전체 — 서늘한 블루 (soft-light)
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = 'rgba(72,138,255,0.24)';
      ctx.fillRect(x, y, w, h);
      // 2) 위로 갈수록 차가운 두 번째 겹
      var cg = ctx.createLinearGradient(0, y, 0, y + h);
      cg.addColorStop(0, 'rgba(58,116,255,0.28)');
      cg.addColorStop(0.6, 'rgba(84,158,255,0.12)');
      cg.addColorStop(1, 'rgba(104,186,255,0.04)');
      ctx.fillStyle = cg;
      ctx.fillRect(x, y, w, h);
      // 3) 상단 딥 네이비·청록 틴트 (multiply)
      ctx.globalCompositeOperation = 'multiply';
      var ctop = ctx.createLinearGradient(0, y, 0, y + h * 0.66);
      ctop.addColorStop(0, 'rgba(18,38,92,0.16)');
      ctop.addColorStop(0.6, 'rgba(14,56,72,0.10)');
      ctop.addColorStop(1, 'rgba(14,56,72,0)');
      ctx.fillStyle = ctop;
      ctx.fillRect(x, y, w, h * 0.66);
    } else if (tone === 'film') {
      // 1) 암부 매트 — 완전 검정으로 떨어지지 않게 맷 차콜을 screen 으로 살짝 올린다
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = 'rgba(38,32,46,0.22)';
      ctx.fillRect(x, y, w, h);
      // 2) 따뜻한 빈티지 크림 틴트
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = 'rgba(255,214,170,0.16)';
      ctx.fillRect(x, y, w, h);
      // 3) 가장자리 비네팅
      ctx.globalCompositeOperation = 'source-over';
      var vg = ctx.createRadialGradient(x + w * 0.5, y + h * 0.46, Math.min(w, h) * 0.30,
        x + w * 0.5, y + h * 0.52, Math.max(w, h) * 0.74);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(0.7, 'rgba(16,12,18,0.10)');
      vg.addColorStop(1, 'rgba(14,10,16,0.34)');
      ctx.fillStyle = vg;
      ctx.fillRect(x, y, w, h);
      // 4) 35mm 필름 그레인 — 기본 입자의 2배
      addGrain(ctx, x, y, w, h, 0.04);
    }
    ctx.restore();
  }

  /* ------------------------------------------------------- 포스터(9:16) */

  function drawStory(ctx, w, h, sky, opts) {
    var steps = [];
    drawStorySteps(ctx, w, h, sky, opts, steps, false);
    runSteps(steps);
  }

  /**
   * drawStory 단계 목록 — 하늘(구름 한 겹 단위까지)과 글자/패널 블록을 단계로 나눈다.
   * 동기(drawStory)와 청크 비동기(runStepsChunked)가 같은 단계 순서를 그대로 실행한다.
   */
  function drawStorySteps(ctx, w, h, sky, opts, steps, chunked) {
    opts = opts || {};
    prepareCtx(ctx);
    if (opts.draft) { try { ctx.imageSmoothingQuality = 'low'; } catch (e) { /* noop */ } }
    var L = opts.L || {};
    var u = w / 1080;
    var feed = opts.layout === 'feed';        // 4:5 인스타 피드 — 정보 박스를 조금 더 쓰고 하늘을 덜 쓴다
    var panelH = Math.round(h * (feed ? 0.335 : 0.278));
    var skyH = h - panelH;
    var ink = '#F2EDE2';
    var dim = 'rgba(242,237,226,0.55)';
    var note = String(opts.note || '').trim();
    var pad = 64 * u;
    var metaY = skyH - 124 * u;

    if (chunked) {
      paintSkySteps(ctx, 0, 0, w, skyH, sky, { tone: opts.tone, draft: opts.draft, photo: opts.photo }, steps, true);
    } else {
      steps.push(function () {
        paintSky(ctx, 0, 0, w, skyH, sky, { tone: opts.tone, draft: opts.draft, photo: opts.photo });
      });
    }

    /* 1) 하늘 위 스크림 + 상단 워드마크/판번호 */
    steps.push(function () {
        var isNightStory = (sky && sky.slot) === 'night';
        var scrimStart = isNightStory ? 0.58 : (LAST_OWN_PHOTO ? 0.68 : (LAST_RISEN > 0.5 ? 0.70 : 0.42));
        var sg = ctx.createLinearGradient(0, skyH * scrimStart, 0, skyH);
        var onPhoto = LAST_OWN_PHOTO && !isNightStory;
        sg.addColorStop(0, 'rgba(0,0,0,0)');
        sg.addColorStop(0.55, isNightStory ? 'rgba(4,7,14,0.10)' : (onPhoto ? 'rgba(6,10,18,0.22)' : 'rgba(6,10,18,0.18)'));
        sg.addColorStop(1, isNightStory ? 'rgba(3,5,11,0.34)' : (onPhoto ? 'rgba(4,8,16,0.48)' : 'rgba(4,8,16,0.56)'));
        ctx.fillStyle = sg;
        ctx.fillRect(0, skyH * scrimStart, w, skyH * (1 - scrimStart));

        /* 밝은 사진 위에서도 로고·판번호가 읽히게 위쪽에 옅은 그늘 */
        if (LAST_OWN_PHOTO && !isNightStory) {
          var tg = ctx.createLinearGradient(0, 0, 0, 190 * u);
          tg.addColorStop(0, 'rgba(6,10,18,0.28)');
          tg.addColorStop(0.55, 'rgba(6,10,18,0.14)');
          tg.addColorStop(1, 'rgba(6,10,18,0)');
          ctx.fillStyle = tg;
          ctx.fillRect(0, 0, w, 190 * u);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.97)';
        setFont(ctx, F.mono, 26 * u, 600);
        if (!opts.draft) setTextShadow(ctx);
        fillSpaced(ctx, 'SKYARCHIVE', pad, 92 * u, 6 * u, 'left');
        clearTextShadow(ctx);
        ctx.fillStyle = 'rgba(255,255,255,0.42)';
        ctx.fillRect(pad, 112 * u, 152 * u, 1.2 * u);
        ctx.fillStyle = 'rgba(255,255,255,0.86)';
        setFont(ctx, F.mono, 24 * u, 600);
        if (!opts.draft) setTextShadow(ctx);
        fillSpaced(ctx, sky.plate_no || '', w - pad, 92 * u, 2.2 * u, 'right');
        if (opts.tag) {
          ctx.fillStyle = 'rgba(255,255,255,0.9)';
          setFont(ctx, F.mono, 20 * u, 600);
          fillSpaced(ctx, opts.tag, pad, 142 * u, 2.6 * u, 'left');
        }
        clearTextShadow(ctx);
    });

    /* 2) 감성 한 줄 + 도시명 */
    steps.push(function () {
        /* 영문 가독성 — 굵기 300→500 · 크기 38→42 · 자간을 살짝 넓히고 다크 섀도우 */
        var quoteSize = 42 * u;
        setFont(ctx, F.sans, quoteSize, 500);
        var qLines = wrapLines(ctx, note || sky.quote || '', w * 0.86, 3);
        var citySize = 104 * u;
        var cityY = metaY - 54 * u;
        var qBottom = cityY - citySize * 1.26;

        ctx.fillStyle = 'rgba(255,255,255,0.98)';
        ctx.textAlign = 'center';
        if (!opts.draft) setTextShadow(ctx);
        for (var li = 0; li < qLines.length; li++) {
          ctx.fillText(qLines[li], w / 2, qBottom - (qLines.length - 1 - li) * (quoteSize * 1.48));
        }

        ctx.fillStyle = '#FFFFFF';
        setFont(ctx, F.serif, citySize, 600);
        setTracking(ctx, 1.6 * u);
        var cityName = String(sky.city || '').trim() || '—';
        var cw = ctx.measureText(cityName).width;
        if (cw > w * 0.86) {
          citySize = citySize * (w * 0.86) / cw;
          setFont(ctx, F.serif, citySize, 600);
        }
        if (!opts.draft) setTextShadow(ctx);
        ctx.fillText(cityName, w / 2, cityY);
        setTracking(ctx, 0);
    });

    /* 3) 시간대·날씨·국가·시각 한 줄 */
    steps.push(function () {
        ctx.fillStyle = 'rgba(255,255,255,0.96)';
        setFont(ctx, F.mono, 28 * u, 500);
        var partsMet = [sky.slot_label, sky.weather, sky.country, sky.hour_label].filter(function (x) { return !!x; });
        var metLine = partsMet.join(' · ');
        if (measureSpaced(ctx, metLine, 2.4 * u) > w * 0.88) setFont(ctx, F.mono, 24 * u, 500);
        if (!opts.draft) setTextShadow(ctx);
        fillSpaced(ctx, metLine, w / 2, metaY, 2.4 * u, 'center');
        clearTextShadow(ctx);
        ctx.textAlign = 'left';
    });

    /* 4) 하단 정보 패널 바탕 + 날짜 */
    steps.push(function () {
        var panelBase = mix(sky.palette[0], '#07080A', 0.87);
        ctx.fillStyle = panelBase;
        ctx.fillRect(0, skyH, w, panelH);
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(pad, skyH, w - pad * 2, 1 * u);

        var dateY = skyH + Math.round(panelH * (feed ? 0.16 : 0.17));
        ctx.fillStyle = ink;
        setFont(ctx, F.mono, 42 * u, 600);
        fillSpaced(ctx, sky.date_label || '', pad, dateY, 2.4 * u, 'left');
        ctx.fillStyle = 'rgba(242,237,226,0.66)';
        setFont(ctx, F.mono, 26 * u, 500);
        fillSpaced(ctx, sky.date_full || '', w - pad, dateY, 1.1 * u, 'right');

        var ruleY = dateY + 32 * u;
        ctx.fillStyle = 'rgba(255,255,255,0.10)';
        ctx.fillRect(pad, ruleY, w - pad * 2, 1 * u);
    });

    /* 5) 핵심 세 항목 — 기온 · 운량/강수 · 일출/일몰 */
    steps.push(function () {
        /* 핵심 세 항목 — 기온 · 운량/강수 · 일출/일몰. 라벨·수치를 크게(23u→29u · 35u→44u)
           키워 모바일 미리보기와 저장 이미지 모두에서 또렷하게 읽히게 한다. */
        var spec = [
          [L.temp || 'THIS HOUR',
            fmtTemp(sky.hour_temp != null ? sky.hour_temp : sky.temp_max),
            (L.highlow || 'HIGH / LOW') + ' ' + fmtTemp(sky.temp_max) + ' / ' + fmtTemp(sky.temp_min)],
          [L.cloudprecip || 'CLOUD / RAIN',
            (sky.cloud == null ? '—' : Math.round(sky.cloud) + '%') + ' · ' + fmtNum(sky.precip, 1) + 'mm'],
          [L.sun || 'SUNRISE / SUNSET',
            (sky.sunrise || '--:--') + ' / ' + (sky.sunset || '--:--')]
        ];
        var colW = (w - pad * 2) / 3;
        var gridY = skyH + Math.round(panelH * 0.40);
        var labSize = 29 * u;
        var valSize = 44 * u;
        for (var k = 0; k < spec.length; k++) {
          var gx = pad + colW * k;
          ctx.fillStyle = 'rgba(242,237,226,0.66)';
          setFont(ctx, F.mono, labSize, 600);
          var labW = measureSpaced(ctx, spec[k][0], 1.4 * u);
          if (labW > colW * 0.96) labSize = Math.min(labSize, labSize * (colW * 0.96) / labW);
          setFont(ctx, F.mono, labSize, 600);
          fillSpaced(ctx, spec[k][0], gx, gridY, 1.4 * u, 'left');
          ctx.fillStyle = ink;
          setFont(ctx, F.mono, valSize, 600);
          var valW = ctx.measureText(spec[k][1]).width;
          var valSpan = measureSpaced(ctx, spec[k][1], 0.6 * u); if (valSpan > colW * 0.86) setFont(ctx, F.mono, valSize * (colW * 0.86) / valSpan, 600);
          fillSpaced(ctx, spec[k][1], gx, gridY + 56 * u, 0.6 * u, 'left');
          if (spec[k][2]) {
            ctx.fillStyle = 'rgba(242,237,226,0.56)';
            setFont(ctx, F.mono, 22 * u, 500);
            var subW = measureSpaced(ctx, spec[k][2], 0.8 * u);
            if (subW > colW * 0.98) setFont(ctx, F.mono, 22 * u * (colW * 0.98) / subW, 500);
            fillSpaced(ctx, spec[k][2], gx, gridY + 96 * u, 0.8 * u, 'left');
          }
        }
    });

    /* 6) 관측 근거 — 어느 시각의 어떤 기록으로 그렸는지 */
    steps.push(function () {
        /* 사진을 쓴 하늘이면, 그곳에서 찍은 사진이 아니라고 적는다 */
        var note = String(sky.photo_note || '').trim();
        if (note) {
          var noteSize = 26 * u;
          setFont(ctx, F.sans, noteSize, 400);
          var noteW = ctx.measureText(note).width;
          if (noteW > w - pad * 2) setFont(ctx, F.sans, noteSize * (w - pad * 2) / noteW, 400);
          ctx.fillStyle = 'rgba(242,237,226,0.82)';
          ctx.textAlign = 'left';
          ctx.fillText(note, pad, h - 130 * u);
        }
        /* 관측 근거 — 어느 시각의 어떤 기록으로 그렸는지 */
        var prov = String(sky.provenance || '').trim();
        if (prov) {
          var provY = h - 92 * u;   // 출처는 아래 끝에 붙인다
          ctx.fillStyle = 'rgba(255,255,255,0.10)';
          ctx.fillRect(pad, provY - 18 * u, w - pad * 2, 1 * u);
          var provSize = 20 * u;
          setFont(ctx, F.mono, provSize, 600);
          var provW = measureSpaced(ctx, prov, 1.1 * u);
          if (provW > w - pad * 2) {
            provSize = provSize * (w - pad * 2) / provW;
            setFont(ctx, F.mono, provSize, 600);
          }
          ctx.fillStyle = 'rgba(242,237,226,0.68)';
          fillSpaced(ctx, prov, pad, provY + 28 * u, 1.1 * u, 'left');
        }
    });

    /* 7) 바이럴 워터마크·출처 */
    steps.push(function () {
        if (opts.watermark !== false) {
          // 바이럴 워터마크 — 저장한 이미지에 사이트 주소가 함께 찍힌다
          var wm = String(sky.watermark || opts.watermarkText || 'SkyArchive').trim();
          var wmSize = 19 * u;
          setFont(ctx, F.mono, wmSize, 600);
          var wmW = measureSpaced(ctx, wm, 0.7 * u);
          var wmMax = (w - pad * 2) * 0.44;
          if (wmW > wmMax) {
            wmSize = wmSize * wmMax / wmW;
            setFont(ctx, F.mono, wmSize, 600);
          }
          ctx.fillStyle = 'rgba(242,237,226,0.62)';
          fillSpaced(ctx, wm, pad, h - 26 * u, 0.7 * u, 'left');
          // 출처 — 기상 관측 기록 기반 재구성 (Open-Meteo · CC BY 4.0)
          var credit = String(sky.credit || 'DATA · OPEN-METEO').trim();
          var crSize = 18 * u;
          setFont(ctx, F.mono, crSize, 600);
          var crW = measureSpaced(ctx, credit, 1.1 * u);
          var crMax = (w - pad * 2) * 0.52;
          if (crW > crMax) {
            crSize = crSize * crMax / crW;
            setFont(ctx, F.mono, crSize, 600);
          }
          ctx.fillStyle = 'rgba(242,237,226,0.52)';
          fillSpaced(ctx, credit, w - pad, h - 26 * u, 1.1 * u, 'right');
        }
    });
  }

  function buildStorySteps(ctx, w, h, sky, opts) {
    var steps = [];
    drawStorySteps(ctx, w, h, sky, opts, steps, true);
    return steps;
  }


  /* ------------------------------------------------------------ 두 하늘 */

  function drawDuo(ctx, w, h, a, b, optsA, optsB, L) {
    var steps = [];
    drawDuoSteps(ctx, w, h, a, b, optsA, optsB, L, steps, false);
    runSteps(steps);
  }

  function drawDuoSteps(ctx, w, h, a, b, optsA, optsB, L, steps, chunked) {
    L = L || {};
    prepareCtx(ctx);
    var half = Math.round(w / 2);
    if (chunked) {
      paintSkySteps(ctx, 0, 0, half, h, a, { tone: (optsA || {}).tone }, steps, true);
      paintSkySteps(ctx, half, 0, w - half, h, b, { tone: (optsB || {}).tone }, steps, true);
    } else {
      steps.push(function () {
        paintSky(ctx, 0, 0, half, h, a, { tone: (optsA || {}).tone });
        paintSky(ctx, half, 0, w - half, h, b, { tone: (optsB || {}).tone });
      });
    }
    steps.push(function () {
        var items = [[a, optsA || {}, 0, half], [b, optsB || {}, half, w - half]];
        for (var i = 0; i < items.length; i++) {
          var sky = items[i][0], ox = items[i][2], iw = items[i][3], o = items[i][1];
          var sgm = ctx.createLinearGradient(0, h * 0.5, 0, h);
          sgm.addColorStop(0, 'rgba(0,0,0,0)');
          sgm.addColorStop(0.55, 'rgba(6,10,18,0.22)');
          sgm.addColorStop(1, 'rgba(4,8,16,0.66)');
          ctx.fillStyle = sgm;
          ctx.fillRect(ox, h * 0.5, iw, h * 0.5);

          ctx.fillStyle = '#FFFFFF';
          setFont(ctx, F.serif, 44, 600);
          setTracking(ctx, 1.2);
          ctx.textAlign = 'center';
          var nm = String(sky.city || '').trim() || '—';
          var nmW = ctx.measureText(nm).width;
          if (nmW > iw * 0.82) setFont(ctx, F.serif, 44 * (iw * 0.82) / nmW, 600);
          setTextShadow(ctx);
          ctx.fillText(nm, ox + iw / 2, h - 250);
          setTracking(ctx, 0);

          ctx.fillStyle = 'rgba(255,255,255,0.92)';
          setFont(ctx, F.mono, 18, 500);
          setTextShadow(ctx);
          fillSpaced(ctx, (sky.slot_label || '') + ' · ' + (sky.weather || ''), ox + iw / 2, h - 210, 1.8, 'center');
          fillSpaced(ctx, fmtTemp(sky.hour_temp != null ? sky.hour_temp : sky.temp_max) + ' / ' + fmtTemp(sky.temp_min), ox + iw / 2, h - 180, 1.4, 'center');
          ctx.fillStyle = 'rgba(255,255,255,0.72)';
          setFont(ctx, F.mono, 17, 500);
          fillSpaced(ctx, (sky.date_label || '') + (sky.hour_label ? ' · ' + sky.hour_label : ''), ox + iw / 2, h - 138, 2.2, 'center');
          var nt = String(o.note || '').trim();
          if (nt) {
            ctx.fillStyle = 'rgba(255,255,255,0.88)';
            setFont(ctx, F.sans, 20, 500);
            ctx.fillText(nt, ox + iw / 2, h - 102);
          }
          clearTextShadow(ctx);
          ctx.textAlign = 'left';
        }
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.fillRect(half - 0.5, 0, 1, h);
        var wm = String((a && a.watermark) || 'SkyArchive');
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        setFont(ctx, F.mono, 16, 600);
        fillSpaced(ctx, wm, w / 2, h - 40, 0.8, 'center');
        ctx.fillStyle = 'rgba(255,255,255,0.46)';
        setFont(ctx, F.mono, 12.5, 600);
        fillSpaced(ctx, 'DATA · OPEN-METEO', w - 20, h - 40, 1.2, 'right');
    });
  }

  function buildDuoSteps(ctx, w, h, a, b, optsA, optsB, L) {
    var steps = [];
    drawDuoSteps(ctx, w, h, a, b, optsA, optsB, L, steps, true);
    return steps;
  }


  /* --------------------------------------------------------- 인쇄용 A4 */

  /* 참고: A4·잠금화면 렌더러는 지금 화면(미니멀 UI)에서 쓰지 않는다.
     인쇄물 판매를 다시 붙일 때를 위해 남겨 둔 것으로, 앱에서는 호출하지 않는다. */
  function drawA4(ctx, w, h, sky, opts, L) {
    opts = opts || {};
    prepareCtx(ctx);
    L = L || {};
    var paper = '#F7F3EA';
    var ink = '#171610', dim = 'rgba(23,22,16,0.55)';
    var pad = Math.round(w * 0.078);
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);

    var pw = w - pad * 2;
    var skyH = Math.round(pw * 1.02);
    paintSky(ctx, pad, pad, pw, skyH, sky, { flat: true, tone: opts.tone });

    var y = pad + skyH;

    ctx.fillStyle = ink;
    setFont(ctx, F.serif, 86, 400);
    var cityName = String(sky.city || '').trim() || '—';
    ctx.fillText(cityName, pad, y + 118);
    var cw2 = ctx.measureText(cityName).width;
    ctx.fillStyle = dim;
    setFont(ctx, F.mono, 21, 400);
    fillSpaced(ctx, (sky.slot_label || '') + '  ·  ' + (sky.weather || ''), pad + cw2 + 26, y + 112, 2, 'left');

    ctx.fillStyle = dim;
    setFont(ctx, F.mono, 23, 400);
    fillSpaced(ctx, sky.date_full || sky.date_label || '', pad, y + 164, 1.4, 'left');
    var prov = String(sky.provenance || '').trim();
    if (prov) {
      var provSize = 15;
      setFont(ctx, F.mono, provSize, 400);
      var provW = measureSpaced(ctx, prov, 1);
      var provMax = pw * 0.52;
      if (provW > provMax) {
        provSize = provSize * provMax / provW;
        setFont(ctx, F.mono, provSize, 400);
      }
      fillSpaced(ctx, prov, w - pad, y + 164, 1, 'right');
    }

    ctx.fillStyle = ink;
    setFont(ctx, F.sans, 28, 300);
    var ql = wrapLines(ctx, sky.quote || '', pw * 0.86, 2);
    for (var i = 0; i < ql.length; i++) ctx.fillText(ql[i], pad, y + 222 + i * 42);

    var spec = [
      ['MAX', fmtTemp(sky.temp_max)], ['MIN', fmtTemp(sky.temp_min)],
      ['CLOUD', (sky.cloud == null ? '—' : Math.round(sky.cloud) + '%')],
      ['PRECIP', fmtNum(sky.precip, 1) + 'mm'],
      ['WIND', fmtNum(sky.wind, 1) + 'km/h'],
      ['SUNRISE', sky.sunrise || '--:--'], ['SUNSET', sky.sunset || '--:--'],
      ['COORD', sky.coord_label || '—']
    ];
    var sy = h - 248;
    var cwid = pw / 4;
    for (var k = 0; k < spec.length; k++) {
      var col = k % 4, rowi = Math.floor(k / 4);
      var gx = pad + col * cwid;
      var gy = sy + rowi * 74;
      ctx.fillStyle = dim;
      setFont(ctx, F.mono, 14, 400);
      fillSpaced(ctx, spec[k][0], gx, gy, 1.8, 'left');
      ctx.fillStyle = ink;
      setFont(ctx, F.mono, 23, 400);
      ctx.fillText(spec[k][1], gx, gy + 28);
    }

    ctx.fillStyle = 'rgba(23,22,16,0.16)';
    ctx.fillRect(pad, h - 96, pw, 1);
    ctx.fillStyle = dim;
    setFont(ctx, F.mono, 15, 400);
    fillSpaced(ctx, 'SKYARCHIVE', pad, h - 62, 4.4, 'left');
    fillSpaced(ctx, sky.plate_no || '', w - pad, h - 62, 2, 'right');

    if (opts.watermark) {
      ctx.fillStyle = 'rgba(242,237,226,0.55)';
      setFont(ctx, F.serif, 26, 400);
      ctx.textAlign = 'right';
      ctx.fillText('SkyArchive', w - pad, pad + skyH - 24);
      ctx.textAlign = 'left';
    }
  }

  /* ------------------------------------------------------- 잠금화면 시안 */

  function drawLock(ctx, w, h, sky, opts) {
    opts = opts || {};
    prepareCtx(ctx);
    paintSky(ctx, 0, 0, w, h, sky, { tone: opts.tone });
    var sg = ctx.createLinearGradient(0, h * 0.55, 0, h);
    sg.addColorStop(0, 'rgba(0,0,0,0)');
    sg.addColorStop(1, 'rgba(0,0,0,0.5)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, h * 0.55, w, h * 0.45);

    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    setFont(ctx, F.mono, 22, 400);
    fillSpaced(ctx, 'SKYARCHIVE', w / 2, 470, 7, 'center');

    ctx.fillStyle = '#FFFFFF';
    setFont(ctx, F.serif, 96, 400);
    ctx.textAlign = 'center';
    ctx.fillText(String(sky.city || '').trim() || '—', w / 2, h - 520);

    setFont(ctx, F.sans, 30, 300);
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    var ql = wrapLines(ctx, sky.quote || '', w * 0.78, 2);
    for (var i = 0; i < ql.length; i++) ctx.fillText(ql[i], w / 2, h - 430 + i * 44);

    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    setFont(ctx, F.mono, 20, 400);
    fillSpaced(ctx, (sky.date_label || '') + '   ' + (sky.slot_label || ''), w / 2, h - 300, 3, 'center');
    fillSpaced(ctx, (sky.sunrise || '') + '  →  ' + (sky.sunset || ''), w / 2, h - 264, 3, 'center');
    ctx.textAlign = 'left';
  }

  var api = {
    paintSky: paintSky,
    prepareCtx: prepareCtx,
    moonPhase: moonPhase,
    drawMoon: drawMoon,
    drawStory: drawStory,
    drawDuo: drawDuo,
    buildStorySteps: buildStorySteps,
    buildDuoSteps: buildDuoSteps,
    runStepsChunked: runStepsChunked,
    drawA4: drawA4,
    drawLock: drawLock,
    applyTone: applyTone,
    onReady: onReady,
    preloadSkies: preloadSkies,
    preloadClouds: preloadClouds,
    cloudIdsFor: cloudIdsFor,
    textureFor: textureFor,
    usesPhoto: function (sky) { return !!photoFor(sky); },
    isRealShot: function (sky) { return !!sky && isRealShot(sky.date, sky.lat + ',' + sky.lon, sky.slot); },
    SKIES: SKIES,
    CLOUDS: CLOUD_IDS,
    fmtTemp: fmtTemp,
    fmtNum: fmtNum,
    TONES: TONES,
    FONTS: F,
    _internal: {
      mulberry32: mulberry32, mix: mix, rgba: rgba, softEllipse: softEllipse,
      setSkyImage: setSkyImage, setCloudImage: setCloudImage,
      skyTextureId: skyTextureId, skyTextureClass: skyTextureClass,
      skyTextureTransform: skyTextureTransform, skyFallbackId: skyFallbackId,
      skyCloudBand: skyCloudBand, seasonTone: seasonTone, cloudPlan: cloudPlan,
      pollutionLevel: pollutionLevel, POLLUTION_LEVELS: POLLUTION_LEVELS,
      cloudLightFor: cloudLightFor, cloudIdsFor: cloudIdsFor, hslHex: hslHex,
      drawCloudLayers: drawCloudLayers,
      /* 천문 위치 — 테스트·점검용 */
      norm360: norm360, tzOffsetMin: tzOffsetMin, localMs: localMs, julianDay: julianDay,
      sunEquatorial: sunEquatorial, moonEquatorial: moonEquatorial, altAzOf: altAzOf,
      brightLimbAngle: brightLimbAngle, moonScene: moonScene, moonPlace: moonPlace,
      historicalKp: historicalKp, geomagneticLat: geomagneticLat, auroraScene: auroraScene,
      galacticScene: galacticScene, sunScene: sunScene, physicalOptics: physicalOptics
    }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.SkyRender = api;

  /* 브라우저라면 그리자마자 바탕·구름을 조용히 받기 시작한다 (첫 화면은 app.js 가 필요한 장부터) */
  if (typeof document !== 'undefined' && typeof Image !== 'undefined') {
    try {
      setTimeout(function () { preloadSkies(); preloadClouds(); }, 1200);
    } catch (e) { /* noop */ }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
