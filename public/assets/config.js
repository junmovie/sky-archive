/*!
 * SkyArchive 배포 설정 — 여기 값만 바꾸면 결제/알림 링크가 연결된다.
 * Vercel에 올린 뒤 이 파일만 수정해도 바로 반영된다(빌드 없음).
 */
window.SkyConfig = {
  // Lemon Squeezy 체크아웃 URL. 예: 'https://skyarchive.lemonsqueezy.com/buy/1a2b3c4d-...'
  // 비워 두면 "곧 열립니다" 데모 상태로 동작한다.
  LEMON_SQUEEZY_CHECKOUT_URL: '',

  // 출시 알림을 받을 곳 (mailto: 또는 폼 URL). 비워 두면 버튼이 숨는다.
  NOTIFY_URL: '',

  // 공유 링크에 쓸 사이트 주소. 비워 두면 현재 주소를 그대로 쓴다.
  SITE_URL: '',

  // X(트위터) 계정 핸들 — 공유 문구 끝에 붙는다. 비워도 된다.
  X_HANDLE: '',

  // 앱인토스/미니앱처럼 좌측 상단에 닫기 버튼이 겹치는 환경에서 확보할 여백(px)
  CHROME_LEFT: 0,

  VERSION: '1.0.0'
};
