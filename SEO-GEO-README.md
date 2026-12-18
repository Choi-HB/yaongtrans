# 야옹번역실 SEO·GEO·다국어 개선 안내 (2026-12-19)

야옹번역실(https://yaongtrans.pages.dev/, `Choi-HB/yaongtrans`)은 고양이 울음소리를 녹음·업로드하면 주파수·길이·반복 횟수·음량·음높이 변화를 직접 측정하고, 8가지 기준 발성 패턴과 비교해 감정 신호 추정·상황 해석·보호자 조언을 제공하는 React + Vite 기반 무료 반려묘 소통 스튜디오입니다. 이번 업데이트는 기존 AdSense 태그(`ca-pub-8987431890843095`), `ads.txt`, Google·Naver·Bing 사이트 인증 파일, 기존 기능·디자인을 그대로 보존한 상태에서 SEO·GEO·다국어를 보강했습니다.

## 이번 업데이트의 핵심

### 1. 검색·AI 검색 최적화 (index.html)

- **title / description 강화**
  - title: `야옹번역실 — 고양이 울음소리 감정 분석·통역 스튜디오 | 무료 고양이 소리 통역`
  - description: "고양이 울음소리를 녹음하면 음향 특징과 감정 신호를 직접 측정·분석해 상황 해석과 보호자 조언을 드립니다. 8종 울음 DB, 감정 일지, 빈도 알림, 집사 커뮤니티까지 무료로 이용하세요."
  - `keywords`, `author`, `robots(index, follow, max-image-preview:large)`, `theme-color` 추가
- **다국어 검색 연결**: `hreflang` alternates 추가 — `ko`(https://yaongtrans.pages.dev/), `en`(?lang=en), `ja`(?lang=ja), `zh`(?lang=zh), `x-default`(/)
- **Open Graph / Twitter 카드 보강**: `og:image` 절대 URL 유지 + `og:image:width/height(1376×768)`, `og:image:alt`, `og:locale:alternate(en_US, ja_JP, zh_CN)`, `twitter:image:alt` 추가
- **JSON-LD 구조화 데이터(@graph)**:
  - `WebSite`(4개 언어 `inLanguage`, alternateName: Yaong Translator / ニャンコ翻訳室 / 喵呜翻译室)
  - `Organization`
  - `WebApplication`(LifestyleApplication / PetCare, 무료 Offer 0 KRW, `featureList` 7개, `isAccessibleForFree`, `browserRequirements`)
  - `HowTo` — "고양이 울음소리 정확도 높은 녹음 방법 4단계"
  - `FAQPage` — 앱 내 가이드 FAQ 8문항 + 기존 스튜디오 FAQ 1문항(내용 100% 일치)
- **noscript 정적 요약**: JavaScript를 실행하지 않는 크롤러/사용자를 위해 제목·서비스 요약·8가지 울음 기준·면책 안내를 담은 `<noscript>` 블록 추가
- **기존 AdSense 메타 태그·스크립트 원문 그대로 보존**

### 2. 크롤링·사이트맵·AI 검색 문서

- `public/robots.txt`: `*`, `Googlebot`, `Yeti`, `Mediapartners-Google`(AdSense 크롤러, 기존 유지) + AI 검색 크롤러 `GPTBot`, `OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `ClaudeBot`, `Claude-SearchBot`, `Google-Extended` 허용, `Sitemap` 유지
- `public/sitemap.xml`: 실제 서비스되는 4개 언어 URL(`/`, `/?lang=en`, `/?lang=ja`, `/?lang=zh`)을 `xhtml:link` hreflang 대체 링크와 함께 등재, 모든 URL `<lastmod>2026-12-19</lastmod>`
- `public/llms.txt` 신규: 사이트 개요, 기능, 8가지 울음 기준 표, 분석 원칙·한계, 수의사 상담 신호, 녹음 방법, FAQ 7문항, 다국어 URL, 크롤링·인용 안내를 구조화된 Markdown으로 정리

### 3. 고양이 울음 가이드 탭 신규 (고가치 콘텐츠)

기존 상단 5개 메뉴(소리 분석·울음 DB·감정 일지·빈도·알림·커뮤니티) 옆에 **가이드** 탭과 푸터 링크를 추가했습니다(`#guide`). 모든 내용은 앱의 실제 기준 데이터베이스와 FAQ에 근거한 사실 정보이며 4개 언어로 번역됩니다.

- 8가지 대표 울음소리 한눈에 보기(감정·주파수·길이·의미·기본 대처·주의점) + 각 소리로 분석 테스트 버튼
- 정확도 높은 녹음 방법 4단계
- 수의사 상담이 필요한 신호 6가지(24시간 무뇨, 호흡 이상, 구토·설사 2일 이상 등)
- 자주 묻는 질문(FAQ) 8문항 (접기/펼치기)

### 4. 4개 언어(한국어·영어·일본어·중국어 간체) 완전 지원

기존에는 한국어만 제공되던 앱 전체 UI를 4개 언어로 번역했습니다.

- `src/i18n.tsx`: 언어 상태·로컬스토리지 저장·`?lang=ko|en|ja|zh` 쿼리 인식·`<html lang>`·`document.title`·description·OG 메타 실시간 갱신, `**굵게**` 토큰을 렌더링하는 `RichText` 컴포넌트
- `src/i18n/en.ts`, `ja.ts`, `zh.ts`: 649개 UI·데이터 문자열 번역 사전(헤더·푸터·모달·오류 메시지·aria-label·placeholder·alt·법적 고지·프라이버시·이용약관·8가지 울음 DB·가이드·홍보 스튜디오·알림 메시지 포함)
- 헤더 우측 **언어 선택** 드롭다운(한국어/English/日本語/简体中文) 추가, 선택 시 URL의 `?lang=`과 저장값이 함께 갱신되어 `hreflang` URL과 일치
- 날짜 표시 로케일, 감정 라벨·기준 패턴 이름·신호 수준(`높음`/`보통`/`추가 확인 필요`/`뚜렷한 근거 없음`)을 현재 언어로 표시
- AI 분석 API(`functions/api/analyze-cat-sound.ts`, `server.ts`)에 `language` 파라미터 지원 추가: 비한국어 모드에서는 Gemini가 요약·상황 해석·조언 등을 선택한 언어로 작성하며, 실패 시 기본 문구와 오류 메시지도 선택 언어로 응답합니다(내부 신호 수준 코드는 저장 일관성을 위해 유지하고 화면에서 번역)

## 생성/수정 파일

### 신규 생성

| 파일 | 설명 |
| --- | --- |
| `src/i18n.tsx` | 4개 언어 i18n 컨텍스트·문서 메타 갱신·RichText |
| `src/i18n/en.ts` | 영어 번역 사전(649개 키) |
| `src/i18n/ja.ts` | 일본어 번역 사전(649개 키) |
| `src/i18n/zh.ts` | 중국어 간체 번역 사전(649개 키) |
| `src/components/CatCareGuideView.tsx` | 고양이 울음 가이드 탭(8가지 울음·녹음 방법·병원 신호·FAQ) |
| `public/llms.txt` | GEO용 사이트 요약 문서 |
| `SEO-GEO-README.md` | 이 문서 |

### 수정

| 파일 | 주요 변경 |
| --- | --- |
| `index.html` | title/description/keywords/hreflang/OG/Twitter 보강, JSON-LD(@graph: WebSite·Organization·WebApplication·HowTo·FAQPage), noscript 요약. AdSense 태그 원문 보존 |
| `public/robots.txt` | AI 크롤러 허용 규칙 추가 |
| `public/sitemap.xml` | 4개 언어 URL + hreflang 대체 링크 + lastmod 2026-12-19 |
| `src/App.tsx` | i18n 적용, 언어 선택기, 가이드 탭·푸터 링크 추가, 기본값·토스트·모달 문구 번역 |
| `src/types.ts` | `AppTab`에 `guide` 추가 |
| `src/components/SoundAnalyzerView.tsx` | 전체 UI i18n, API 요청에 `language` 전달, 분석 결과 라벨 번역 |
| `src/components/VocalDatabaseView.tsx` | 전체 UI·패턴 데이터 i18n |
| `src/components/SoundJournalView.tsx` | 전체 UI i18n, 날짜 로케일 |
| `src/components/AlertsAndFrequencyView.tsx` | 전체 UI·알림 메시지 i18n |
| `src/components/CommunityView.tsx` | 전체 UI i18n, 공유 문구 번역 |
| `src/components/CatProfileModal.tsx` | 전체 UI·프리셋 i18n |
| `src/components/LegalInfoView.tsx` | 소개·개인정보처리방침·이용약관 전문 4개 언어 i18n |
| `src/components/PromoVideoStudioView.tsx` | 5컷 홍보 스튜디오 UI·장면 문구·캔버스 브랜드명 i18n |
| `src/components/ErrorBoundary.tsx` | 오류 화면 i18n |
| `functions/api/analyze-cat-sound.ts` | `language` 파라미터·출력 언어 지시·다국어 기본 문구·오류 메시지 |
| `server.ts` | 개발 서버 동일 언어 지원 |

### 변경하지 않은 파일 (보존 확인)

- `public/ads.txt` — SHA-256 동일
- `public/google488ff891c0ae2975.html`, `public/naver80a211ebe7db04766710971e35eb41cb.html`, `public/BingSiteAuth.xml` 및 `public/assets/aistudio/*` 인증 파일 — SHA-256 동일
- AdSense 메타 태그와 `adsbygoogle.js?client=ca-pub-8987431890843095` 스크립트 — 원문 그대로
- `src/data/*`, `src/utils/*`, `src/firebase.ts`, `vite.config.ts`, `package.json`, 이미지·사운드 파일 — 변경 없음

## 검증 결과

- `npx tsc --noEmit`: 오류 0
- `npm run build`(Vite 8): 성공
- `node --check eslint.config.js`: 통과
- jsdom 시뮬레이션: 4개 언어 × 10개 화면(스튜디오·울음 DB·감정 일지·빈도/알림·커뮤니티·가이드·소개·개인정보·이용약관·홍보 스튜디오) = 40개 렌더링 — 콘솔 오류 0건, 비한국어 모드 미번역 한글 0건
- 언어 전환 테스트: ko → en → ja → zh → ko 전환 시 `<html lang>`, `document.title`, meta description, 본문, URL(`?lang=`) 즉시 반영, 오류 0
- AdSense·인증 파일 보존 및 빌드 산출물(`dist/`) 내 파일 존재·이미지 10개·사운드 8개 참조 무결성 확인
- sitemap.xml XML 파싱 및 JSON-LD 파싱 확인

## 참고

- `?lang=` 쿼리 기반 다국어이므로 Cloudflare Pages에서 별도 라우팅 설정 없이 동작합니다.
- `sitemap.xml`의 `?lang=` URL은 같은 HTML을 제공하며, 앱이 쿼리를 읽어 언어를 전환합니다.
- 기준 울음소리 샘플 음원은 기존과 동일하게 Wikimedia Commons 출처를 유지합니다.
