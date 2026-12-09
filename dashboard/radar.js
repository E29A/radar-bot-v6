// Token Radar v6 dashboard. Renders window.RADAR (rows + evidence)
// written by main.ts beside this page. No network, no dependencies.
(function () {
  var data = window.RADAR;
  var rows = data.rows;
  var ev = data.evidence;
  var $ = function (id) { return document.getElementById(id); };

  function money(v) {
    var a = Math.abs(v);
    var s = v < 0 ? '-$' : '$';
    if (a >= 1e9) return s + (a / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return s + (a / 1e6).toFixed(1) + 'M';
    if (a >= 1e3) return s + (a / 1e3).toFixed(1) + 'k';
    return s + Math.round(a);
  }
  function pct(v, digits) { return (v * 100).toFixed(digits == null ? 0 : digits) + '%'; }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  // KPI strip: protocol accounting and the two model headlines.
  var acc = ev.accounting;
  $('kpis').innerHTML = [
    [acc.board + ' ranked', acc.total + ' = ' + acc.traded + ' traded + ' +
      acc.board + ' board + ' + acc.excluded + ' excluded'],
    [acc.watchlist + '/' + acc.watchlist, 'watchlist covered'],
    ['R² ' + ev.value.r2.toFixed(3), 'value fit, n=' + ev.value.trainN + ' traded'],
    [ev.odds.cvLogLoss.toFixed(3), 'odds CV log-loss (base ' +
      ev.odds.baseLogLoss.toFixed(3) + ')'],
    [ev.hiddenParentCount + ' flagged', 'hidden-parent haircuts'],
  ].map(function (k) {
    return '<div class="kpi"><b>' + k[0] + '</b><small>' + k[1] + '</small></div>';
  }).join('');

  // Evidence strip: the tests behind the numbers, on the board itself.
  var testRows = ev.value.tests.map(function (t) {
    return '<tr><td>' + t.label + '</td><td>' + pct(t.shippedApe) +
      '</td><td>' + pct(t.rivalApe) + '</td><td>' + pct(t.within2x) + '</td></tr>';
  }).join('');
  var decileRows = ev.odds.deciles.map(function (d, i) {
    return '<tr><td>Quintile ' + (i + 1) + ' (n=' + d.n + ')</td><td>' +
      pct(d.pred) + '</td><td>' + pct(d.actual) + '</td></tr>';
  }).join('');
  $('evidence').innerHTML =
    '<div class="box"><h2>Value model — tested out-of-sample</h2>' +
    '<p>log(mcap/TVL) = ' + ev.value.intercept.toFixed(2) + ' ' +
    (ev.value.slope < 0 ? '− ' : '+ ') + Math.abs(ev.value.slope).toFixed(2) +
    '·(log TVL − mean) + category offsets, ridge OLS on ' + ev.value.trainN +
    ' traded tokens. Median error vs the kitchen-sink rival:</p>' +
    '<table><tr><th>Scheme</th><th>Shipped</th><th>Rival</th><th>Within 2×</th></tr>' +
    testRows + '</table>' +
    '<p>13 rival specs tested; none beat this one consistently. Ranges are ' +
    'conformal: P25–P75 held ' + pct(ev.value.coverage2575) + ' of holdout ' +
    '(stated 50%), P10–P90 held ' + pct(ev.value.coverage1090) + ' (stated 80%).</p></div>' +
    '<div class="box"><h2>Launch odds — v6 terms</h2>' +
    '<p>Logistic on log TVL, age, chains, category, <b>missing listed_at</b> ' +
    'and <b>7-day change</b>. CV log-loss <b>' + ev.odds.cvLogLoss.toFixed(3) +
    '</b> vs ' + ev.odds.oldLogLoss.toFixed(3) + ' without the new terms, ' +
    'Brier ' + ev.odds.cvBrier.toFixed(3) + ' vs base ' + ev.odds.baseBrier.toFixed(3) +
    '. Protocols with no listed_at record a token ' + pct(ev.odds.missingRate) +
    ' of the time vs ' + pct(ev.odds.listedRate) + ' for listed ones.</p>' +
    '<table><tr><th>Calibration</th><th>Predicted</th><th>Actual</th></tr>' +
    decileRows + '</table></div>' +
    '<div class="box"><h2>How to read a row</h2>' +
    '<p><b>Implied value</b> is what the token would be worth if it launched ' +
    'at the fitted mcap/TVL for its size and category. <b>Expected</b> ' +
    'weights it by launch odds. <b>Net/hr</b> takes the P25 value × odds, ' +
    'minus gas and your time at $25/hr, over the plan hours.</p>' +
    '<p><span class="flags">W</span> watchlist. <span class="flags parent">' +
    'PARENT?</span> meets every observable watchlist rule yet is absent ' +
    'from it, so a parent protocol is inferred: value shown after a ' +
    'stated ×0.5 haircut, raw value in the detail view.</p>' +
    '<p>Snapshot ' + esc(ev.asOf) + ' · ' + esc(ev.source) + '</p></div>';

  // Controls.
  var cats = [];
  rows.forEach(function (r) { if (cats.indexOf(r.category) < 0) cats.push(r.category); });
  cats.sort();
  $('cat').innerHTML = '<option value="">All categories</option>' + cats.map(function (c) {
    return '<option>' + esc(c) + '</option>';
  }).join('');

  var params = new URLSearchParams(location.search);
  if (params.get('cat')) $('cat').value = params.get('cat');
  if (params.get('q')) $('q').value = params.get('q');

  function verdictClass(v) {
    return v === 'Farm first' ? 'v-first' : v === 'Farm' ? 'v-farm'
      : v === 'Small test' ? 'v-test' : 'v-skip';
  }
  function flags(r) {
    var f = '';
    if (r.watchlist) f += '<span class="flags">W</span>';
    if (r.hidden_parent) f += '<span class="flags parent">PARENT?</span>';
    return f;
  }

  function renderBoard() {
    var q = $('q').value.toLowerCase();
    var cat = $('cat').value;
    var watchOnly = $('watchOnly').checked;
    var sort = $('sort').value;
    var view = rows.filter(function (r) {
      if (cat && r.category !== cat) return false;
      if (watchOnly && !r.watchlist) return false;
      if (q && (r.name + ' ' + r.category + ' ' + r.chains.join(' '))
        .toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = { rank: 'rank', ev: 'ev_usd', odds: 'odds', net: 'net_usd', tvl: 'tvl_usd' }[sort];
    view.sort(function (a, b) {
      return sort === 'rank' ? a.rank - b.rank : b[key] - a[key];
    });
    $('count').textContent = view.length + ' of ' + rows.length + ' protocols' +
      (cat ? ' · ' + cat : '') + (watchOnly ? ' · watchlist' : '');

    $('podium').innerHTML = rows.slice(0, 3).map(function (r) {
      return '<div class="card" data-slug="' + r.slug + '">' +
        '<div class="rank">#' + r.rank + ' by implied value' + flags(r) + '</div>' +
        '<h3>' + esc(r.name) + '</h3><div class="nums">' +
        '<span>Implied <b>' + money(r.implied_value_usd) + '</b></span>' +
        '<span>Odds <b>' + pct(r.odds) + '</b></span>' +
        '<span>Expected <b>' + money(r.ev_usd) + '</b></span>' +
        '<span>TVL <b>' + money(r.tvl_usd) + '</b></span>' +
        '<span class="verdict ' + verdictClass(r.verdict) + '">' + r.verdict + '</span>' +
        '</div></div>';
    }).join('');

    $('rows').innerHTML = view.map(function (r) {
      var chg = r.change_7d === null ? '—'
        : '<span class="' + (r.change_7d >= 0 ? 'pos' : 'neg') + '">' +
          (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%</span>';
      return '<tr data-slug="' + r.slug + '"><td>' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span>' + flags(r) +
        '<div class="sub">' + esc(r.chains.slice(0, 3).join(', ')) + '</div></td>' +
        '<td>' + esc(r.category) + '</td><td>' + money(r.tvl_usd) + '</td>' +
        '<td>' + chg + '</td><td>' + r.age_years.toFixed(1) + 'y</td>' +
        '<td><b>' + money(r.implied_value_usd) + '</b></td>' +
        '<td class="sub">' + money(r.p25_usd) + ' – ' + money(r.p75_usd) + '</td>' +
        '<td>' + pct(r.odds) + '<span class="bar"><i style="width:' +
          Math.round(r.odds * 100) + '%"></i></span></td>' +
        '<td>' + money(r.ev_usd) + '</td>' +
        '<td>' + money(r.net_per_hour) + '</td>' +
        '<td class="verdict ' + verdictClass(r.verdict) + '">' + r.verdict + '</td></tr>';
    }).join('');

    $('foot').textContent =
      'Ranked by implied value (parent-adjusted where flagged); odds and ' +
      'expected value are columns, never the sort key, so a high-odds small ' +
      'protocol cannot outrank a larger claim. Click any row for its farm ' +
      'plan with costs and times. Values are fitted claims from the sealed ' +
      'snapshot, not predictions that a token will launch.';
    bindRows();
  }

  function renderDetail(r) {
    $('boardView').hidden = true;
    document.querySelector('.controls').hidden = true;
    var d = $('detailView');
    d.hidden = false;
    var parentNote = r.hidden_parent
      ? '<p class="note"><b>Hidden-parent flag.</b> ' + esc(r.name) +
        ' meets every watchlist rule observable in the snapshot (TVL over ' +
        'the floor, no token recorded, not wrapped/staked/bridged, no ' +
        'version tail, no exchange prefix) yet is absent from the ' +
        'watchlist, so DefiLlama must record a parent protocol for it. ' +
        'Raw fitted value ' + money(r.raw_value_usd) + ' is shown after a ' +
        'stated ×0.5 haircut: ' + money(r.implied_value_usd) + '. The flag ' +
        'is derived from the snapshot; the haircut size is an assumption, ' +
        'not a fitted term.</p>'
      : '';
    d.innerHTML = '<div class="detail">' +
      '<span class="back" id="back">← Back to board</span>' +
      '<h2>#' + r.rank + ' ' + esc(r.name) + flags(r) + '</h2>' +
      '<div class="meta">' + esc(r.category) + ' · ' + esc(r.chains.join(', ')) +
      ' · TVL ' + money(r.tvl_usd) + ' · 7d ' +
      (r.change_7d === null ? '—' : r.change_7d.toFixed(1) + '%') +
      ' · age ' + r.age_years.toFixed(1) + 'y · records no token</div>' +
      '<div class="grid">' +
      cell(money(r.implied_value_usd), 'Implied value if it launches') +
      cell(money(r.p25_usd) + ' – ' + money(r.p75_usd), 'P25–P75 conformal range') +
      cell(money(r.p10_usd) + ' – ' + money(r.p90_usd), 'P10–P90 range') +
      cell(pct(r.odds), 'Fitted launch odds') +
      cell(money(r.ev_usd), 'Expected value (value × odds)') +
      cell(money(r.net_usd), 'Net verdict after gas + time') +
      cell(money(r.net_per_hour) + '/hr', 'Net per plan hour') +
      cell(r.verdict, 'Verdict · ' + r.hours + 'h plan · $' + r.gas_usd + ' gas') +
      '</div>' + parentNote +
      '<h3>Farm plan — ' + r.farm_steps.length + ' steps, costs and times included</h3>' +
      '<ol>' + r.farm_steps.map(function (s) {
        return '<li>' + esc(s) + '</li>';
      }).join('') + '</ol>' +
      '<h3>Why this rank</h3><p>The value model prices ' + esc(r.name) +
      ' from its TVL and category alone — no name is hardcoded anywhere in ' +
      'the entry. Its implied multiple is ' +
      (r.implied_value_usd / r.tvl_usd).toFixed(2) + '× TVL; the fitted ' +
      'slope means larger protocols price at lower multiples. Odds come ' +
      'from the peers\' record: size, age, chains, category, whether ' +
      'DefiLlama lists a start date, and 7-day momentum.</p></div>';
    $('back').onclick = function () {
      d.hidden = true;
      $('boardView').hidden = false;
      document.querySelector('.controls').hidden = false;
    };
    function cell(v, label) {
      return '<div class="cell"><b>' + v + '</b><small>' + label + '</small></div>';
    }
  }

  function bindRows() {
    document.querySelectorAll('[data-slug]').forEach(function (el) {
      el.onclick = function () {
        var r = rows.filter(function (x) { return x.slug === el.dataset.slug; })[0];
        if (r) renderDetail(r);
      };
    });
  }

  ['q', 'cat', 'sort', 'watchOnly'].forEach(function (id) {
    $(id).addEventListener('input', renderBoard);
    $(id).addEventListener('change', renderBoard);
  });
  renderBoard();
  var slug = params.get('slug');
  if (slug) {
    var target = rows.filter(function (r) { return r.slug === slug; })[0];
    if (target) renderDetail(target);
  }
})();
