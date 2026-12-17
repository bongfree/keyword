# 키워드 대량 조회 (Cloudflare Pages 버전)

오늘 사람들이 많이 검색하는 키워드와, 플랫폼별 키워드 수요를 한 번에 확인하는 사이트입니다.
정적 페이지 + Cloudflare Pages Functions로 동작하며, 별도 빌드 단계·패키지 설치가 필요 없습니다.

- 배포 주소(예정): https://keyword.og-lab.com
- 저장소: https://github.com/bongfree/keyword

## 파일 구성

```
index.html          화면 (정적)
style.css           디자인 (정적)
app.js              화면 동작 — /api 호출, 키워드 4개씩 나눠 순차 조회
functions/api.js    Pages Functions — GET /api?action=trending, POST /api?action=lookup
README.md           이 문서
```

`functions/` 폴더는 Cloudflare Pages가 자동으로 인식해 `/api` 경로의 서버 함수로 연결합니다.
`package.json`이나 빌드 스크립트는 없습니다.

## Cloudflare Pages 연결

1. Cloudflare 대시보드 → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. `bongfree/keyword` 저장소를 선택하고 프로덕션 브랜치를 `main`으로 둡니다.
3. 빌드 설정은 다음처럼 비워 둡니다.
   - Framework preset: `None`
   - Build command: (비움)
   - Build output directory: `/`
4. **Save and Deploy**를 누르면 `https://<프로젝트이름>.pages.dev` 주소로 바로 배포됩니다.
   - 이후 `main`에 푸시할 때마다 자동으로 다시 배포됩니다.
   - 다른 브랜치에 푸시하면 미리보기 주소(`<브랜치>.<프로젝트>.pages.dev`)가 만들어집니다.

## 커스텀 도메인 `keyword.og-lab.com` 연결

`og-lab.com`의 DNS는 카페24에서 관리하므로, Cloudflare Pages의 **외부 DNS CNAME 방식**을 씁니다.

1. Pages 프로젝트 → **Custom domains** → **Set up a custom domain** → `keyword.og-lab.com` 입력.
   - 이 단계를 먼저 해야 합니다. DNS만 먼저 건드리면 522 오류가 납니다.
2. Cloudflare가 안내하는 CNAME 값을 카페24 DNS 관리에서 추가합니다.
   - 호스트: `keyword`
   - 타입: `CNAME`
   - 값: `<프로젝트이름>.pages.dev` (안내되는 값 그대로)
3. 보통 몇 분 안에 소유 확인과 인증서 발급이 끝나고 `https://keyword.og-lab.com`으로 접속됩니다.
   - 이미 `keyword` 주소를 조회한 적이 있으면 DNS 캐시 때문에 잠시 안 보일 수 있습니다.

> **지금 상태 정리(2026-12-15 확인)**: `keyword.og-lab.com`은 현재 `bongfree.github.io`를 가리키는 CNAME만 남아 있고
> GitHub Pages 쪽에 커스텀 도메인이 등록돼 있지 않아 HTTPS 인증서 오류와 404가 납니다.
> 카페24 DNS의 CNAME 값을 `<프로젝트이름>.pages.dev`로 **바꾸면** Pages 쪽 주소로 연결됩니다.
> 예전 GitHub Pages 주소(`bongfree.github.io/keyword/`)를 더 쓰지 않을 거라면
> GitHub 저장소 → Settings → Pages에서 배포를 꺼 두면 중복 노출을 막을 수 있습니다.

## 동작 방식

### 오늘 인기 키워드 — `GET /api?action=trending`

- 구글 트렌드 한국 급상승 RSS(`trends.google.com/trending/rss?geo=KR`)에서 상위 10개, 검색량 표시, 관련 뉴스 2건.
- 실시간 인기: signal.bz 공개 집계(`api.signal.bz/news/realtime`, 네이버앱 실시간 검색어 기반) 상위 10개.
- Edge Cache(`caches.default`) + `Cache-Control: public, max-age=600`으로 10분 캐시합니다.
  같은 10분 안의 새로고침은 원본 서버를 다시 부르지 않습니다.

### 키워드 조회 — `POST /api?action=lookup`

`application/x-www-form-urlencoded`로 `platform`, `period`, `keywords`(줄바꿈·쉼표 구분, 최대 20개)를 받습니다.

| 플랫폼 | 콘텐츠 개수 | 수요 지표 | 연관 키워드 |
| --- | --- | --- | --- |
| `youtube` | 기간 필터를 적용한 검색 첫 페이지 상위 노출 영상 수 | 그 영상들의 조회수 합계 | 구글 자동완성 8개 |
| `naver` | 기간 내 블로그 검색결과 건수(최대 1,000건 표시) | 자동완성 순위 | 네이버 자동완성 8개 |
| `instagram` | 확인 불가(공개 API 없음) | 표본 조회 불가 | 해시태그 링크만 제공 |

절대 검색량은 세 플랫폼 모두 공개하지 않으므로, 위 지표는 비교용 추정/표본 값입니다. **없는 숫자를 만들어 내지 않습니다.**

### 입력창 편의 기능 (브라우저에서 처리)

- 라벨 줄 오른쪽에 현재 키워드 개수(`7 / 20`)와 `전체 비우기` 버튼이 있습니다. 20개를 넘기면 개수가 빨갛게 표시됩니다.
- 입력창 아래 알약(칩) 목록으로 입력된 키워드를 보여 주고, 각 칩의 `×`를 누르면 그 키워드가 입력창에서 빠집니다. 입력창을 직접 고쳐도 칩은 실시간으로 맞춰집니다.
- `+ 프리셋 저장`으로 지금 입력한 키워드 묶음에 이름을 붙여 브라우저 `localStorage`(`keyword.oglab.presets.v1`)에 저장합니다. 저장한 프리셋은 버튼을 눌러 입력창을 바로 교체할 수 있고, 옆의 `×`로 삭제합니다. 프리셋은 서버로 보내지 않고 그 브라우저에만 남습니다.

### 무료 플랜 한도 대응

Workers 무료 플랜은 요청 하나에서 나갈 수 있는 서브요청(fetch) 수와 처리 시간에 한도가 있습니다.
그래서 화면 쪽(`app.js`)에서 입력한 키워드를 **4개씩 끊어 순차로** POST하고,
버튼에 `조회 중… (4/12)`처럼 진행 상황을 표시합니다. 결과는 모아서 수요 지표 내림차순으로 정렬합니다.
서버 쪽에서는 한 요청 안에서 키워드를 2개씩 병렬로 조회해 동시 연결 수를 낮게 유지합니다.

## 참고

- `caches.default`는 Cloudflare 배포 환경에서만 동작합니다. 로컬에서 함수만 실행하면 캐시 없이 매번 원본을 부릅니다.
- 구글 트렌드·유튜브·네이버가 일시적으로 응답을 막으면 해당 항목만 "가져오지 못했습니다"로 표시됩니다.
- 네이버 블로그 검색 API는 `Referer: https://section.blog.naver.com/` 헤더가 없으면 거절되므로 함수에서 항상 붙입니다.
- 로컬 확인: `npx wrangler pages dev .` (Node 18 이상) 후 http://localhost:8788 접속.
- 이전 카페24 PHP 버전(`index.php`, `api.php`)은 이 저장소에서 제거했습니다. 필요하면 git 기록에서 꺼낼 수 있습니다.
