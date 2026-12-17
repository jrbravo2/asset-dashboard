/*
 * storage.js — 데이터 저장, 불러오기, 백업(JSON 파일 / 텍스트) 담당
 * ------------------------------------------------------------------
 * 사지방 PC는 재부팅하면 브라우저 저장소(localStorage)가 초기화됩니다.
 * 그래서 localStorage 자동 저장과 함께:
 *   1) JSON 파일 내보내기 / 가져오기
 *   2) 텍스트 복사 / 붙여넣기 백업 (메모장·이메일·카톡 나에게 보내기용)
 * 두 가지 수동 백업을 함께 제공합니다.
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'soldier_asset_dashboard_v1';
  var SCHEMA_VERSION = 1;

  /** 고유 ID 생성 (계좌/종목/스냅샷 구분용) */
  function generateId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  /** 빈 초기 상태 */
  function createEmptyState() {
    return {
      version: SCHEMA_VERSION,
      updatedAt: new Date().toISOString(),
      profile: {
        enlistDate: '',
        dischargeDate: '',
        monthlyPay: ''
      },
      savings: [],
      investments: [],
      snapshots: [],
      settings: {
        assumedReturn: 0
      }
    };
  }

  /**
   * 처음 열어본 사용자를 위한 현실적인 샘플 데이터 (오늘 날짜 기준 자동 생성)
   * - 육군 18개월 복무 가정 (입대 8개월 경과, 전역 10개월 남음)
   * - 장병내일준비적금 2개 은행 (30만원 + 25만원 = 월 55만원 한도)
   * - 소액 투자 3종목 (ETF, 국내주식, 코인)
   * - 최근 6개월 자산 스냅샷
   */
  function createSampleState(Calc) {
    var today = Calc.todayStr();
    var enlist = Calc.addMonths(today, -8);
    var discharge = Calc.addMonths(today, 10);

    var sample = createEmptyState();
    sample.profile = {
      enlistDate: enlist,
      dischargeDate: discharge,
      monthlyPay: 1000000
    };

    sample.savings = [
      {
        id: generateId('sav'),
        name: '장병내일준비적금 (KB)',
        bank: '국민은행',
        type: 'military',
        monthlyDeposit: 300000,
        principal: 0,
        startDate: enlist,
        maturityDate: discharge,
        annualRate: 5.5,
        taxType: 'taxfree'
      },
      {
        id: generateId('sav'),
        name: '장병내일준비적금 (IBK)',
        bank: '기업은행',
        type: 'military',
        monthlyDeposit: 250000,
        principal: 0,
        startDate: enlist,
        maturityDate: discharge,
        annualRate: 5.3,
        taxType: 'taxfree'
      },
      {
        id: generateId('sav'),
        name: '비상금 정기예금',
        bank: '카카오뱅크',
        type: 'deposit',
        monthlyDeposit: 0,
        principal: 1000000,
        startDate: Calc.addMonths(today, -5),
        maturityDate: Calc.addMonths(today, 7),
        annualRate: 3.3,
        taxType: 'normal'
      }
    ];

    sample.investments = [
      {
        id: generateId('inv'),
        name: 'TIGER 미국S&P500',
        category: 'ETF',
        mode: 'qty',
        qty: 60,
        avgPrice: 18500,
        currentPrice: 20400,
        invested: 1110000,
        currentValue: 1224000
      },
      {
        id: generateId('inv'),
        name: '삼성전자',
        category: '주식',
        mode: 'qty',
        qty: 10,
        avgPrice: 68000,
        currentPrice: 65000,
        invested: 680000,
        currentValue: 650000
      },
      {
        id: generateId('inv'),
        name: '비트코인 소액 적립',
        category: '코인',
        mode: 'amount',
        qty: 0,
        avgPrice: 0,
        currentPrice: '',
        invested: 300000,
        currentValue: 345000
      }
    ];

    // 최근 6개월 스냅샷 생성 (과거 -> 현재)
    var snaps = [];
    for (var i = 5; i >= 0; i--) {
      var d = Calc.addMonths(today, -i);
      var savEst = 0;
      sample.savings.forEach(function (a) {
        savEst += Calc.savingsAt(a, d, root.AppConfig && root.AppConfig.MILITARY_SAVINGS_CONFIG, root.AppConfig && root.AppConfig.TAX_RATES).total;
      });
      // 과거 투자금은 점진적으로 증가한 형태로 예시 구성
      var ratio = (6 - i) / 6;
      var invEst = Math.round(2219000 * (0.45 + 0.55 * ratio));
      snaps.push({
        id: generateId('snap'),
        date: d,
        savings: savEst,
        investments: invEst,
        total: savEst + invEst,
        note: i === 0 ? '샘플 현재 기록' : ''
      });
    }
    sample.snapshots = snaps;
    sample.settings = { assumedReturn: 5 };
    return sample;
  }

  /** 저장된 객체가 올바른 구조인지 정리(정규화) */
  function normalizeState(raw) {
    var base = createEmptyState();
    if (!raw || typeof raw !== 'object') return base;

    if (raw.profile && typeof raw.profile === 'object') {
      base.profile.enlistDate = typeof raw.profile.enlistDate === 'string' ? raw.profile.enlistDate : '';
      base.profile.dischargeDate = typeof raw.profile.dischargeDate === 'string' ? raw.profile.dischargeDate : '';
      base.profile.monthlyPay = raw.profile.monthlyPay === '' || raw.profile.monthlyPay == null
        ? ''
        : Math.max(0, Number(raw.profile.monthlyPay) || 0);
    }

    if (Array.isArray(raw.savings)) {
      base.savings = raw.savings.filter(function (s) { return s && typeof s === 'object'; }).map(function (s) {
        return {
          id: s.id || generateId('sav'),
          name: String(s.name || '이름 없는 계좌'),
          bank: String(s.bank || ''),
          type: (s.type === 'military' || s.type === 'deposit' || s.type === 'installment') ? s.type : 'installment',
          monthlyDeposit: Math.max(0, Number(s.monthlyDeposit) || 0),
          principal: Math.max(0, Number(s.principal) || 0),
          startDate: String(s.startDate || ''),
          maturityDate: String(s.maturityDate || ''),
          annualRate: Math.max(0, Number(s.annualRate) || 0),
          taxType: (s.taxType === 'taxfree' || s.taxType === 'normal' || s.taxType === 'preferential')
            ? s.taxType
            : (s.type === 'military' ? 'taxfree' : 'normal')
        };
      });
    }

    if (Array.isArray(raw.investments)) {
      base.investments = raw.investments.filter(function (inv) { return inv && typeof inv === 'object'; }).map(function (inv) {
        return {
          id: inv.id || generateId('inv'),
          name: String(inv.name || '이름 없는 종목'),
          category: String(inv.category || '기타'),
          mode: inv.mode === 'qty' ? 'qty' : 'amount',
          qty: Math.max(0, Number(inv.qty) || 0),
          avgPrice: Math.max(0, Number(inv.avgPrice) || 0),
          currentPrice: (inv.currentPrice === '' || inv.currentPrice == null) ? '' : Math.max(0, Number(inv.currentPrice) || 0),
          invested: Math.max(0, Number(inv.invested) || 0),
          currentValue: Math.max(0, Number(inv.currentValue) || 0)
        };
      });
    }

    if (Array.isArray(raw.snapshots)) {
      base.snapshots = raw.snapshots.filter(function (sn) { return sn && typeof sn === 'object' && sn.date; }).map(function (sn) {
        var sav = Math.max(0, Number(sn.savings) || 0);
        var inv = Math.max(0, Number(sn.investments) || 0);
        return {
          id: sn.id || generateId('snap'),
          date: String(sn.date),
          savings: sav,
          investments: inv,
          total: sn.total != null ? Number(sn.total) : (sav + inv),
          note: String(sn.note || '')
        };
      });
      base.snapshots.sort(function (a, b) { return a.date.localeCompare(b.date); });
    }

    if (raw.settings && typeof raw.settings === 'object') {
      base.settings.assumedReturn = Number(raw.settings.assumedReturn) || 0;
    }

    base.updatedAt = raw.updatedAt || new Date().toISOString();
    return base;
  }

  /** localStorage에서 불러오기 */
  function loadState() {
    try {
      var text = window.localStorage.getItem(STORAGE_KEY);
      if (!text) return null;
      return normalizeState(JSON.parse(text));
    } catch (e) {
      return null;
    }
  }

  /** localStorage에 저장하기 */
  function saveState(state) {
    try {
      state.updatedAt = new Date().toISOString();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (e) {
      return false;
    }
  }

  /** 백업용 JSON 문자열 생성 */
  function exportJSON(state, pretty) {
    var payload = normalizeState(state);
    return pretty ? JSON.stringify(payload, null, 2) : JSON.stringify(payload);
  }

  /** JSON 문자열 파싱 및 검증 */
  function parseBackupJSON(text) {
    if (!text || !text.trim()) {
      return { ok: false, error: '백업 텍스트가 비어 있습니다.' };
    }
    try {
      var parsed = JSON.parse(text.trim());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { ok: false, error: '올바른 백업 JSON 형식이 아닙니다.' };
      }
      if (!('profile' in parsed) && !('savings' in parsed) && !('investments' in parsed)) {
        return { ok: false, error: '자산 대시보드 백업 데이터가 아닌 것 같습니다.' };
      }
      return { ok: true, state: normalizeState(parsed) };
    } catch (e) {
      return { ok: false, error: 'JSON 형식이 올바르지 않습니다. 빠진 괄호나 따옴표가 없는지 확인해 주세요.' };
    }
  }

  /** JSON 파일 다운로드 */
  function downloadBackupFile(state, dateStr) {
    var json = exportJSON(state, true);
    var blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'asset-dashboard-backup-' + (dateStr || 'data') + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  var AppStorage = {
    STORAGE_KEY: STORAGE_KEY,
    generateId: generateId,
    createEmptyState: createEmptyState,
    createSampleState: createSampleState,
    normalizeState: normalizeState,
    loadState: loadState,
    saveState: saveState,
    exportJSON: exportJSON,
    parseBackupJSON: parseBackupJSON,
    downloadBackupFile: downloadBackupFile
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AppStorage;
  } else {
    root.AppStorage = AppStorage;
  }
})(typeof window !== 'undefined' ? window : this);
