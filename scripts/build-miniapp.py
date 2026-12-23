#!/usr/bin/env python3
"""SkyArchive 웹(v1.2.0) → 미니앱 index.html 한 파일로 묶는다.

public/index.html 의 마크업에 styles.css · config.js · urlstate.js · i18n.js ·
render.js · app.js 를 그대로 인라인하고, 미니앱 환경에서만 다른 점만 바꾼다.

  · 외부 URL 금지: Google Fonts / favicon / og 이미지 링크를 걷어내고
    폰트는 미니앱 내장 이름(Bodoni Moda · Pretendard · JetBrains Mono)만 쓴다.
  · fetch 는 상대 경로(api/...)만 — hero 도 /assets/hero.json 대신 백엔드 api/load 에서 받는다.
  · 상단 좌측 앱 닫기(X) 버튼 여백: --chrome-left 60px (오른쪽 여백은 그대로 둔다).
  · 기본 언어는 영어(en)(저장값이 있으면 그 값).

사용:  python3 scripts/build-miniapp.py
결과:  ../../mini-apps/sky-archive/index.html
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)                      # projects/sky-archive-web
PUB = os.path.join(ROOT, "public")
OUT = os.path.abspath(os.path.join(ROOT, "..", "..", "mini-apps", "sky-archive", "index.html"))


def read(p):
    with open(p, "r", encoding="utf-8") as f:
        return f.read()


def must(text, old, new, label):
    if old not in text:
        sys.exit("빌드 실패: %s — 바꿀 원문을 찾지 못했습니다.\n%s" % (label, old[:120]))
    return text.replace(old, new, 1)


# ─────────────────────────────────────────────── CSS
css = read(os.path.join(PUB, "assets", "styles.css"))
css = must(css, "--chrome-left:0px;", "--chrome-left:60px;", "css chrome-left")
# 폰트는 이름만 쓴다 (미니앱에는 Pretendard·Bodoni Moda·JetBrains Mono 가 내장)
css = must(
    css,
    "--serif:'Bodoni Moda','Noto Serif KR',ui-serif,Georgia,serif;",
    "--serif:'Bodoni Moda','Hahmlet',ui-serif,Georgia,serif;",
    "css serif",
)
css = must(
    css,
    "--sans:'Inter','Noto Sans KR','Noto Sans JP',-apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif;",
    "--sans:'Pretendard',-apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif;",
    "css sans",
)
# X 닫기 버튼(좌상단) 여백은 헤더에만 준다 — 하늘 포스터가 화면 폭을 그대로 쓰도록
css = must(
    css,
    "  padding:0 calc(18px + var(--chrome-left)) calc(28px + env(safe-area-inset-bottom)) 18px;\n"
    "  padding-left:calc(18px + var(--chrome-left));",
    "  padding:0 18px calc(28px + env(safe-area-inset-bottom)) 18px;",
    "css app padding",
)
css = must(
    css,
    "  .app{padding:0 calc(34px + var(--chrome-left)) 40px 34px;padding-left:calc(34px + var(--chrome-left))}",
    "  .app{padding:0 34px 40px 34px}",
    "css wide padding",
)
css = must(
    css,
    "  padding:calc(env(safe-area-inset-top) + 20px) 0 14px;\n}",
    "  padding:calc(env(safe-area-inset-top) + 20px) 0 14px;\n  padding-left:var(--chrome-left);\n}",
    "css top padding",
)
if "</style" in css.lower():
    sys.exit("빌드 실패: CSS 안에 </style> 문자열")

# ─────────────────────────────────────────────── 설정
cfg = read(os.path.join(PUB, "assets", "config.js"))
cfg = must(cfg, "CHROME_LEFT: 0,", "CHROME_LEFT: 60,", "config chrome-left")

# ─────────────────────────────────────────────── 렌더러
render = read(os.path.join(PUB, "assets", "render.js"))
render = must(
    render,
    "var F = {\n"
    "    /* 도시명 — 얇은 세로획이 흰 구름에 묻히지 않도록 굵기 600 이 있는 Playfair Display */\n"
    "    serif: \"'Playfair Display','Bodoni Moda','Noto Serif KR',ui-serif,Georgia,serif\",\n"
    "    sans: \"'Inter','Noto Sans KR','Noto Sans JP',-apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif\",\n"
    "    mono: \"'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace\"\n"
    "  };",
    "var F = {\n"
    "    serif: \"'Bodoni Moda','Hahmlet',ui-serif,Georgia,serif\",\n"
    "    sans: \"'Pretendard',-apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif\",\n"
    "    mono: \"'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace\"\n"
    "  };",
    "render fonts",
)
# 실사 하늘 바탕(1층)과 구름 텍스처(2층)는 미니앱 폴더의 skies/ · clouds/ 에 함께 들어간다
# (절대 경로는 미니앱에서 404)
render = must(
    render,
    "var SKY_BASE = '/assets/skies/';",
    "var SKY_BASE = 'skies/';",
    "sky base path",
)
render = must(
    render,
    "var CLOUD_BASE = '/assets/clouds/';",
    "var CLOUD_BASE = 'clouds/';",
    "cloud base path",
)

# ─────────────────────────────────────────────── 앱 로직
js = read(os.path.join(PUB, "assets", "app.js"))
# 첫 화면 플레이트: 정적 hero.json 대신 백엔드가 만들어 주는 api/load.hero
js = must(
    js,
    "return fetch('/assets/hero.json', { cache: 'force-cache' })\n"
    "        .then(function (r) { return r.json(); })\n"
    "        .then(function (j) {\n"
    "          if (!j || !j.ok) return false;",
    "return fetch('api/load', { cache: 'force-cache' })\n"
    "        .then(function (r) { return r.json(); })\n"
    "        .then(function (res) {\n"
    "          var j = res && res.hero;\n"
    "          if (!j || !j.ok) return false;",
    "hero fetch",
)
# 폰트 대기 목록도 미니앱 내장 이름으로
js = must(
    js,
    "    add('600 40px \"Playfair Display\"', 'Nobeyama London');\n"
    "    add('700 40px \"Playfair Display\"', 'Nobeyama London');\n"
    "    add('600 40px \"Bodoni Moda\"', 'Seoul');\n"
    "    add('500 30px Inter', 'The sky');\n"
    "    add('600 30px Inter', 'The sky');\n"
    "    add('600 20px \"JetBrains Mono\"', '0123');\n"
    "    add('600 30px \"Noto Sans KR\"', '서울');\n"
    "    add('600 30px \"Noto Sans JP\"', '東京');\n"
    "    add('600 40px \"Noto Serif KR\"', '서울');",
    "    add('600 40px \"Bodoni Moda\"', 'Seoul');\n"
    "    add('500 30px Pretendard', 'The sky');\n"
    "    add('600 30px Pretendard', 'The sky');\n"
    "    add('600 20px \"JetBrains Mono\"', '0123');\n"
    "    add('600 40px Hahmlet', '서울');",
    "waitFonts",
)
# 클립보드: 미니앱 화면에는 navigator.clipboard 가 없다 — 문구를 선택해 길게 눌러 복사하게 한다
js = must(
    js,
    """  function copyText(text) {
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch (e) { logErr(e); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(fallback);
    } else fallback();
  }""",
    """  /** 미니앱 화면에는 클립보드 API 가 없다 — 문구를 화면에서 선택해 주고 길게 눌러 복사하게 한다 */
  function copyText(text) {
    try {
      var el = $('shareCaption');
      var sel = window.getSelection ? window.getSelection() : null;
      if (el && sel && document.createRange) {
        var range = document.createRange();
        range.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } catch (e) { logErr(e); }
    toast(t('share.copied'));
  }""",
    "copyText",
)
js = must(
    js,
    "    $('shareCopy').addEventListener('click', function () {\n"
    "      trackEvent('copy_link');\n"
    "      copyText($('shareCaption').textContent);\n"
    "      toast(t('share.copied'));\n"
    "    });",
    "    $('shareCopy').addEventListener('click', function () {\n"
    "      trackEvent('copy_link');\n"
    "      copyText($('shareCaption').textContent);\n"
    "    });",
    "shareCopy handler",
)

# 기본 언어 — 웹·미니앱 모두 영어(en) 기본 (저장값이 있으면 그 값, 상단에서 전환 가능)
js = must(js, "var lang = urlLang || saved || 'en';", "var lang = urlLang || saved || 'en';", "default lang")
# 워터마크에 내부 주소(localhost·IP·점 없는 호스트)를 찍지 않는다
js = must(
    js,
    "    if (!base && typeof location !== 'undefined') base = location.host || '';",
    "    if (!base && typeof location !== 'undefined') {\n"
    "      var h = String(location.hostname || location.host || '');\n"
    "      if (/\\./.test(h) && !/^[\\d.]+$/.test(h) && h.indexOf('localhost') < 0) base = location.host || h;\n"
    "    }",
    "watermark host",
)
for name, body in (("render.js", render), ("app.js", js)):
    if "</script" in body.lower():
        sys.exit("빌드 실패: %s 안에 </script> 문자열" % name)

# ─────────────────────────────────────────────── 마크업
html = read(os.path.join(PUB, "index.html"))
# 웹은 브라우저 캐시를 깨려고 /assets/... 뒤에 ?v= 버전을 붙인다 —
# 미니앱은 파일을 인라인하므로 쿼리만 떼고 같은 자리를 찾는다.
html = re.sub(r"(/assets/[A-Za-z0-9_-]+\.(?:css|js))\?v=[0-9A-Za-z]+", r"\1", html)


def drop_lines(text, needles, label):
    out = []
    removed = 0
    for line in text.split("\n"):
        if any(n in line for n in needles):
            removed += 1
            continue
        out.append(line)
    if not removed:
        sys.exit("빌드 실패: %s — 지울 줄을 찾지 못했습니다" % label)
    return "\n".join(out)


# 외부에서 오는 것들(폰트·파비콘·og 이미지)은 미니앱에서 로드되지 않는다
html = drop_lines(
    html,
    [
        'rel="preconnect"',
        'rel="canonical"',  # 웹 도메인을 가리키는 표식 — 미니앱에서는 외부 주소일 뿐이다
        "fonts.googleapis.com",
        'rel="icon"',
        'property="og:',
        'name="twitter:',
        "/_vercel/insights",  # 배포용 분석 스크립트 — 미니앱에서는 로드되지 않는다
    ],
    "external head",
)
# Microsoft Clarity — 웹 배포용 분석 스크립트. 미니앱은 네트워크가 막혀 있으므로 통째로 걷어낸다
clarity = re.search(r"[ \t]*<!--\s*clarity:start.*?<!--\s*clarity:end\s*-->\n?", html, re.S)
if not clarity:
    sys.exit("빌드 실패: clarity 블록을 찾지 못했습니다")
html = html[:clarity.start()] + html[clarity.end():]
html = must(html, '<html lang="en">', '<html lang="en" data-wide>', "html tag")

# 스타일·스크립트를 인라인으로
html = must(
    html,
    '<link rel="stylesheet" href="/assets/styles.css">',
    "<style>\n" + css + "\n</style>",
    "inline css",
)


def inline_scripts(text, order):
    for path, body in order:
        tag = '<script src="/assets/%s"></script>' % path
        if tag not in text:
            sys.exit("빌드 실패: 스크립트 태그를 찾지 못했습니다 — %s" % tag)
        text = text.replace(tag, "<script>\n" + body + "\n</script>", 1)
    return text


html = inline_scripts(
    html,
    [
        ("config.js", cfg),
        ("urlstate.js", read(os.path.join(PUB, "assets", "urlstate.js"))),
        ("i18n.js", read(os.path.join(PUB, "assets", "i18n.js"))),
        ("render.js", render),
        ("app.js", js),
    ],
)

# 언어를 화면 그리기 전에 정하는 헤드 스크립트 — 주소(?l=) > 저장값 > 영어(en) 기본 (웹과 같다)
if "var l=(q==='ko'||q==='ja'||q==='en')" not in html:
    sys.exit("빌드 실패: 헤드 언어 스크립트를 찾지 못했습니다")

# 점검: 남아 있으면 안 되는 것들
bad = []
if "navigator.language" in html:
    bad.append("브라우저 언어 자동 감지가 남아 있음")
if re.search(r"<script[^>]*\ssrc=", html):
    bad.append("외부 스크립트(src=)가 남아 있음")
if re.search(r'<link rel="stylesheet"', html):
    bad.append("외부 stylesheet 링크가 남아 있음")
if "fonts.googleapis" in html or "fonts.gstatic" in html:
    bad.append("Google Fonts 링크가 남아 있음")
if "Noto Sans" in html or "Noto Serif" in html or "'Inter'" in html:
    bad.append("미니앱에 없는 폰트 이름이 남아 있음")
for m in re.finditer(r"fetch\(['\"]([^'\"]+)['\"]", html):
    url = m.group(1)
    if not (url.startswith("api/") or url.startswith("data:")):
        bad.append("상대 경로가 아닌 fetch: " + url)
if bad:
    sys.exit("빌드 실패:\n  " + "\n  ".join(sorted(set(bad))))

os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    f.write(html)

# 실사 하늘 바탕(skies/)과 구름 텍스처(clouds/)도 미니앱 폴더로 복사한다
import shutil


def copy_jpgs(src_dir, dst_name):
    if not os.path.isdir(src_dir):
        sys.exit("빌드 실패: %s 가 없습니다" % src_dir)
    dst = os.path.join(os.path.dirname(OUT), dst_name)
    os.makedirs(dst, exist_ok=True)
    copied = []
    for name in sorted(os.listdir(src_dir)):
        if not name.lower().endswith(".jpg"):
            continue
        shutil.copyfile(os.path.join(src_dir, name), os.path.join(dst, name))
        copied.append(name)
    print("   %s:" % dst_name, ", ".join(copied))
    return copied


copy_jpgs(os.path.join(PUB, "assets", "skies"), "skies")
copy_jpgs(os.path.join(PUB, "assets", "clouds"), "clouds")
print("OK →", OUT)
print("   %d lines, %d bytes" % (html.count("\n") + 1, len(html.encode("utf-8"))))
