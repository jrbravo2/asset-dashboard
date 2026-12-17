/*
 * app.js — 화면(DOM) 렌더링 및 사용자 이벤트 처리
 * ------------------------------------------------------------------
 * 데이터 흐름:
 *   사용자 입력 -> state 객체 수정 -> AppStorage.saveState(state) -> renderAll()
 *
 * 계산은 모두 Calc(js/calc.js)에 맡기고,
 * 이 파일은 "state를 화면에 그리는 일"과 "버튼/폼 이벤트를 받는 일"만 담당합니다.
 */
(function () {
  'use strict';

  var CFG = window.AppConfig.MILITARY_SAVINGS_CONFIG;
  var TAX_RATES = window.AppConfig.TAX_RATES;
  var Calc = window.Calc;
  var Storage = window.AppStorage;
  var Charts = window.AppCharts;

  var state = Storage.loadState() || Storage.createEmptyState();
  var toastTimer = null;

  // ---------- 공통 도우미 ----------

  function $(id) {
    return document.getElementById(id);
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    var el = $('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 2400);
  }

  function saveAndRender(toastMsg) {
    Storage.saveState(state);
    renderAll();
    if (toastMsg) showToast(toastMsg);
  }

  function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      var active = btn.getAttribute('data-tab') === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(function (panel) {
      panel.classList.toggle('active', panel.id === 'panel-' + tabName);
    });
  }

  // ---------- 렌더링 함수들 ----------

  function renderHeader() {
    var today = Calc.todayStr();
    var dday = Calc.dday(state.profile.dischargeDate, today);
    var prog = Calc.serviceProgress(state.profile.enlistDate, state.profile.dischargeDate, today);

    var badge = $('headerDday');
    var text = $('headerProgressText');
    var bar = $('headerProgressBar');

    if (dday === null) {
      badge.textContent = '전역일 미설정';
      text.textContent = '프로필에서 날짜를 입력하세요';
      bar.style.width = '0%';
      return;
    }

    if (dday > 0) {
      badge.textContent = '전역 D-' + dday;
    } else if (dday === 0) {
      badge.textContent = '전역 D-DAY!';
    } else {
      badge.textContent = '전역 +' + Math.abs(dday) + '일';
    }

    if (prog !== null) {
      text.textContent = '복무 진행률 ' + prog.toFixed(1) + '%';
      bar.style.width = prog.toFixed(1) + '%';
    } else {
      text.textContent = '입대일을 입력하면 진행률이 표시됩니다';
      bar.style.width = '0%';
    }
  }

  function renderWelcomeBanner() {
    var isEmpty =
      state.savings.length === 0 &&
      state.investments.length === 0 &&
      state.snapshots.length === 0 &&
      !state.profile.dischargeDate;
    $('welcomeBanner').classList.toggle('hidden', !isEmpty);
  }

  function renderDashboard() {
    var today = Calc.todayStr();
    var summary = Calc.dashboardSummary(state, today, CFG, TAX_RATES);
    var port = Calc.portfolioSummary(state.investments);

    $('dashTotalNow').textContent = Calc.formatKRW(summary.now.total);
    $('dashTotalSub').textContent =
      '예·적금 ' + Calc.formatManwon(summary.now.savings) + ' + 투자 ' + Calc.formatManwon(summary.now.investments);

    $('dashSavingsNow').textContent = Calc.formatKRW(summary.now.savings);

    // 만기 예정 매칭지원금 합계
    var expectedMatchingSum = 0;
    var monthlySavingsSum = 0;
    state.savings.forEach(function (a) {
      var mat = Calc.savingsAtMaturity(a, CFG, TAX_RATES);
      expectedMatchingSum += mat.matching;
      if (a.type !== 'deposit') monthlySavingsSum += Number(a.monthlyDeposit) || 0;
    });
    $('dashSavingsSub').textContent = expectedMatchingSum > 0
      ? '만기 시 예상 매칭지원금 +' + Calc.formatManwon(expectedMatchingSum)
      : '보유 계좌 ' + state.savings.length + '개';

    $('dashInvNow').textContent = Calc.formatKRW(summary.now.investments);
    if (state.investments.length > 0) {
      var sign = port.profit > 0 ? '+' : '';
      $('dashInvSub').textContent = '손익 ' + sign + Calc.formatKRW(port.profit) + ' (' + Calc.formatPct(port.returnPct) + ')';
    } else {
      $('dashInvSub').textContent = '등록된 종목 없음';
    }

    // 전역일 예상 자산
    var assumedInput = $('assumedReturnInput');
    if (document.activeElement !== assumedInput) {
      assumedInput.value = state.settings.assumedReturn || 0;
    }

    var projBox = $('projBreakdown');
    if (summary.projection) {
      var p = summary.projection;
      $('dashProjTotal').textContent = Calc.formatKRW(p.total);
      $('dashProjSub').textContent = p.date + ' 기준 (매칭 ' + Calc.formatManwon(p.matching) + ' 포함)';
      $('projDateLabel').textContent =
        p.date + ' 기준 예상 만기 수령액(매칭지원금 포함) + 투자 예상액 (연 ' + (state.settings.assumedReturn || 0) + '% 가정)';

      projBox.innerHTML =
        '<div class="proj-item"><span>예·적금 납입 원금</span><strong>' + esc(Calc.formatKRW(p.savingsPrincipal)) + '</strong></div>' +
        '<div class="proj-item"><span>예·적금 세후 이자</span><strong>+' + esc(Calc.formatKRW(p.savingsInterest)) + '</strong></div>' +
        '<div class="proj-item highlight"><span>정부 매칭지원금</span><strong>+' + esc(Calc.formatKRW(p.matching)) + '</strong></div>' +
        '<div class="proj-item"><span>투자 예상 평가액</span><strong>' + esc(Calc.formatKRW(p.investments)) + '</strong></div>';
    } else {
      $('dashProjTotal').textContent = '전역일 미설정';
      $('dashProjSub').textContent = '프로필·백업 탭에서 전역일을 입력하세요';
      $('projDateLabel').textContent = '전역일을 설정하면 만기 이자·매칭지원금·투자 수익을 합산해 보여줍니다.';
      projBox.innerHTML =
        '<div class="proj-item" style="grid-column: 1 / -1;">' +
        '<span>안내</span>' +
        '<strong>프로필·백업 탭에서 전역일을 입력하면 전역일 예상 자산이 표시됩니다.</strong>' +
        '</div>';
    }

    // 월급 대비 월 적금 저축률 표시
    var rateBox = $('savingsRateBox');
    var pay = Number(state.profile.monthlyPay) || 0;
    if (pay > 0 && monthlySavingsSum > 0) {
      var savePct = Math.min(999, (monthlySavingsSum / pay) * 100);
      rateBox.classList.remove('hidden');
      rateBox.innerHTML =
        '월급 <strong>' + esc(Calc.formatKRW(pay)) + '</strong> 중 매월 적금 <strong>' +
        esc(Calc.formatKRW(monthlySavingsSum)) + '</strong> 납입 중 (저축률 <strong>' + savePct.toFixed(1) + '%</strong>)';
    } else {
      rateBox.classList.add('hidden');
    }

    // 차트 렌더링
    Charts.renderDonutChart(
      $('donutChartContainer'),
      [
        { label: '예·적금 (현재)', value: summary.now.savings, color: '#10b981' },
        { label: '투자 평가액', value: summary.now.investments, color: '#2563eb' }
      ],
      Calc.formatKRW,
      Calc.formatManwon
    );

    Charts.renderLineChart($('dashLineChartContainer'), state.snapshots, Calc.formatKRW, Calc.formatManwon);
  }

  function renderSavings() {
    var today = Calc.todayStr();
    var warnings = Calc.checkMilitaryLimits(state.savings, CFG);
    var warnEl = $('militaryWarnings');
    if (warnings.length > 0) {
      warnEl.classList.remove('hidden');
      warnEl.innerHTML =
        '<strong>장병내일준비적금 한도 확인이 필요합니다:</strong><ul>' +
        warnings.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') +
        '</ul>';
    } else {
      warnEl.classList.add('hidden');
    }

    var listEl = $('savingsList');
    if (state.savings.length === 0) {
      listEl.innerHTML = '<div class="empty-state">등록된 적금·예금이 없습니다. 상단의 <strong>+ 계좌 추가</strong> 버튼을 눌러 시작해 보세요.</div>';
      return;
    }

    var typeLabel = {
      military: { text: '장병내일준비적금', cls: 'badge-military' },
      installment: { text: '일반 적금', cls: 'badge-installment' },
      deposit: { text: '정기예금', cls: 'badge-deposit' }
    };
    var taxLabel = { taxfree: '비과세', normal: '일반과세 15.4%', preferential: '세금우대 9.5%' };

    listEl.innerHTML = state.savings.map(function (acc) {
      var now = Calc.savingsAt(acc, today, CFG, TAX_RATES);
      var mat = Calc.savingsAtMaturity(acc, CFG, TAX_RATES);
      var tInfo = typeLabel[acc.type] || typeLabel.installment;
      var amountDesc = acc.type === 'deposit'
        ? '예치금 ' + Calc.formatKRW(acc.principal)
        : '월 ' + Calc.formatKRW(acc.monthlyDeposit);

      return (
        '<article class="item-card">' +
        '  <div class="item-top">' +
        '    <div>' +
        '      <div class="item-title-row">' +
        '        <h3 class="item-title">' + esc(acc.name) + '</h3>' +
        '        <span class="badge ' + tInfo.cls + '">' + tInfo.text + '</span>' +
        (acc.bank ? '<span class="badge">' + esc(acc.bank) + '</span>' : '') +
        '      </div>' +
        '      <div class="item-meta">' +
                 esc(amountDesc) + ' · 연 ' + Number(acc.annualRate).toFixed(2) + '% (' + esc(taxLabel[acc.taxType] || '') + ') · ' +
                 esc(acc.startDate) + ' ~ ' + esc(acc.maturityDate) +
        '      </div>' +
        '    </div>' +
        '    <div class="btn-row">' +
        '      <button type="button" class="btn btn-secondary btn-sm" data-edit-sav="' + esc(acc.id) + '">수정</button>' +
        '      <button type="button" class="btn btn-danger btn-sm" data-del-sav="' + esc(acc.id) + '">삭제</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="item-metrics">' +
        '    <div class="metric-cell"><span>현재 납입 원금 (' + now.depositCount + '회)</span><strong>' + esc(Calc.formatKRW(now.principal)) + '</strong></div>' +
        '    <div class="metric-cell"><span>현재 평가액 (세후)</span><strong>' + esc(Calc.formatKRW(now.total)) + '</strong></div>' +
        '    <div class="metric-cell"><span>만기 예상 이자 / 매칭</span><strong class="text-pos">+' + esc(Calc.formatKRW(mat.interestAfterTax)) +
              (acc.type === 'military' ? ' / 매칭 +' + esc(Calc.formatKRW(mat.matching)) : '') + '</strong></div>' +
        '    <div class="metric-cell"><span>만기 예상 총 수령액</span><strong>' + esc(Calc.formatKRW(mat.total)) + '</strong></div>' +
        '  </div>' +
        '</article>'
      );
    }).join('');
  }

  function renderMilitaryDisclaimer() {
    $('militaryRuleList').innerHTML =
      '<li><strong>정부 매칭지원금:</strong> 만기 해지 시 납입 원금의 <strong>' + Math.round(CFG.matchingRatio * 100) + '%</strong> 지원 (중도 해지 시 미지급)</li>' +
      '<li><strong>월 납입 한도:</strong> 개인별 월 최대 <strong>' + esc(Calc.formatKRW(CFG.monthlyLimitPerPerson)) + '</strong>, 은행 1곳당 월 최대 <strong>' + esc(Calc.formatKRW(CFG.monthlyLimitPerBank)) + '</strong></li>' +
      '<li><strong>최대 가입기간:</strong> 최대 <strong>' + CFG.maxMonths + '개월</strong> (육군 18개월 기준 보통 18회 납입)</li>' +
      '<li><strong>이자 비과세:</strong> 현재 법령상 <strong>' + esc(CFG.taxFreeJoinDeadline) + '</strong>까지 가입 시 비과세 (연장 개정안 통과 여부는 별도 확인 필요)</li>' +
      '<li><strong>규정 조사 기준일:</strong> ' + esc(CFG.researchedAt) + '</li>';

    $('militarySources').innerHTML = (CFG.sources || []).map(function (s) {
      return '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">출처: ' + esc(s.title) + '</a>';
    }).join('');
  }

  function renderInvestments() {
    var port = Calc.portfolioSummary(state.investments);
    $('invTotalInvested').textContent = Calc.formatKRW(port.invested);
    $('invTotalValue').textContent = Calc.formatKRW(port.value);

    var profitEl = $('invTotalProfit');
    var pctEl = $('invTotalPct');
    var sign = port.profit > 0 ? '+' : '';
    profitEl.textContent = sign + Calc.formatKRW(port.profit);
    pctEl.textContent = Calc.formatPct(port.returnPct);

    profitEl.className = port.profit > 0 ? 'text-pos' : (port.profit < 0 ? 'text-neg' : '');
    pctEl.className = port.profit > 0 ? 'text-pos' : (port.profit < 0 ? 'text-neg' : '');

    var listEl = $('invList');
    if (state.investments.length === 0) {
      listEl.innerHTML = '<div class="empty-state">등록된 투자 종목이 없습니다. 상단의 <strong>+ 종목 추가</strong> 버튼을 눌러 보유 종목을 기록해 보세요.</div>';
      return;
    }

    listEl.innerHTML = state.investments.map(function (inv) {
      var s = Calc.investmentSummary(inv);
      var pSign = s.profit > 0 ? '+' : '';
      var cls = s.profit > 0 ? 'text-pos' : (s.profit < 0 ? 'text-neg' : '');
      var modeMeta = inv.mode === 'qty'
        ? '수량 ' + inv.qty + ' × 평단 ' + Calc.formatKRW(inv.avgPrice) + ' (현재가 ' + Calc.formatKRW(inv.currentPrice) + ')'
        : '금액 직접 입력';
      var quickLabel = inv.mode === 'qty' ? '현재가 빠른 수정 (원)' : '현재 평가금 빠른 수정 (원)';
      var quickVal = inv.mode === 'qty' ? inv.currentPrice : inv.currentValue;

      return (
        '<article class="item-card">' +
        '  <div class="item-top">' +
        '    <div>' +
        '      <div class="item-title-row">' +
        '        <h3 class="item-title">' + esc(inv.name) + '</h3>' +
        '        <span class="badge">' + esc(inv.category) + '</span>' +
        '      </div>' +
        '      <div class="item-meta">' + esc(modeMeta) + '</div>' +
        '    </div>' +
        '    <div class="btn-row">' +
        '      <button type="button" class="btn btn-secondary btn-sm" data-edit-inv="' + esc(inv.id) + '">수정</button>' +
        '      <button type="button" class="btn btn-danger btn-sm" data-del-inv="' + esc(inv.id) + '">삭제</button>' +
        '    </div>' +
        '  </div>' +
        '  <div class="item-metrics">' +
        '    <div class="metric-cell"><span>투자 원금</span><strong>' + esc(Calc.formatKRW(s.invested)) + '</strong></div>' +
        '    <div class="metric-cell"><span>현재 평가금액</span><strong>' + esc(Calc.formatKRW(s.value)) + '</strong></div>' +
        '    <div class="metric-cell"><span>평가 손익</span><strong class="' + cls + '">' + pSign + esc(Calc.formatKRW(s.profit)) + '</strong></div>' +
        '    <div class="metric-cell"><span>수익률</span><strong class="' + cls + '">' + esc(Calc.formatPct(s.returnPct)) + '</strong></div>' +
        '  </div>' +
        '  <div class="quick-update-row">' +
        '    <span>' + quickLabel + ':</span>' +
        '    <input type="number" min="0" step="any" value="' + esc(quickVal) + '" data-quick-input="' + esc(inv.id) + '">' +
        '    <button type="button" class="btn btn-secondary btn-sm" data-quick-save="' + esc(inv.id) + '">반영</button>' +
        '  </div>' +
        '</article>'
      );
    }).join('');
  }

  function renderHistory() {
    Charts.renderLineChart($('historyLineChartContainer'), state.snapshots, Calc.formatKRW, Calc.formatManwon);

    var wrap = $('snapshotTableWrap');
    if (state.snapshots.length === 0) {
      wrap.innerHTML = '<p class="muted-text">기록된 스냅샷이 없습니다.</p>';
      return;
    }

    var sortedDesc = state.snapshots.slice().sort(function (a, b) {
      return b.date.localeCompare(a.date);
    });

    wrap.innerHTML =
      '<table class="data-table">' +
      '  <thead><tr><th>날짜</th><th class="num">예·적금</th><th class="num">투자</th><th class="num">총 자산</th><th>메모</th><th></th></tr></thead>' +
      '  <tbody>' +
      sortedDesc.map(function (sn) {
        return (
          '<tr>' +
          '  <td>' + esc(sn.date) + '</td>' +
          '  <td class="num">' + esc(Calc.formatKRW(sn.savings)) + '</td>' +
          '  <td class="num">' + esc(Calc.formatKRW(sn.investments)) + '</td>' +
          '  <td class="num"><strong>' + esc(Calc.formatKRW(sn.total)) + '</strong></td>' +
          '  <td>' + esc(sn.note || '-') + '</td>' +
          '  <td><button type="button" class="btn btn-danger btn-sm" data-del-snap="' + esc(sn.id) + '">삭제</button></td>' +
          '</tr>'
        );
      }).join('') +
      '  </tbody>' +
      '</table>';
  }

  function renderProfileForm() {
    $('profEnlist').value = state.profile.enlistDate || '';
    $('profDischarge').value = state.profile.dischargeDate || '';
    $('profMonthlyPay').value = state.profile.monthlyPay === '' ? '' : state.profile.monthlyPay;
    if (!$('snapDate').value) {
      $('snapDate').value = Calc.todayStr();
    }
  }

  function renderAll() {
    renderHeader();
    renderWelcomeBanner();
    renderDashboard();
    renderSavings();
    renderInvestments();
    renderHistory();
    renderProfileForm();
  }

  // ---------- 폼 UI 토글 도우미 ----------

  function syncSavingsFormFields() {
    var type = $('savType').value;
    var isDeposit = type === 'deposit';
    $('savMonthlyWrap').classList.toggle('hidden', isDeposit);
    $('savPrincipalWrap').classList.toggle('hidden', !isDeposit);
    $('savMonthly').required = !isDeposit;
    $('savPrincipal').required = isDeposit;
  }

  function openSavingsForm(acc) {
    var form = $('savingsForm');
    form.classList.remove('hidden');
    if (acc) {
      $('savingsFormTitle').textContent = '적금·예금 수정';
      $('savId').value = acc.id;
      $('savType').value = acc.type;
      $('savName').value = acc.name;
      $('savBank').value = acc.bank || '';
      $('savMonthly').value = acc.monthlyDeposit || '';
      $('savPrincipal').value = acc.principal || '';
      $('savStart').value = acc.startDate || '';
      $('savMaturity').value = acc.maturityDate || '';
      $('savRate').value = acc.annualRate;
      $('savTaxType').value = acc.taxType;
    } else {
      $('savingsFormTitle').textContent = '새 적금·예금 추가';
      form.reset();
      $('savId').value = '';
      $('savType').value = 'military';
      $('savRate').value = 5.0;
      $('savTaxType').value = 'taxfree';
      $('savStart').value = state.profile.enlistDate || Calc.todayStr();
      $('savMaturity').value = state.profile.dischargeDate || Calc.addMonths(Calc.todayStr(), 18);
    }
    syncSavingsFormFields();
    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function syncInvFormFields() {
    var isQty = $('invMode').value === 'qty';
    $('invInvestedWrap').classList.toggle('hidden', isQty);
    $('invCurrentValWrap').classList.toggle('hidden', isQty);
    $('invQtyWrap').classList.toggle('hidden', !isQty);
    $('invAvgPriceWrap').classList.toggle('hidden', !isQty);
    $('invCurPriceWrap').classList.toggle('hidden', !isQty);

    $('invInvested').required = !isQty;
    $('invCurrentVal').required = !isQty;
    $('invQty').required = isQty;
    $('invAvgPrice').required = isQty;
    $('invCurPrice').required = isQty;
  }

  function openInvForm(inv) {
    var form = $('invForm');
    form.classList.remove('hidden');
    if (inv) {
      $('invFormTitle').textContent = '투자 종목 수정';
      $('invId').value = inv.id;
      $('invName').value = inv.name;
      $('invCategory').value = inv.category || '기타';
      $('invMode').value = inv.mode || 'amount';
      $('invInvested').value = inv.invested || '';
      $('invCurrentVal').value = inv.currentValue || '';
      $('invQty').value = inv.qty || '';
      $('invAvgPrice').value = inv.avgPrice || '';
      $('invCurPrice').value = inv.currentPrice === '' ? '' : inv.currentPrice;
    } else {
      $('invFormTitle').textContent = '새 투자 종목 추가';
      form.reset();
      $('invId').value = '';
      $('invMode').value = 'amount';
    }
    syncInvFormFields();
    form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function recordTodaySnapshot() {
    var today = Calc.todayStr();
    var summary = Calc.dashboardSummary(state, today, CFG, TAX_RATES);
    var existing = state.snapshots.find(function (s) { return s.date === today; });
    if (existing) {
      existing.savings = summary.now.savings;
      existing.investments = summary.now.investments;
      existing.total = summary.now.total;
      existing.note = existing.note || '자동 기록';
    } else {
      state.snapshots.push({
        id: Storage.generateId('snap'),
        date: today,
        savings: summary.now.savings,
        investments: summary.now.investments,
        total: summary.now.total,
        note: '자동 기록'
      });
    }
    state.snapshots.sort(function (a, b) { return a.date.localeCompare(b.date); });
    saveAndRender(today + ' 스냅샷이 기록되었습니다.');
  }

  // ---------- 이벤트 바인딩 ----------

  function bindEvents() {
    // 탭 전환
    document.querySelectorAll('.tab-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.getAttribute('data-tab'));
      });
    });

    document.querySelectorAll('[data-goto-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.getAttribute('data-goto-tab'));
      });
    });

    // 대시보드: 연 예상 수익률 변경
    $('assumedReturnInput').addEventListener('input', function (e) {
      state.settings.assumedReturn = Number(e.target.value) || 0;
      Storage.saveState(state);
      renderDashboard();
    });

    // 오늘 스냅샷 기록 (대시보드 & 자산 기록 탭)
    $('btnQuickSnapshot').addEventListener('click', recordTodaySnapshot);
    $('btnRecordNowHistory').addEventListener('click', recordTodaySnapshot);

    // 적금·예금 폼
    $('btnToggleSavingsForm').addEventListener('click', function () {
      var form = $('savingsForm');
      if (form.classList.contains('hidden')) {
        openSavingsForm(null);
      } else {
        form.classList.add('hidden');
      }
    });

    $('btnCancelSavings').addEventListener('click', function () {
      $('savingsForm').classList.add('hidden');
    });

    $('savType').addEventListener('change', function () {
      syncSavingsFormFields();
      if (!$('savId').value) {
        $('savTaxType').value = $('savType').value === 'military' ? 'taxfree' : 'normal';
        if ($('savType').value === 'military') $('savRate').value = 5.0;
      }
    });

    $('savingsForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var start = $('savStart').value;
      var maturity = $('savMaturity').value;
      if (Calc.toTime(maturity) <= Calc.toTime(start)) {
        showToast('만기일은 가입일보다 이후여야 합니다.');
        return;
      }

      var id = $('savId').value;
      var item = {
        id: id || Storage.generateId('sav'),
        type: $('savType').value,
        name: $('savName').value.trim(),
        bank: $('savBank').value.trim(),
        monthlyDeposit: $('savType').value === 'deposit' ? 0 : (Number($('savMonthly').value) || 0),
        principal: $('savType').value === 'deposit' ? (Number($('savPrincipal').value) || 0) : 0,
        startDate: start,
        maturityDate: maturity,
        annualRate: Number($('savRate').value) || 0,
        taxType: $('savTaxType').value
      };

      if (id) {
        var idx = state.savings.findIndex(function (s) { return s.id === id; });
        if (idx >= 0) state.savings[idx] = item;
      } else {
        state.savings.push(item);
      }

      $('savingsForm').classList.add('hidden');
      saveAndRender(id ? '계좌가 수정되었습니다.' : '새 계좌가 추가되었습니다.');
    });

    // 적금 목록 수정/삭제 (이벤트 위임)
    $('savingsList').addEventListener('click', function (e) {
      var editId = e.target.getAttribute('data-edit-sav');
      var delId = e.target.getAttribute('data-del-sav');
      if (editId) {
        var found = state.savings.find(function (s) { return s.id === editId; });
        if (found) openSavingsForm(found);
      } else if (delId) {
        if (!window.confirm('이 계좌를 삭제할까요?')) return;
        state.savings = state.savings.filter(function (s) { return s.id !== delId; });
        saveAndRender('계좌가 삭제되었습니다.');
      }
    });

    // 투자 폼
    $('btnToggleInvForm').addEventListener('click', function () {
      var form = $('invForm');
      if (form.classList.contains('hidden')) {
        openInvForm(null);
      } else {
        form.classList.add('hidden');
      }
    });

    $('btnCancelInv').addEventListener('click', function () {
      $('invForm').classList.add('hidden');
    });

    $('invMode').addEventListener('change', syncInvFormFields);

    $('invForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var id = $('invId').value;
      var mode = $('invMode').value;
      var qty = Number($('invQty').value) || 0;
      var avgPrice = Number($('invAvgPrice').value) || 0;
      var curPrice = Number($('invCurPrice').value) || 0;

      var item = {
        id: id || Storage.generateId('inv'),
        name: $('invName').value.trim(),
        category: $('invCategory').value,
        mode: mode,
        qty: mode === 'qty' ? qty : 0,
        avgPrice: mode === 'qty' ? avgPrice : 0,
        currentPrice: mode === 'qty' ? curPrice : '',
        invested: mode === 'qty' ? qty * avgPrice : (Number($('invInvested').value) || 0),
        currentValue: mode === 'qty' ? qty * curPrice : (Number($('invCurrentVal').value) || 0)
      };

      if (id) {
        var idx = state.investments.findIndex(function (it) { return it.id === id; });
        if (idx >= 0) state.investments[idx] = item;
      } else {
        state.investments.push(item);
      }

      $('invForm').classList.add('hidden');
      saveAndRender(id ? '종목이 수정되었습니다.' : '새 종목이 추가되었습니다.');
    });

    // 투자 목록 수정/삭제/빠른 평가금 반영
    $('invList').addEventListener('click', function (e) {
      var editId = e.target.getAttribute('data-edit-inv');
      var delId = e.target.getAttribute('data-del-inv');
      var quickId = e.target.getAttribute('data-quick-save');

      if (editId) {
        var found = state.investments.find(function (it) { return it.id === editId; });
        if (found) openInvForm(found);
      } else if (delId) {
        if (!window.confirm('이 종목을 삭제할까요?')) return;
        state.investments = state.investments.filter(function (it) { return it.id !== delId; });
        saveAndRender('종목이 삭제되었습니다.');
      } else if (quickId) {
        var input = $('invList').querySelector('[data-quick-input="' + quickId + '"]');
        var target = state.investments.find(function (it) { return it.id === quickId; });
        if (input && target) {
          var val = Math.max(0, Number(input.value) || 0);
          if (target.mode === 'qty') {
            target.currentPrice = val;
            target.currentValue = target.qty * val;
          } else {
            target.currentValue = val;
          }
          saveAndRender(target.name + ' 평가액이 업데이트되었습니다.');
        }
      }
    });

    // 수동 스냅샷 추가
    $('snapshotForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var date = $('snapDate').value;
      var sav = Math.max(0, Number($('snapSavings').value) || 0);
      var inv = Math.max(0, Number($('snapInvestments').value) || 0);
      var note = $('snapNote').value.trim();

      var existing = state.snapshots.find(function (s) { return s.date === date; });
      if (existing) {
        existing.savings = sav;
        existing.investments = inv;
        existing.total = sav + inv;
        existing.note = note;
      } else {
        state.snapshots.push({
          id: Storage.generateId('snap'),
          date: date,
          savings: sav,
          investments: inv,
          total: sav + inv,
          note: note
        });
      }
      state.snapshots.sort(function (a, b) { return a.date.localeCompare(b.date); });
      $('snapNote').value = '';
      saveAndRender('스냅샷이 저장되었습니다.');
    });

    // 스냅샷 삭제
    $('snapshotTableWrap').addEventListener('click', function (e) {
      var delId = e.target.getAttribute('data-del-snap');
      if (!delId) return;
      state.snapshots = state.snapshots.filter(function (s) { return s.id !== delId; });
      saveAndRender('스냅샷이 삭제되었습니다.');
    });

    // 프로필 저장
    $('profileForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var enlist = $('profEnlist').value;
      var discharge = $('profDischarge').value;
      if (enlist && discharge && Calc.toTime(discharge) <= Calc.toTime(enlist)) {
        showToast('전역일은 입대일보다 이후여야 합니다.');
        return;
      }
      state.profile.enlistDate = enlist;
      state.profile.dischargeDate = discharge;
      state.profile.monthlyPay = $('profMonthlyPay').value === '' ? '' : Math.max(0, Number($('profMonthlyPay').value) || 0);
      saveAndRender('프로필이 저장되었습니다.');
    });

    // JSON 파일 백업 / 복원
    $('btnExportFile').addEventListener('click', function () {
      Storage.downloadBackupFile(state, Calc.todayStr());
      showToast('JSON 백업 파일이 다운로드되었습니다.');
    });

    $('importFileInput').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        var res = Storage.parseBackupJSON(String(reader.result || ''));
        if (!res.ok) {
          showToast(res.error);
        } else {
          state = res.state;
          saveAndRender('파일에서 데이터를 복원했습니다!');
        }
        e.target.value = '';
      };
      reader.readAsText(file, 'utf-8');
    });

    // 텍스트 백업 / 복사 / 복원
    $('btnGenerateText').addEventListener('click', function () {
      $('backupTextarea').value = Storage.exportJSON(state, false);
      showToast('현재 데이터를 백업 텍스트로 만들었습니다.');
    });

    $('btnCopyText').addEventListener('click', function () {
      var ta = $('backupTextarea');
      if (!ta.value.trim()) {
        ta.value = Storage.exportJSON(state, false);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(ta.value).then(
          function () { showToast('백업 텍스트를 클립보드에 복사했습니다.'); },
          function () {
            ta.select();
            document.execCommand('copy');
            showToast('백업 텍스트를 복사했습니다.');
          }
        );
      } else {
        ta.select();
        document.execCommand('copy');
        showToast('백업 텍스트를 복사했습니다.');
      }
    });

    $('btnRestoreText').addEventListener('click', function () {
      var text = $('backupTextarea').value;
      var res = Storage.parseBackupJSON(text);
      if (!res.ok) {
        showToast(res.error);
        return;
      }
      state = res.state;
      saveAndRender('백업 텍스트에서 데이터를 복원했습니다!');
      switchTab('dashboard');
    });

    // 샘플 데이터 불러오기
    function loadSample() {
      if (state.savings.length > 0 || state.investments.length > 0) {
        if (!window.confirm('현재 데이터를 샘플 데이터로 덮어쓸까요?')) return;
      }
      state = Storage.createSampleState(Calc);
      saveAndRender('샘플 데이터를 불러왔습니다!');
      switchTab('dashboard');
    }

    $('btnLoadSample').addEventListener('click', loadSample);
    $('btnLoadSampleBanner').addEventListener('click', loadSample);

    // 전체 초기화
    $('btnResetAll').addEventListener('click', function () {
      if (!window.confirm('정말 모든 데이터를 삭제하고 초기화할까요?')) return;
      state = Storage.createEmptyState();
      $('backupTextarea').value = '';
      saveAndRender('모든 데이터가 초기화되었습니다.');
    });
  }

  // ---------- 초기화 ----------
  renderMilitaryDisclaimer();
  bindEvents();
  renderAll();
})();
