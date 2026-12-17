/*
 * calc.js — 순수 계산 로직 (화면/DOM과 무관)
 * ------------------------------------------------------------------
 * "순수 함수(pure function)" = 같은 입력이면 항상 같은 결과, 바깥 상태를 바꾸지 않음.
 * 그래서 브라우저 없이 node로 테스트할 수 있습니다. (tests/calc.test.js 참고)
 *
 * 날짜는 모두 'YYYY-MM-DD' 문자열로 다룹니다. (시간대 문제를 피하려고 UTC로 계산)
 * 금리는 "연 %" 숫자로 받습니다. 예) 연 5% → 5
 */
(function (root) {
  'use strict';

  var DAY_MS = 24 * 60 * 60 * 1000;

  // ---------- 날짜 도우미 ----------

  /** 'YYYY-MM-DD' → UTC 밀리초. 잘못된 값이면 NaN */
  function toTime(dateStr) {
    if (typeof dateStr !== 'string') return NaN;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    if (!m) return NaN;
    var y = +m[1], mo = +m[2] - 1, day = +m[3];
    var t = Date.UTC(y, mo, day);
    var d = new Date(t);
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo || d.getUTCDate() !== day) return NaN;
    return t;
  }

  function isValidDate(dateStr) {
    return !isNaN(toTime(dateStr));
  }

  /** UTC 밀리초 → 'YYYY-MM-DD' */
  function fromTime(t) {
    var d = new Date(t);
    var mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    var dd = String(d.getUTCDate()).padStart(2, '0');
    return d.getUTCFullYear() + '-' + mm + '-' + dd;
  }

  /** 로컬 기준 오늘 날짜 'YYYY-MM-DD' */
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function daysInMonth(year, monthIndex) {
    return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  }

  /** n개월 뒤 날짜. 1/31 + 1개월 = 2/28(또는 29)처럼 말일로 맞춤 */
  function addMonths(dateStr, n) {
    var t = toTime(dateStr);
    if (isNaN(t)) return null;
    var d = new Date(t);
    var y = d.getUTCFullYear();
    var mIdx = d.getUTCMonth() + n;
    var ty = y + Math.floor(mIdx / 12);
    var tm = ((mIdx % 12) + 12) % 12;
    var day = Math.min(d.getUTCDate(), daysInMonth(ty, tm));
    return fromTime(Date.UTC(ty, tm, day));
  }

  /** b - a 일수 (음수 가능) */
  function daysBetween(a, b) {
    return Math.round((toTime(b) - toTime(a)) / DAY_MS);
  }

  /**
   * a부터 b까지 몇 개월인지 (소수 포함).
   * 정확히 같은 날짜 기준 n개월이면 정수 n.
   * 남는 일수는 그 달의 일수로 나눠 비율로 더함.
   */
  function monthsBetween(a, b) {
    if (!isValidDate(a) || !isValidDate(b) || toTime(b) <= toTime(a)) return 0;
    var whole = 0;
    while (toTime(addMonths(a, whole + 1)) <= toTime(b)) whole++;
    var from = addMonths(a, whole);
    var to = addMonths(a, whole + 1);
    var frac = daysBetween(from, b) / daysBetween(from, to);
    return whole + frac;
  }

  /** 두 날짜 사이 연수 (365일 기준) */
  function yearsBetween(a, b) {
    return Math.max(0, daysBetween(a, b) / 365);
  }

  /** D-day: target까지 남은 일수 (지나면 음수) */
  function dday(target, today) {
    if (!isValidDate(target)) return null;
    return daysBetween(today, target);
  }

  /** 복무 진행률 0~100 (%) */
  function serviceProgress(enlist, discharge, today) {
    if (!isValidDate(enlist) || !isValidDate(discharge)) return null;
    var total = daysBetween(enlist, discharge);
    if (total <= 0) return null;
    var done = daysBetween(enlist, today);
    return Math.min(100, Math.max(0, (done / total) * 100));
  }

  // ---------- 적금/예금 계산 ----------

  /**
   * 정기적금 단리 공식 (매달 같은 날 납입, 만기 = 시작일 + n개월).
   * 이자 = 월납입액 × 연이율 × n(n+1)/2 / 12
   * 첫 달 납입금은 n개월, 마지막 납입금은 1개월 동안 이자가 붙기 때문.
   */
  function simpleInstallmentInterest(monthly, annualRatePct, n) {
    return monthly * (annualRatePct / 100) * (n * (n + 1) / 2) / 12;
  }

  /** 납입일 목록: 시작일부터 매달, 만기일 "전"까지 (만기일 당일은 납입 안 함) */
  function depositDates(startDate, maturityDate) {
    var list = [];
    if (!isValidDate(startDate) || !isValidDate(maturityDate)) return list;
    for (var k = 0; k < 600; k++) {
      var d = addMonths(startDate, k);
      if (toTime(d) >= toTime(maturityDate)) break;
      list.push(d);
    }
    return list;
  }

  /**
   * 계좌 하나의 특정 날짜(atDate) 기준 상태를 계산.
   *
   * account = {
   *   type: 'installment'(일반 적금) | 'military'(장병내일준비적금) | 'deposit'(정기예금),
   *   monthlyDeposit, principal(예금일 때 원금), startDate, maturityDate,
   *   annualRate(연 %), taxType: 'taxfree' | 'normal' | 'preferential'
   * }
   *
   * 반환: { depositCount, principal, interestPreTax, tax, interestAfterTax,
   *         matching, expectedMatching, total, matured }
   *  - 이자는 은행처럼 원 단위 버림.
   *  - 매칭지원금은 장병적금이 "만기(atDate ≥ 만기일)"일 때만 total에 포함.
   */
  function savingsAt(account, atDate, config, taxRates) {
    var cfg = config || {};
    var rates = taxRates || { taxfree: 0, normal: 0.154, preferential: 0.095 };
    var r = (Number(account.annualRate) || 0) / 100;
    var start = account.startDate;
    var maturity = account.maturityDate;
    var result = {
      depositCount: 0, principal: 0, interestPreTax: 0, tax: 0,
      interestAfterTax: 0, matching: 0, expectedMatching: 0, total: 0, matured: false
    };
    if (!isValidDate(start) || !isValidDate(maturity) || !isValidDate(atDate)) return result;
    if (toTime(atDate) < toTime(start)) return result;

    // 이자는 만기일까지만 붙음
    var accrueUntil = toTime(atDate) < toTime(maturity) ? atDate : maturity;
    var interest = 0;

    if (account.type === 'deposit') {
      var lump = Number(account.principal) || 0;
      result.depositCount = 1;
      result.principal = lump;
      interest = lump * r * monthsBetween(start, accrueUntil) / 12;
    } else {
      var monthly = Number(account.monthlyDeposit) || 0;
      var dates = depositDates(start, maturity);
      for (var i = 0; i < dates.length; i++) {
        if (toTime(dates[i]) > toTime(atDate)) break;
        result.depositCount++;
        result.principal += monthly;
        interest += monthly * r * monthsBetween(dates[i], accrueUntil) / 12;
      }
    }

    result.interestPreTax = Math.floor(interest + 1e-6);
    var taxType = account.taxType || (account.type === 'military' ? 'taxfree' : 'normal');
    var taxRate = rates[taxType] != null ? rates[taxType] : 0;
    result.tax = Math.floor(result.interestPreTax * taxRate);
    result.interestAfterTax = result.interestPreTax - result.tax;
    result.matured = toTime(atDate) >= toTime(maturity);

    if (account.type === 'military') {
      var ratio = cfg.matchingRatio != null ? cfg.matchingRatio : 1;
      result.expectedMatching = Math.floor(result.principal * ratio);
      if (result.matured) result.matching = result.expectedMatching;
    }

    result.total = result.principal + result.interestAfterTax + result.matching;
    return result;
  }

  /** 만기 시점 결과 */
  function savingsAtMaturity(account, config, taxRates) {
    return savingsAt(account, account.maturityDate, config, taxRates);
  }

  /**
   * 장병내일준비적금 한도 검사 → 경고 메시지 배열 (없으면 빈 배열)
   */
  function checkMilitaryLimits(accounts, config) {
    var cfg = config || {};
    var warnings = [];
    var military = (accounts || []).filter(function (a) { return a.type === 'military'; });
    var sum = 0;
    var byBank = {};
    military.forEach(function (a) {
      var m = Number(a.monthlyDeposit) || 0;
      sum += m;
      var bank = (a.bank || a.name || '').trim() || '(은행 미입력)';
      byBank[bank] = (byBank[bank] || 0) + m;
      var months = depositDates(a.startDate, a.maturityDate).length;
      if (cfg.maxMonths && months > cfg.maxMonths) {
        warnings.push('"' + a.name + '" 납입 기간이 ' + months + '개월로 최대 ' + cfg.maxMonths + '개월을 넘습니다.');
      }
    });
    if (cfg.monthlyLimitPerPerson && sum > cfg.monthlyLimitPerPerson) {
      warnings.push('장병적금 월 납입 합계 ' + formatKRW(sum) + '이(가) 개인 한도 ' + formatKRW(cfg.monthlyLimitPerPerson) + '을(를) 넘습니다.');
    }
    Object.keys(byBank).forEach(function (bank) {
      if (cfg.monthlyLimitPerBank && byBank[bank] > cfg.monthlyLimitPerBank) {
        warnings.push(bank + ' 월 납입액 ' + formatKRW(byBank[bank]) + '이(가) 은행별 한도 ' + formatKRW(cfg.monthlyLimitPerBank) + '을(를) 넘습니다.');
      }
    });
    return warnings;
  }

  // ---------- 투자 계산 ----------

  /** 투자 원금: 수량×평균단가 방식 또는 직접 입력한 금액 */
  function investedAmount(inv) {
    if (inv.mode === 'qty') return (Number(inv.qty) || 0) * (Number(inv.avgPrice) || 0);
    return Number(inv.invested) || 0;
  }

  /** 현재 평가금액: 수량 방식이고 현재가가 있으면 수량×현재가, 아니면 직접 입력값 */
  function currentValue(inv) {
    if (inv.mode === 'qty' && inv.currentPrice != null && inv.currentPrice !== '') {
      return (Number(inv.qty) || 0) * (Number(inv.currentPrice) || 0);
    }
    return Number(inv.currentValue) || 0;
  }

  /** 수익률(%) = (평가금액 - 원금) / 원금 × 100. 원금 0이면 null */
  function returnPct(invested, value) {
    if (!invested) return null;
    return ((value - invested) / invested) * 100;
  }

  function investmentSummary(inv) {
    var invested = investedAmount(inv);
    var value = currentValue(inv);
    return { invested: invested, value: value, profit: value - invested, returnPct: returnPct(invested, value) };
  }

  function portfolioSummary(investments) {
    var invested = 0, value = 0;
    (investments || []).forEach(function (inv) {
      invested += investedAmount(inv);
      value += currentValue(inv);
    });
    return { invested: invested, value: value, profit: value - invested, returnPct: returnPct(invested, value) };
  }

  /** 복리 예상: value × (1 + 연수익률)^연수 */
  function projectValue(value, annualReturnPct, years) {
    var r = (Number(annualReturnPct) || 0) / 100;
    if (years <= 0) return value;
    return value * Math.pow(1 + r, years);
  }

  // ---------- 대시보드 종합 ----------

  /**
   * 전체 자산 요약
   * state = { profile: {dischargeDate}, savings: [], investments: [], settings: {assumedReturn} }
   * 반환: { now: {savings, investments, total}, projection: {date, savings, matching, investments, total} | null }
   */
  function dashboardSummary(state, today, config, taxRates) {
    var savings = state.savings || [];
    var investments = state.investments || [];
    var savingsNow = 0;
    savings.forEach(function (a) { savingsNow += savingsAt(a, today, config, taxRates).total; });
    var invNow = portfolioSummary(investments).value;

    var result = { now: { savings: savingsNow, investments: invNow, total: savingsNow + invNow }, projection: null };

    var discharge = state.profile && state.profile.dischargeDate;
    if (isValidDate(discharge)) {
      var target = toTime(discharge) > toTime(today) ? discharge : today;
      var sSum = 0, sPrincipal = 0, sInterest = 0, match = 0;
      savings.forEach(function (a) {
        var s = savingsAt(a, target, config, taxRates);
        sSum += s.total;
        sPrincipal += s.principal;
        sInterest += s.interestAfterTax;
        match += s.matching;
      });
      var assumed = (state.settings && state.settings.assumedReturn) || 0;
      var invProj = projectValue(invNow, assumed, yearsBetween(today, target));
      result.projection = {
        date: target,
        savings: sSum,
        savingsPrincipal: sPrincipal,
        savingsInterest: sInterest,
        matching: match,
        investments: Math.round(invProj),
        total: Math.round(sSum + invProj)
      };
    }
    return result;
  }

  // ---------- 포맷 ----------

  /** 1234567 → '1,234,567원' */
  function formatKRW(n) {
    if (n == null || isNaN(n)) return '-';
    return Math.round(n).toLocaleString('ko-KR') + '원';
  }

  /** 12345678 → '1,235만원' (큰 금액 간단 표시) */
  function formatManwon(n) {
    if (n == null || isNaN(n)) return '-';
    var man = Math.round(n / 10000);
    return man.toLocaleString('ko-KR') + '만원';
  }

  /** 12.345 → '+12.35%' */
  function formatPct(p) {
    if (p == null || isNaN(p)) return '-';
    return (p > 0 ? '+' : '') + p.toFixed(2) + '%';
  }

  var Calc = {
    toTime: toTime, isValidDate: isValidDate, todayStr: todayStr, addMonths: addMonths,
    daysBetween: daysBetween, monthsBetween: monthsBetween, yearsBetween: yearsBetween,
    dday: dday, serviceProgress: serviceProgress,
    simpleInstallmentInterest: simpleInstallmentInterest, depositDates: depositDates,
    savingsAt: savingsAt, savingsAtMaturity: savingsAtMaturity, checkMilitaryLimits: checkMilitaryLimits,
    investedAmount: investedAmount, currentValue: currentValue, returnPct: returnPct,
    investmentSummary: investmentSummary, portfolioSummary: portfolioSummary, projectValue: projectValue,
    dashboardSummary: dashboardSummary,
    formatKRW: formatKRW, formatManwon: formatManwon, formatPct: formatPct
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Calc;
  } else {
    root.Calc = Calc;
  }
})(typeof window !== 'undefined' ? window : this);
