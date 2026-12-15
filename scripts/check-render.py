#!/usr/bin/env python3
"""render.js 로직 점검 — node 가 없는 환경용.

이 저장소의 테스트는 `node --test tests/` 로 돈다. 이 환경에는 node 바이너리가 없어서
같은 규칙(바탕 선택 · 시드 변형 · 구름 레이어 · 계절 색온도)을 내장 JS 엔진(quickjs)으로
직접 실행해 확인한다. 점검 항목은 tests/wiring.test.js 의 해당 테스트와 맞춰 둔다.

    python3 -m pip install quickjs        # 한 번만
    python3 scripts/check-render.py
"""
import os
import sys

try:
    import quickjs
except ImportError:  # pragma: no cover
    sys.exit("quickjs 가 없습니다:  python3 -m pip install quickjs")

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RENDER = os.path.join(ROOT, "public", "assets", "render.js")
APP = os.path.join(ROOT, "public", "assets", "app.js")
SKIES = os.path.join(ROOT, "public", "assets", "skies")
CLOUDS = os.path.join(ROOT, "public", "assets", "clouds")

fails = []


def check(cond, msg):
    if not cond:
        fails.append(msg)


def jpeg_width(buf):
    i, wd = 2, 0
    while i < len(buf) - 8:
        if buf[i] != 0xFF:
            i += 1
            continue
        m = buf[i + 1]
        if m in (0xC0, 0xC1, 0xC2):
            wd = (buf[i + 7] << 8) | buf[i + 8]
            break
        i += 2 + ((buf[i + 2] << 8) | buf[i + 3])
    return wd


def main():
    src = open(RENDER, encoding="utf-8").read()
    ctx = quickjs.Context()
    try:
        ctx.eval(src)
    except Exception as e:                     # 문법·초기 실행 오류
        sys.exit("render.js 실행 실패: %s" % e)
    print("render.js 구문·초기 실행 OK")

    # app.js 는 브라우저 전역(window/document)을 쓰므로 문법만 본다 —
    # 파싱에 실패하면 eval 시점에 SyntaxError 가 난다.
    app_src = open(APP, encoding="utf-8").read()
    try:
        quickjs.Context().eval("(function(){ if (0) {" + app_src + "\n} })")
    except Exception as e:
        if "SyntaxError" in str(e):
            sys.exit("app.js 구문 오류: %s" % e)
    print("app.js 구문 OK")

    js = r"""
    (function(){
      var R = SkyRender._internal;
      function tone(o){ return R.seasonTone(o, o.slot); }
      function plan(o){ return R.cloudPlan(o, tone(o), { moonIllum: 0.5 }); }
      function dist(a,b){ var A=[1,3,5].map(function(i){return parseInt(a.substr(i,2),16);}),
        B=[1,3,5].map(function(i){return parseInt(b.substr(i,2),16);});
        return Math.sqrt(Math.pow(A[0]-B[0],2)+Math.pow(A[1]-B[1],2)+Math.pow(A[2]-B[2],2)); }
      function lum(h){ var c=[1,3,5].map(function(i){return parseInt(h.substr(i,2),16);});
        return c[0]*0.3+c[1]*0.59+c[2]*0.11; }
      var out = { bands: [], base: {}, trans: [], plans: {}, tones: {}, clouds: {} };
      [0,14,15,44,45,74,75,100].forEach(function(c){ out.bands.push(R.skyTextureClass('clear', c, 0)); });
      out.bands.push(R.skyTextureClass('rain', 20, 0.4));
      out.base.dawn = R.skyTextureId('dawn','clear',10,0);
      out.base.day = R.skyTextureId('day','partly',60,0);
      out.base.sunset = R.skyTextureId('sunset','rain',90,4.2);
      out.base.night = R.skyTextureId('night','snow',30,0.6);
      out.base.fb = [R.skyFallbackId('day','clear',5,0), R.skyFallbackId('day','clear',60,0)];
      for (var s=1; s<=60; s++) out.trans.push(R.skyTextureTransform(s));
      out.transSame = JSON.stringify(R.skyTextureTransform(1234))===JSON.stringify(R.skyTextureTransform(1234));
      var mk = function(o){ return Object.assign({date:'2024-05-05',slot:'day',cloud:60,seed:4321,
        family:'clear',precip:0,wind:6,temp_max:20}, o||{}); };
      [4,20,35,55,70,88,97].forEach(function(c){
        var p = plan(mk({cloud:c}));
        out.plans[c] = { n:p.length, ids:p.map(function(L){return L.id;}), scale:p.map(function(L){return L.scale;}),
                         alpha:p.map(function(L){return L.alpha;}), first:p.length?p[0].type:null };
      });
      out.plans.rain = plan(mk({cloud:95, family:'rain', precip:4})).map(function(L){return L.type;});
      out.plans.quiet = [1,2,3,4,5,6,7,8].map(function(s){ return plan(mk({cloud:4, seed:s})).length; });
      out.plans.same = JSON.stringify(plan(mk({cloud:60})))===JSON.stringify(plan(mk({cloud:60})));
      out.plans.diffByCloud = JSON.stringify(plan(mk({cloud:30})))!==JSON.stringify(plan(mk({cloud:80})));
      var mar = tone({date:'2024-03-15',slot:'day',cloud:10,seed:11,temp_max:13});
      var oct = tone({date:'2024-10-15',slot:'day',cloud:10,seed:22,temp_max:17});
      var jul = tone({date:'2024-07-20',slot:'day',cloud:10,seed:33,temp_max:30});
      var jan = tone({date:'2024-01-10',slot:'day',cloud:10,seed:44,temp_max:-3});
      out.tones.day = { mar:mar, oct:oct, jul:jul, jan:jan,
        dTop:dist(mar.top,oct.top), dMid:dist(mar.mid,oct.mid),
        winterMinusSummer: lum(jan.mid)-lum(jul.mid) };
      var s1 = tone({date:'2024-04-10',slot:'sunset',seed:101,temp_max:16});
      var s2 = tone({date:'2024-04-10',slot:'sunset',seed:202,temp_max:16});
      var d1 = tone({date:'2024-03-01',slot:'dawn',seed:7,temp_max:8});
      var d2 = tone({date:'2024-03-02',slot:'dawn',seed:8,temp_max:8});
      out.tones.sunset = { mid1:s1.mid, mid2:s2.mid, low1:s1.low, low2:s2.low, bandA:s1.bandA };
      out.tones.dawn = { low1:d1.low, low2:d2.low };
      out.tones.night = tone({date:'2024-12-20',slot:'night',cloud:30,seed:9,temp_max:1});
      out.clouds.moonDark = R.cloudLightFor('night','stratus',null,{moonIllum:0.02});
      out.clouds.moonFull = R.cloudLightFor('night','stratus',null,{moonIllum:0.98});
      out.clouds.day = R.cloudLightFor('day','cumulus',mar,{});
      out.clouds.sunset = R.cloudLightFor('sunset','cirrus',s1,{});
      return JSON.stringify(out);
    })()
    """
    import json
    r = json.loads(ctx.eval(js))

    # ── 운량 4단계 · 바탕 선택
    check(r["bands"][:7] == ["crisp", "crisp", "cirrus", "cirrus", "cumulus", "cumulus", "overcast"],
          "운량 4단계 경계가 다릅니다: %s" % r["bands"])
    check(r["bands"][8:] == ["rain"], "비/눈/폭풍이 rain 판이 아닙니다")
    check(r["base"] == {"dawn": "dawn-base", "day": "day-base", "sunset": "sunset-rain",
                        "night": "night-rain", "fb": ["day-clear", "day-cloudy"]},
          "바탕 선택이 다릅니다: %s" % r["base"])

    # ── 시드 변형
    ok = all(1.16 <= t["zoom"] <= 1.32 and -0.13 <= t["ox"] <= 0.13 and -0.09 <= t["oy"] <= 0.09
             for t in r["trans"])
    check(ok, "시드 변형 범위(1.16~1.32 · ±13% · ±9%)를 벗어났습니다")
    check(r["transSame"], "같은 시드인데 변형이 다릅니다")
    check(len({t["flip"] for t in r["trans"]}) == 2, "시드에 따라 반전이 갈리지 않습니다")
    check("Math.max(0, (dw - w) / 2)" in src and "Math.max(0, (dh - h) / 2)" in src,
          "drawCover 클램프가 없습니다")

    # ── 구름 레이어
    for c, p in r["plans"].items():
        if not isinstance(c, str):
            check(1 <= p["n"] <= 3, "%s%% 구름이 1~3겹이 아닙니다 (%d)" % (c, p["n"]))
            check(all(1.0 <= s <= 1.45 for s in p["scale"]), "%s%% 구름 스케일이 범위를 벗어났습니다" % c)
            check(all(0 < a <= 0.92 for a in p["alpha"]), "%s%% 구름 불투명도가 범위를 벗어났습니다" % c)
    check(max(r["plans"]["quiet"]) <= 1, "맑은 하늘(4%)에 구름이 여러 겹 깔립니다")
    check(r["plans"]["rain"][0] == "overcast", "비 오는 날 흐린 층이 먼저 오지 않습니다")
    check(r["plans"]["same"], "같은 시드인데 구름 배치가 다릅니다")
    check(r["plans"]["diffByCloud"], "운량이 달라도 구름 배치가 같습니다")

    # ── 계절 색온도
    d = r["tones"]["day"]
    check([d["mar"]["key"], d["oct"]["key"], d["jul"]["key"], d["jan"]["key"]] ==
          ["spring", "autumn", "summer", "winter"], "계절 판정이 다릅니다")
    check(d["dTop"] > 55, "3월/10월 낮 상단 색 차이가 작습니다 (%.0f)" % d["dTop"])
    check(d["dMid"] > 30, "3월/10월 낮 중단 색 차이가 작습니다 (%.0f)" % d["dMid"])
    check(d["winterMinusSummer"] > 60, "겨울/여름 밝기 차이가 부족합니다 (%.0f)" % d["winterMinusSummer"])
    check(r["tones"]["sunset"]["mid1"] != r["tones"]["sunset"]["mid2"], "노을빛이 날마다 달라지지 않습니다")
    check(r["tones"]["dawn"]["low1"] != r["tones"]["dawn"]["low2"], "새벽빛이 날마다 달라지지 않습니다")
    check(r["clouds"]["moonDark"] != r["clouds"]["moonFull"], "달 밝기가 밤구름 빛을 바꾸지 않습니다")

    # ── 파일
    for slot in ("dawn", "day", "sunset", "night"):
        for name in (slot + "-base.jpg", slot + "-rain.jpg"):
            p = os.path.join(SKIES, name)
            check(os.path.exists(p), "%s 가 없습니다" % name)
            if os.path.exists(p):
                buf = open(p, "rb").read()
                check(buf[:2] == b"\xff\xd8", "%s 가 JPEG 가 아닙니다" % name)
                check(len(buf) < 200 * 1024, "%s 가 너무 큽니다 (%dKB)" % (name, len(buf) // 1024))
                check(0 < jpeg_width(buf) <= 900, "%s 폭이 900px 를 넘습니다" % name)
    import re
    m = re.search(r"var CLOUD_IDS = \[(.*?)\];", src, re.S)
    names = re.findall(r"'([a-z-]+)'", m.group(1)) if m else []
    check(len(names) == 8, "구름 텍스처가 8장이 아닙니다 (%d)" % len(names))
    for n in names:
        p = os.path.join(CLOUDS, n + ".jpg")
        check(os.path.exists(p), "clouds/%s.jpg 가 없습니다" % n)
        if os.path.exists(p):
            buf = open(p, "rb").read()
            check(len(buf) > 20 * 1024, "%s 가 너무 작습니다 — 빈 검정 판일 수 있습니다" % n)
            check(len(buf) < 200 * 1024, "%s 가 너무 큽니다 (%dKB)" % (n, len(buf) // 1024))

    # ── 빛공해 등급 (js) — 좌표·인구·이름
    pol_src = src_pollution = open(os.path.join(ROOT, "lib", "pollution.js"), encoding="utf-8").read()
    pctx = quickjs.Context()
    pctx.eval("var module={exports:{}};var exports=module.exports;")
    pctx.eval(pol_src)
    pctx.eval("var P=module.exports;")
    js_cases = [
        ("강남구", 37.4979, 127.0276, None, "metro"),
        ("역삼동", 37.5006, 127.0364, 36000, "metro"),
        ("Seoul", 37.5665, 126.978, None, "metro"),
        ("Busan", 35.1796, 129.0756, None, "metro"),
        ("여수", 34.7604, 127.6622, 280000, "town"),
        ("돌산읍", 34.7167, 127.7333, 12000, "rural"),
        ("Uyuni", -20.4597, -66.8250, 120000, "rural"),
        ("Tromso", 69.6492, 18.9553, 77000, "rural"),
        ("Reykjavik", 64.1466, -21.9426, 135000, "rural"),
        ("Santorini", 36.3932, 25.4615, 15000, "rural"),
        ("Smalltown", 35.0, 128.0, 12000, "rural"),
        ("Metropolis", 35.0, 128.0, 1200000, "metro"),
    ]
    got = json.loads(pctx.eval("JSON.stringify(%s.map(function(c){return P.skyPollutionLevel({name:c[0],lat:c[1],lon:c[2],population:c[3]});}))"
                               % json.dumps(js_cases)))
    for (case, level) in zip(js_cases, got):
        check(level == case[4], "빛공해 등급 오판: %s → %s (기대 %s)" % (case[0], level, case[4]))

    # ── 미니앱 백엔드(app.py)의 빛공해 표가 lib/pollution.js 와 같은지
    py_path = os.path.join(ROOT, "..", "..", "mini-apps", "sky-archive", "app.py")
    py_path = os.path.abspath(py_path)
    if os.path.exists(py_path):
        py = open(py_path, encoding="utf-8").read()
        js_metro = set(re.findall(r"\['([^']+)',\s*(-?[\d.]+),\s*(-?[\d.]+)\]", src_pollution))
        py_metro = set(re.findall(r'\("([^"]+)",\s*(-?[\d.]+),\s*(-?[\d.]+)\)', py))
        check(js_metro == py_metro, "미니앱 app.py 대도시 표가 lib/pollution.js 와 다릅니다 (js %d / py %d)"
              % (len(js_metro), len(py_metro)))
        check('sky_pollution_level' in py and 'payload["pollution_code"]' in py,
              "미니앱 app.py 에 빛공해 등급이 없습니다")

    # ── 밤하늘: 등급별로 실제로 그려지는 별 개수가 갈리는지 (캔버스 스텁으로 세어 본다)
    star_js = r"""
    (function(){
      function stub(){ var rec={arcs:[]}; var grad=function(){return {addColorStop:function(){}};};
        return {_rec:rec,save:function(){},restore:function(){},beginPath:function(){},closePath:function(){},
          clip:function(){},rect:function(){},fill:function(){},stroke:function(){},moveTo:function(){},
          lineTo:function(){},translate:function(){},scale:function(){},rotate:function(){},
          setTransform:function(){},clearRect:function(){},fillRect:function(){},strokeRect:function(){},
          fillText:function(){},strokeText:function(){},setLineDash:function(){},drawImage:function(){},
          putImageData:function(){},arc:function(x,y,r){rec.arcs.push(r);},ellipse:function(){},
          quadraticCurveTo:function(){},bezierCurveTo:function(){},
          createLinearGradient:grad,createRadialGradient:grad,createPattern:function(){return null;},
          measureText:function(){return {width:10};},getImageData:function(){return {data:[0,0,0,0]};},
          createImageData:function(){return {data:[0,0,0,0]};}};
      }
      var base={slot:'night',date:'2024-03-10',cloud:0,precip:0,family:'clear',
        temp_max:8,hour_temp:8,wind:3,seed:777,palette:['#090916','#152030','#21313c','#304e57']};
      var out={};
      [['metro',2],['town',1],['rural',0]].forEach(function(p){
        var sky=JSON.parse(JSON.stringify(base));
        sky.pollution=p[0]; sky.pollution_code=p[1];
        var c=stub();
        SkyRender.paintSky(c,0,0,1080,1920,sky,{draft:false});
        out[p[0]]=c._rec.arcs.filter(function(r){return r<3;}).length;
      });
      return JSON.stringify(out);
    })()
    """
    stars = json.loads(ctx.eval(star_js))
    check(stars["rural"] > stars["town"] * 2, "시골 밤하늘 별이 중소도시의 2배가 안 됩니다 (%s)" % stars)
    check(stars["town"] > stars["metro"] * 2, "중소도시 밤하늘 별이 대도시의 2배가 안 됩니다 (%s)" % stars)

    # ── 화면 연결
    check("drawCloudLayers(ctx, x, y, w, h, plan, q)" in src, "paintSky 가 구름 레이어를 쓰지 않습니다")
    check("var starBase = pol === 2 ? 16 : pol === 1 ? 60 : 200;" in src, "빛공해 등급별 별 밀도가 없습니다")
    check("var mwK = pol === 2 ? 0.05 : pol === 1 ? 0.38 : 1;" in src, "빛공해 등급별 은하수 세기가 없습니다")
    check("tintSky(ctx, x, y, w, h, pal, tone)" in src, "paintSky 가 계절 색온도를 넘기지 않습니다")
    check("g.globalCompositeOperation = 'multiply'" in src, "구름 빛깔 multiply 가 없습니다")
    check("ctx.globalCompositeOperation = 'screen'" in src, "구름 screen 합성이 없습니다")
    if fails:
        print("\n실패 %d건:" % len(fails))
        for f in fails:
            print("  ✗", f)
        sys.exit(1)
    print("\n모든 점검 통과 — 운량 4단계 · 바탕 선택 · 시드 변형 · 구름 레이어 · 계절 색온도")
    print("3월/10월 낮 색 차이: 상단 %.0f, 중단 %.0f / 겨울−여름 밝기 %.0f"
          % (d["dTop"], d["dMid"], d["winterMinusSummer"]))
    print("밤하늘 별 그리기(호/은하수 포함): 대도시 %d, 중소도시 %d, 시골 %d"
          % (stars["metro"], stars["town"], stars["rural"]))


if __name__ == "__main__":
    main()
