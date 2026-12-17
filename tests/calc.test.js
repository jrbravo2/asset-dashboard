/*
 * tests/calc.test.js — calc.js 단위 테스트 (Node.js 내장 assert 사용)
 * ------------------------------------------------------------------
 * 실행 방법: node tests/calc.test.js
 * 외부 패키지(jest 등) 설치 없이 Node.js만 있으면 바로 실행됩니다.
 */
'use strict';

const assert = require('node:assert/strict');
const Calc = require('../js/calc.js');
const { MILITARY_SAVINGS_CONFIG, TAX_RATES } = require('../js/config.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS:', name);
  } catch (err) {
    failed++;
    console.error('  FAIL:', name);
    console.error('   ', err.message);
  }
}

console.log('=== asset-dashboard 계산 로직 테스트 ===');

// 1. 날짜 도우미
test('유효/무효 날짜 판별 (윤년 및 2월 31일 포함)', () => {
  assert.equal(Calc.isValidDate('2026-12-17'), true);
  assert.equal(Calc.isValidDate('2024-02-29'), true);  // 윤년
  assert.equal(Calc.isValidDate('2026-02-29'), false); // 평년
  assert.equal(Calc.isValidDate('2026-02-31'), false);
  assert.equal(Calc.isValidDate('invalid'), false);
  assert.equal(Calc.isValidDate(''), false);
});

test('addMonths 말일 보정 (1/31 + 1개월 = 2/28)', () => {
  assert.equal(Calc.addMonths('2025-01-31', 1), '2025-02-28');
  assert.equal(Calc.addMonths('2024-01-31', 1), '2024-02-29'); // 윤년
  assert.equal(Calc.addMonths('2025-03-15', 18), '2026-09-15');
});

test('D-day 및 복무 진행률 계산', () => {
  assert.equal(Calc.dday('2026-12-31', '2026-12-17'), 14);
  assert.equal(Calc.dday('2026-12-17', '2026-12-17'), 0);
  assert.equal(Calc.dday('2026-12-01', '2026-12-17'), -16);

  assert.equal(Calc.serviceProgress('2025-01-01', '2025-01-11', '2025-01-06'), 50);
  assert.equal(Calc.serviceProgress('2025-01-01', '2025-01-11', '2024-12-20'), 0);
  assert.equal(Calc.serviceProgress('2025-01-01', '2025-01-11', '2025-02-01'), 100);
});

// 2. 정기적금 단리 & 장병내일준비적금 매칭지원금
test('정기적금 단리 공식 (월 30만원, 연 5%, 18개월)', () => {
  // 300000 * 0.05 * (18*19/2) / 12 = 213,750원
  const interest = Calc.simpleInstallmentInterest(300000, 5, 18);
  assert.equal(Math.round(interest), 213750);
});

test('장병내일준비적금 만기 계산 (비과세 + 100% 매칭지원금)', () => {
  const acc = {
    name: '장병적금 KB',
    bank: '국민은행',
    type: 'military',
    monthlyDeposit: 300000,
    startDate: '2025-01-01',
    maturityDate: '2026-07-01', // 정확히 18개월
    annualRate: 5,
    taxType: 'taxfree'
  };

  // 시작 전
  const before = Calc.savingsAt(acc, '2024-12-31', MILITARY_SAVINGS_CONFIG, TAX_RATES);
  assert.equal(before.total, 0);

  // 중도 (6개월 경과 시점: 7회차 납입 완료, 만기 전이므로 matching=0, expectedMatching=원금 100%)
  const mid = Calc.savingsAt(acc, '2025-07-01', MILITARY_SAVINGS_CONFIG, TAX_RATES);
  assert.equal(mid.depositCount, 7);
  assert.equal(mid.principal, 2100000);
  assert.equal(mid.matured, false);
  assert.equal(mid.matching, 0);
  assert.equal(mid.expectedMatching, 2100000);

  // 만기 시점
  const mat = Calc.savingsAtMaturity(acc, MILITARY_SAVINGS_CONFIG, TAX_RATES);
  assert.equal(mat.matured, true);
  assert.equal(mat.depositCount, 18);
  assert.equal(mat.principal, 5400000);
  assert.equal(mat.interestPreTax, 213750);
  assert.equal(mat.tax, 0);
  assert.equal(mat.interestAfterTax, 213750);
  assert.equal(mat.matching, 5400000);
  assert.equal(mat.total, 5400000 + 213750 + 5400000);
});

test('일반 적금 과세 (15.4%) 계산', () => {
  const acc = {
    name: '일반 적금',
    type: 'installment',
    monthlyDeposit: 200000,
    startDate: '2025-01-01',
    maturityDate: '2026-01-01', // 12개월
    annualRate: 4,
    taxType: 'normal'
  };
  const mat = Calc.savingsAtMaturity(acc, MILITARY_SAVINGS_CONFIG, TAX_RATES);
  // 세전 이자 = 200000 * 0.04 * (12*13/2) / 12 = 52,000원
  // 세금 = floor(52000 * 0.154) = 8,008원
  assert.equal(mat.principal, 2400000);
  assert.equal(mat.interestPreTax, 52000);
  assert.equal(mat.tax, 8008);
  assert.equal(mat.interestAfterTax, 43992);
  assert.equal(mat.matching, 0);
  assert.equal(mat.total, 2443992);
});

test('정기예금 단리 계산 (100만원, 연 3.6%, 12개월, 일반과세)', () => {
  const acc = {
    name: '정기예금',
    type: 'deposit',
    principal: 1000000,
    startDate: '2025-01-01',
    maturityDate: '2026-01-01',
    annualRate: 3.6,
    taxType: 'normal'
  };
  const mat = Calc.savingsAtMaturity(acc, MILITARY_SAVINGS_CONFIG, TAX_RATES);
  // 세전 이자 = 36,000원, 세금 = floor(36000 * 0.154) = 5,544원
  assert.equal(mat.principal, 1000000);
  assert.equal(mat.interestPreTax, 36000);
  assert.equal(mat.tax, 5544);
  assert.equal(mat.interestAfterTax, 30456);
  assert.equal(mat.total, 1030456);
});

test('장병내일준비적금 한도 경고 검사 (개인 55만원 / 은행별 30만원 / 24개월)', () => {
  // 정상 케이스: 30만 + 25만 = 55만
  const ok = Calc.checkMilitaryLimits([
    { name: 'KB', bank: '국민은행', type: 'military', monthlyDeposit: 300000, startDate: '2025-01-01', maturityDate: '2026-07-01' },
    { name: 'IBK', bank: '기업은행', type: 'military', monthlyDeposit: 250000, startDate: '2025-01-01', maturityDate: '2026-07-01' }
  ], MILITARY_SAVINGS_CONFIG);
  assert.equal(ok.length, 0);

  // 초과 케이스: 같은 은행 35만원 + 합계 60만원 + 25개월
  const bad = Calc.checkMilitaryLimits([
    { name: 'KB', bank: '국민은행', type: 'military', monthlyDeposit: 350000, startDate: '2025-01-01', maturityDate: '2027-02-01' },
    { name: 'IBK', bank: '기업은행', type: 'military', monthlyDeposit: 250000, startDate: '2025-01-01', maturityDate: '2026-07-01' }
  ], MILITARY_SAVINGS_CONFIG);
  assert.equal(bad.length, 3);
});

// 3. 투자 및 수익률 계산
test('투자 손익 및 수익률 (금액 직접 입력 / 수량×단가 방식)', () => {
  const inv1 = { mode: 'amount', invested: 1000000, currentValue: 1250000 };
  const s1 = Calc.investmentSummary(inv1);
  assert.equal(s1.invested, 1000000);
  assert.equal(s1.value, 1250000);
  assert.equal(s1.profit, 250000);
  assert.equal(s1.returnPct, 25);

  const inv2 = { mode: 'qty', qty: 10, avgPrice: 50000, currentPrice: 45000 };
  const s2 = Calc.investmentSummary(inv2);
  assert.equal(s2.invested, 500000);
  assert.equal(s2.value, 450000);
  assert.equal(s2.profit, -50000);
  assert.equal(s2.returnPct, -10);

  // 원금 0원일 때 수익률 null
  const invZero = { mode: 'amount', invested: 0, currentValue: 10000 };
  assert.equal(Calc.investmentSummary(invZero).returnPct, null);

  // 포트폴리오 합산
  const port = Calc.portfolioSummary([inv1, inv2]);
  assert.equal(port.invested, 1500000);
  assert.equal(port.value, 1700000);
  assert.equal(port.profit, 200000);
  assert.ok(Math.abs(port.returnPct - (200000 / 1500000) * 100) < 1e-9);
});

test('복리 예상 수익 계산 (projectValue)', () => {
  assert.equal(Math.round(Calc.projectValue(1000000, 10, 2)), 1210000);
  assert.equal(Calc.projectValue(1000000, 0, 2), 1000000);
  assert.equal(Calc.projectValue(1000000, 10, 0), 1000000);
});

// 4. 대시보드 종합 전망
test('대시보드 전역일 예상 자산 종합 계산', () => {
  const state = {
    profile: { dischargeDate: '2026-07-01' },
    savings: [
      {
        name: '장병적금',
        type: 'military',
        monthlyDeposit: 500000,
        startDate: '2025-01-01',
        maturityDate: '2026-07-01',
        annualRate: 5,
        taxType: 'taxfree'
      }
    ],
    investments: [
      { mode: 'amount', invested: 1000000, currentValue: 1000000 }
    ],
    settings: { assumedReturn: 10 }
  };

  const summary = Calc.dashboardSummary(state, '2025-07-01', MILITARY_SAVINGS_CONFIG, TAX_RATES);
  assert.equal(summary.now.investments, 1000000);
  assert.ok(summary.now.savings > 3500000); // 7회 납입(350만) + 경과 이자
  assert.ok(summary.projection !== null);
  assert.equal(summary.projection.matching, 9000000); // 50만 × 18개월 × 100%
  assert.equal(summary.projection.savingsPrincipal, 9000000);
  assert.equal(summary.projection.investments, 1100000); // 정확히 1년, 연 10%
  assert.equal(
    summary.projection.total,
    summary.projection.savings + summary.projection.investments
  );
});

// 5. 포맷터
test('원화/만원/퍼센트 포맷터', () => {
  assert.equal(Calc.formatKRW(1234567), '1,234,567원');
  assert.equal(Calc.formatManwon(12345678), '1,235만원');
  assert.equal(Calc.formatPct(12.345), '+12.35%');
  assert.equal(Calc.formatPct(-3.5), '-3.50%');
  assert.equal(Calc.formatPct(null), '-');
});

console.log(`\n결과: ${passed}개 통과, ${failed}개 실패`);
if (failed > 0) process.exit(1);
