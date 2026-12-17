/*
 * config.js — 장병내일준비적금 규칙 설정 파일 (직접 수정 가능!)
 * ------------------------------------------------------------------
 * 제도는 매년 예산/법 개정으로 바뀔 수 있습니다.
 * 바뀌면 이 파일의 숫자만 고치면 앱 전체 계산에 반영됩니다.
 *
 * 조사일: 2026-12-17 (웹 검색 기준)
 *
 * [출처]
 * 1) 병무청 공지 「사회복무요원 장병내일준비적금 재정지원(사회복귀준비금) 안내」
 *    https://www.mma.go.kr/board/boardView.do?gesipan_id=2&gsgeul_no=1518779&mc=usr0000379
 *    - 매칭비율: '22년 원리금의 33%, '23년 원리금의 71%, '24년~ 입금액(원금)의 100%
 *    - 가입한도: '25년 1월부터 개인별 월 최대 55만원, 은행별 월 최대 30만원
 *    - 가입기간: 최소 1개월 ~ 최대 24개월 (사회복무요원 최대 21개월)
 *    - 잔여 복무기간 1개월 이상이면 가입 가능
 *    - 만기 전 해지하면 매칭지원금 없음
 * 2) 병역법 시행령 제158조의2(적금의 정부지원) — 국가법령정보센터
 *    https://law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lspttninfSeq=171035
 *    - "입금액의 100퍼센트에 해당하는 금액", 만기일 전 해지 시 미지원
 * 3) 조세특례제한법 제91조의19(장병내일준비적금에 대한 비과세) — 국가법령정보센터
 *    https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1021454851
 *    - 2026년 12월 31일까지 가입 시 이자소득 비과세 (비과세 한도: 월 55만원, 최대 24개월)
 *    - 비과세 가입기한 연장(예: 2029년까지, 월 65만원으로 상향) 개정안이 2026년에 발의됨
 *      (세정일보 2026-08-11 https://www.sejungilbo.com/news/articleView.html?idxno=59613)
 *      → 통과 여부는 직접 확인 필요!
 * 4) 정책브리핑 「'장병내일준비적금' 납입 한도, 월 40만원에서 55만 원으로!」 (2025-02-20)
 *    https://www.korea.kr/news/customizedNewsView.do?newsId=148939714
 *
 * ⚠️ 불확실한 점: 2027년 이후 한도/매칭비율/비과세 연장 여부는 조사 시점에 확정되지 않았습니다.
 *    은행 금리(기본 연 5% 내외 + 우대금리)는 은행마다 다르니 본인 통장 기준으로 입력하세요.
 */
(function (root) {
  var MILITARY_SAVINGS_CONFIG = {
    researchedAt: '2026-12-17',

    // 정부 매칭지원금 비율: 납입 원금 × matchingRatio (1 = 100%)
    matchingRatio: 1.0,

    // 개인별(모든 은행 합산) 월 납입 한도 (원)
    monthlyLimitPerPerson: 550000,

    // 은행 1곳당 월 납입 한도 (원) — 최대 2개 은행까지 나눠 가입
    monthlyLimitPerBank: 300000,

    // 최대 가입기간 (개월)
    maxMonths: 24,

    // 비과세 여부 / 비과세 가입기한
    taxFree: true,
    taxFreeJoinDeadline: '2026-12-31',

    // 일반적인 기본금리 참고값 (연, 소수) — 실제 금리는 각자 입력
    typicalBaseRate: 0.05,

    // 연도별 매칭 비율 기록 (참고용)
    history: [
      { year: 2022, ratio: 0.33, basis: '원리금' },
      { year: 2023, ratio: 0.71, basis: '원리금' },
      { year: 2024, ratio: 1.0, basis: '원금' },
      { year: 2025, ratio: 1.0, basis: '원금' },
      { year: 2026, ratio: 1.0, basis: '원금' }
    ],

    sources: [
      { title: '병무청 - 장병내일준비적금 재정지원 안내', url: 'https://www.mma.go.kr/board/boardView.do?gesipan_id=2&gsgeul_no=1518779&mc=usr0000379' },
      { title: '병역법 시행령 제158조의2 (적금의 정부지원)', url: 'https://law.go.kr/LSW/lsLinkCommonInfo.do?chrClsCd=010202&lspttninfSeq=171035' },
      { title: '조세특례제한법 제91조의19 (비과세)', url: 'https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1021454851' },
      { title: '정책브리핑 - 납입 한도 55만원 확대 (2025.02)', url: 'https://www.korea.kr/news/customizedNewsView.do?newsId=148939714' }
    ]
  };

  // 일반 과세 적금의 이자소득세율 (소득세 14% + 지방소득세 1.4%)
  var TAX_RATES = {
    taxfree: 0,
    normal: 0.154,
    preferential: 0.095 // 세금우대 (농특세 포함 9.5%)
  };

  var exported = { MILITARY_SAVINGS_CONFIG: MILITARY_SAVINGS_CONFIG, TAX_RATES: TAX_RATES };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported; // Node.js (테스트)
  } else {
    root.AppConfig = exported; // 브라우저
  }
})(typeof window !== 'undefined' ? window : this);
