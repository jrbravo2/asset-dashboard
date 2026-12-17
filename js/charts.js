/*
 * charts.js — 외부 라이브러리(CDN) 없이 순수 SVG로 그리는 차트
 * ------------------------------------------------------------------
 * 사지방 네트워크에서는 외부 CDN이 차단될 수 있어,
 * 외부 의존성 없이 SVG 태그를 직접 만들어 도넛 차트와 라인 차트를 그립니다.
 */
(function (root) {
  'use strict';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * 도넛 차트 렌더링 (예·적금 vs 투자 비중)
   * items = [{ label, value, color }, ...]
   */
  function renderDonutChart(container, items, formatKRW, formatManwon) {
    if (!container) return;
    var valid = (items || []).filter(function (it) { return it.value > 0; });
    var total = valid.reduce(function (acc, it) { return acc + it.value; }, 0);

    if (total <= 0) {
      container.innerHTML =
        '<div class="chart-empty">' +
        '<svg viewBox="0 0 180 180" class="donut-svg" aria-label="자산 비중 차트 (데이터 없음)">' +
        '<circle cx="90" cy="90" r="64" fill="none" stroke="#e2e8f0" stroke-width="22"></circle>' +
        '<text x="90" y="88" text-anchor="middle" class="donut-center-label">총 자산</text>' +
        '<text x="90" y="108" text-anchor="middle" class="donut-center-value">0원</text>' +
        '</svg>' +
        '<p class="muted-text">적금·예금 또는 투자를 추가하면 비중이 표시됩니다.</p>' +
        '</div>';
      return;
    }

    var r = 64;
    var cx = 90, cy = 90;
    var circumference = 2 * Math.PI * r;
    var offset = 0;
    var segments = '';

    valid.forEach(function (it) {
      var ratio = it.value / total;
      var dash = ratio * circumference;
      // 100% 단일 항목일 때 틈이 생기지 않게 처리
      var gap = valid.length > 1 ? Math.min(2, dash * 0.1) : 0;
      var visibleDash = Math.max(0.5, dash - gap);
      segments +=
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" ' +
        'stroke="' + esc(it.color) + '" stroke-width="24" ' +
        'stroke-dasharray="' + visibleDash.toFixed(2) + ' ' + (circumference - visibleDash).toFixed(2) + '" ' +
        'stroke-dashoffset="' + (-offset).toFixed(2) + '" ' +
        'transform="rotate(-90 ' + cx + ' ' + cy + ')">' +
        '<title>' + esc(it.label) + ': ' + esc(formatKRW(it.value)) + ' (' + (ratio * 100).toFixed(1) + '%)</title>' +
        '</circle>';
      offset += dash;
    });

    var legendHtml = valid.map(function (it) {
      var pct = ((it.value / total) * 100).toFixed(1);
      return (
        '<div class="legend-item">' +
        '<span class="legend-dot" style="background:' + esc(it.color) + '"></span>' +
        '<div class="legend-info">' +
        '<span class="legend-label">' + esc(it.label) + '</span>' +
        '<span class="legend-val">' + esc(formatKRW(it.value)) + ' <strong>(' + pct + '%)</strong></span>' +
        '</div>' +
        '</div>'
      );
    }).join('');

    container.innerHTML =
      '<div class="donut-wrap">' +
      '<svg viewBox="0 0 180 180" class="donut-svg" role="img" aria-label="자산 비중 도넛 차트">' +
      '<circle cx="90" cy="90" r="' + r + '" fill="none" stroke="#f1f5f9" stroke-width="24"></circle>' +
      segments +
      '<text x="90" y="84" text-anchor="middle" class="donut-center-label">총 자산</text>' +
      '<text x="90" y="106" text-anchor="middle" class="donut-center-value">' + esc(formatManwon(total)) + '</text>' +
      '</svg>' +
      '<div class="donut-legend">' + legendHtml + '</div>' +
      '</div>';
  }

  /**
   * 라인 차트 렌더링 (월별 자산 스냅샷 추이)
   * snapshots = [{ date: 'YYYY-MM-DD', savings, investments, total }, ...] (날짜 오름차순)
   */
  function renderLineChart(container, snapshots, formatKRW, formatManwon) {
    if (!container) return;
    var list = (snapshots || []).slice().sort(function (a, b) { return a.date.localeCompare(b.date); });

    if (list.length === 0) {
      container.innerHTML =
        '<div class="chart-empty">' +
        '<p class="muted-text">아직 기록된 스냅샷이 없습니다.</p>' +
        '<p class="muted-sub">위의 <strong>"오늘 스냅샷 기록"</strong> 버튼을 눌러 첫 기록을 남겨보세요!</p>' +
        '</div>';
      return;
    }

    var W = 560, H = 240;
    var pad = { top: 20, right: 20, bottom: 34, left: 66 };
    var plotW = W - pad.left - pad.right;
    var plotH = H - pad.top - pad.bottom;

    var maxVal = 0;
    list.forEach(function (s) {
      if (s.total > maxVal) maxVal = s.total;
      if (s.savings > maxVal) maxVal = s.savings;
      if (s.investments > maxVal) maxVal = s.investments;
    });
    if (maxVal <= 0) maxVal = 1000000;
    // 보기 좋은 상단 여유 (15%)
    var yMax = maxVal * 1.15;

    function xPos(idx) {
      if (list.length === 1) return pad.left + plotW / 2;
      return pad.left + (idx / (list.length - 1)) * plotW;
    }

    function yPos(val) {
      return pad.top + plotH - (Math.max(0, val) / yMax) * plotH;
    }

    // Y축 눈금 (4등분)
    var gridHtml = '';
    var ticks = 4;
    for (var t = 0; t <= ticks; t++) {
      var val = (yMax / ticks) * t;
      var y = yPos(val);
      gridHtml +=
        '<line x1="' + pad.left + '" y1="' + y.toFixed(1) + '" x2="' + (W - pad.right) + '" y2="' + y.toFixed(1) + '" stroke="#e2e8f0" stroke-dasharray="3 3"></line>' +
        '<text x="' + (pad.left - 8) + '" y="' + (y + 4).toFixed(1) + '" text-anchor="end" class="chart-axis-text">' + esc(formatManwon(val)) + '</text>';
    }

    // X축 라벨 (최대 6개만 겹치지 않게 표시)
    var xLabelHtml = '';
    var step = Math.max(1, Math.ceil(list.length / 6));
    list.forEach(function (s, idx) {
      if (idx % step === 0 || idx === list.length - 1) {
        var shortDate = s.date.slice(2, 7); // YY-MM
        xLabelHtml +=
          '<text x="' + xPos(idx).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" class="chart-axis-text">' + esc(shortDate) + '</text>';
      }
    });

    function buildPolyline(key) {
      return list.map(function (s, idx) {
        return xPos(idx).toFixed(1) + ',' + yPos(s[key] || 0).toFixed(1);
      }).join(' ');
    }

    var pathsHtml = '';
    if (list.length >= 2) {
      var totalPts = buildPolyline('total');
      var areaPts = totalPts + ' ' + xPos(list.length - 1).toFixed(1) + ',' + (pad.top + plotH) + ' ' + xPos(0).toFixed(1) + ',' + (pad.top + plotH);

      pathsHtml +=
        '<defs>' +
        '<linearGradient id="totalAreaGrad" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0%" stop-color="#2563eb" stop-opacity="0.18"></stop>' +
        '<stop offset="100%" stop-color="#2563eb" stop-opacity="0.01"></stop>' +
        '</linearGradient>' +
        '</defs>' +
        '<polygon points="' + areaPts + '" fill="url(#totalAreaGrad)"></polygon>' +
        '<polyline points="' + buildPolyline('savings') + '" fill="none" stroke="#10b981" stroke-width="2" stroke-dasharray="5 4"></polyline>' +
        '<polyline points="' + buildPolyline('investments') + '" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 4"></polyline>' +
        '<polyline points="' + totalPts + '" fill="none" stroke="#2563eb" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"></polyline>';
    }

    // 데이터 포인트 (마우스 올리면 금액 툴팁 표시)
    var dotsHtml = list.map(function (s, idx) {
      var cx = xPos(idx).toFixed(1);
      var cy = yPos(s.total).toFixed(1);
      var tip = s.date + '\n총 자산: ' + formatKRW(s.total) + '\n예·적금: ' + formatKRW(s.savings) + '\n투자: ' + formatKRW(s.investments);
      return (
        '<circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="#ffffff" stroke="#2563eb" stroke-width="2.5">' +
        '<title>' + esc(tip) + '</title>' +
        '</circle>'
      );
    }).join('');

    var legend =
      '<div class="line-legend">' +
      '<span><i style="background:#2563eb"></i>총 자산</span>' +
      '<span><i style="background:#10b981"></i>예·적금</span>' +
      '<span><i style="background:#f59e0b"></i>투자</span>' +
      '</div>';

    container.innerHTML =
      '<div class="line-chart-wrap">' +
      '<svg viewBox="0 0 ' + W + ' ' + H + '" class="line-svg" role="img" aria-label="월별 자산 추이 차트">' +
      gridHtml +
      pathsHtml +
      dotsHtml +
      xLabelHtml +
      '</svg>' +
      legend +
      '</div>';
  }

  var AppCharts = {
    renderDonutChart: renderDonutChart,
    renderLineChart: renderLineChart
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AppCharts;
  } else {
    root.AppCharts = AppCharts;
  }
})(typeof window !== 'undefined' ? window : this);
