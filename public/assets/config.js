/*!
 * SkyArchive 배포 설정 — 여기 값만 바꾸면 공유 링크/워터마크가 바뀐다.
 * Vercel에 올린 뒤 이 파일만 수정해도 바로 반영된다(빌드 없음).
 */
window.SkyConfig = {
  // 공유 링크와 저장 이미지 워터마크에 쓸 사이트 주소.
  // 값이 있으면 예전 주소(sky-archive-virid.vercel.app 등)로 들어와도 이 주소를 쓴다.
  // 비워 두면 지금 접속한 주소를 그대로 쓴다.
  SITE_URL: 'https://theskyarchive.vercel.app',

  // X(트위터) 계정 핸들 — 공유 문구 끝에 붙는다. 비워도 된다. (앞의 @는 코드가 붙인다)
  X_HANDLE: 'SkyArchive_app',

  // 인스타그램·스레드 계정 핸들 — 두 곳 모두 같은 아이디를 쓴다. 공유 문구 끝에 붙는다.
  IG_HANDLE: 'skyarchive.official',

  // 앱인토스/미니앱처럼 좌측 상단에 닫기 버튼이 겹치는 환경에서 확보할 여백(px)
  CHROME_LEFT: 0,

  VERSION: '1.1.0'
};
