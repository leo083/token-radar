// Token Radar dashboard (model radar-4). Reads window.RADAR from data.js beside
// dashboard/ and renders the ranked board, filters, a per-protocol detail view, the
// live-token tab, the peer-multiples model view and a model sandbox. No network:
// every value shown is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  if (!DATA || !app) return;

  var MODEL = DATA.model;
  var WATCH = {};
  DATA.rows.forEach(function (r) { if (r.watchlist) WATCH[r.slug] = true; });

  var state = {
    q: '', category: 'all', chain: 'all', scope: 'all', tab: 'pre',
    sort: 'implied', dir: -1, selected: null,
    sandbox: { growth: MODEL.growth_weight, maturity: MODEL.maturity_range, breadth: MODEL.breadth_weight, active: false }
  };

  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtMult(n) { return (Math.round(n * 10000) / 10000).toFixed(2) + 'x'; }

  // The model's arithmetic, run in the page so the dashboard and board.json agree:
  // implied = tvl x peerMultiple x growthMult x maturityMult x sizeMult x breadthMult.
  // Growth is dampened, maturity saturates, size discounts thin TVL — same as lib/model.ts.
  function impliedOf(row, m) {
    var raw = row.change_7d === null ? 0 : row.change_7d;
    var growth = raw / (1 + Math.abs(raw) / MODEL.growth_dampen);
    var growthMult = 1 + (growth / 100) * m.growth;
    var age = row.age_days === null ? MODEL.unknown_age_days : row.age_days;
    var maturity = MODEL.maturity_floor + m.maturity * (1 - Math.exp(-Math.max(age, 0) / MODEL.maturity_scale));
    var size = MODEL.size_min + (1 - MODEL.size_min) * Math.min(row.tvl_usd / MODEL.size_floor_tvl, 1);
    var breadth = 1 + m.breadth * Math.max(0, Math.min((row.chains || []).length - 1, MODEL.breadth_max_extra));
    return Math.max(1, Math.round(row.tvl_usd * row.peer_multiple * growthMult * maturity * size * breadth));
  }
  function sandboxValue(row) {
    return state.sandbox.active ? impliedOf(row, state.sandbox) : row.implied_value_usd;
  }

  function h(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined) return;
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), v);
        else node.setAttribute(k, v);
      });
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      if (Array.isArray(c)) c.forEach(function (x) { if (x) node.appendChild(x); });
      else if (typeof c === 'string') node.appendChild(document.createTextNode(c));
      else node.appendChild(c);
    });
    return node;
  }

  // ---- hash routing: #/ board, #/protocol/<slug> detail, #/board?category=... filtered, #/model peer multiples
  function readHash() {
    var raw = window.location.hash.replace(/^#/, '');
    state.selected = null;
    if (raw.indexOf('/protocol/') === 0) {
      state.selected = decodeURIComponent(raw.slice('/protocol/'.length));
      state.tab = 'pre';
      return;
    }
    if (raw.indexOf('/model') === 0) {
      state.tab = 'peers';
      return;
    }
    if (raw.indexOf('/board') === 0) {
      var qi = raw.indexOf('?');
      if (qi >= 0) {
        var params = new URLSearchParams(raw.slice(qi + 1));
        if (params.get('category')) state.category = params.get('category');
        if (params.get('chain')) state.chain = params.get('chain');
        if (params.get('scope')) state.scope = params.get('scope');
        if (params.get('q')) state.q = params.get('q');
      }
    }
  }
  function writeHash() {
    var next;
    if (state.selected) {
      next = '#/protocol/' + encodeURIComponent(state.selected);
    } else if (state.tab === 'peers') {
      next = '#/model';
    } else {
      var params = new URLSearchParams();
      if (state.q) params.set('q', state.q);
      if (state.category !== 'all') params.set('category', state.category);
      if (state.chain !== 'all') params.set('chain', state.chain);
      if (state.scope !== 'all') params.set('scope', state.scope);
      var qs = params.toString();
      next = qs ? '#/board?' + qs : '#/';
    }
    if (window.location.hash !== next) window.history.replaceState(null, '', next);
  }
  function openDetail(slug) { state.selected = slug; state.tab = 'pre'; writeHash(); render(); }
  function closeDetail() { state.selected = null; writeHash(); render(); }

  // ---- filtering and sorting
  function filteredRows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) < 0) return false;
      if (state.scope === 'watchlist' && !WATCH[r.slug]) return false;
      if (state.scope === 'early' && WATCH[r.slug]) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortValue(r, key) {
    if (key === 'name') return r.name.toLowerCase();
    if (key === 'category') return (r.category || 'Other').toLowerCase();
    if (key === 'chains') return (r.chains || []).length;
    if (key === 'tvl') return r.tvl_usd;
    if (key === 'growth') return r.change_7d === null ? -Infinity : r.change_7d;
    if (key === 'age') return r.age_days === null ? Infinity : r.age_days;
    if (key === 'implied') return sandboxValue(r);
    return r.rank;
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av = sortValue(a, key), bv = sortValue(b, key);
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // ---- sections
  function header() {
    return h('header', { class: 'top' }, [
      h('div', { class: 'brand' }, [h('span', { class: 'mark' }), h('span', { text: 'Token Radar' })]),
      h('div', { class: 'top-meta' }, [
        h('span', null, ['Snapshot ', h('b', { text: DATA.as_of })]),
        h('span', null, ['DefiLlama protocol index']),
        h('span', null, ['Model ', h('b', { text: DATA.model_version })])
      ])
    ]);
  }
  function lede() {
    var vals = DATA.rows.map(function (r) { return r.implied_value_usd; }).sort(function (a, b) { return a - b; });
    var total = vals.reduce(function (a, b) { return a + b; }, 0);
    var median = vals.length % 2 === 1 ? vals[vals.length >> 1] : (vals[(vals.length >> 1) - 1] + vals[vals.length >> 1]) / 2;
    return h('section', { class: 'lede' }, [
      h('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
      h('p', { text: 'The watchlist is the floor: every protocol with at least $' + Math.round(DATA.floor_usd / 1e6) + 'M of TVL that records no token. The early radar adds ' + DATA.early_size + ' more pre-token protocols below that floor, ranked by the same model. Implied value is a model estimate, not a price and not a promise of a launch.' }),
      h('div', { class: 'facts' }, [
        h('div', { class: 'fact' }, [h('span', { text: 'Watchlist covered' }), h('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })]),
        h('div', { class: 'fact' }, [h('span', { text: 'Pre-token rows' }), h('b', { text: String(DATA.board_size) })]),
        h('div', { class: 'fact' }, [h('span', { text: 'Total implied value' }), h('b', { text: fmtUsd(total) })]),
        h('div', { class: 'fact' }, [h('span', { text: 'Median implied value' }), h('b', { text: fmtUsd(median) })])
      ])
    ]);
  }
  function topChart() {
    var top = DATA.rows.slice().sort(function (a, b) {
      return sandboxValue(b) - sandboxValue(a) || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
    }).slice(0, 10);
    var max = top.length ? sandboxValue(top[0]) : 1;
    var rows = top.map(function (r) {
      var value = sandboxValue(r);
      return h('div', { class: 'top10-row', tabindex: '0', onclick: function () { openDetail(r.slug); }, onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } } }, [
        h('span', { class: 'top10-rank num', text: String(r.rank) }),
        h('span', { class: 'top10-name', text: r.name }),
        h('span', { class: 'top10-bar', 'aria-hidden': 'true' }, [h('i', { style: 'width:' + Math.max(3, Math.round((value / max) * 100)) + '%' })]),
        h('span', { class: 'top10-value num', text: fmtUsd(value) })
      ]);
    });
    return h('section', { class: 'panel top10', 'aria-label': 'Top 10 by implied value' }, [
      h('h2', { text: 'Top 10 by implied value' }),
      h('p', { class: 'sub', text: 'The strongest launches the model sees. Select a row for its model breakdown and farm plan.' })
    ].concat(rows));
  }
  function downloadCsv() {
    var list = sortedRows(filteredRows());
    var head = ['rank', 'protocol', 'category', 'chains', 'tvl_usd', 'change_7d', 'age_days', 'implied_value_usd', 'peer_multiple', 'watchlist'];
    function cell(v) {
      var s = String(v === null || v === undefined ? '' : v);
      return s.indexOf(',') >= 0 || s.indexOf('"') >= 0 ? '"' + s.replace(/"/g, '""') + '"' : s;
    }
    var lines = [head.join(',')].concat(list.map(function (r) {
      return [r.rank, r.name, r.category || '', (r.chains || []).join(';'), r.tvl_usd, r.change_7d === null ? '' : r.change_7d, r.age_days === null ? '' : r.age_days, sandboxValue(r), r.peer_multiple, WATCH[r.slug] ? 'yes' : 'no'].map(cell).join(',');
    }));
    var blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'token-radar.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function controls() {
    var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = h('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var catSel = h('select', { id: 'category', 'aria-label': 'Filter by category' }, [
      h('option', { value: 'all', text: 'All categories' })
    ].concat(cats.map(function (c) {
      return h('option', { value: c, text: c + ' (' + DATA.rows.filter(function (r) { return (r.category || 'Other') === c; }).length + ')', selected: c === state.category ? 'selected' : null });
    })));
    catSel.addEventListener('change', function () { state.category = catSel.value; writeHash(); render(); });
    var chainSel = h('select', { id: 'chain', 'aria-label': 'Filter by chain' }, [
      h('option', { value: 'all', text: 'All chains' })
    ].concat(chains.map(function (c) {
      return h('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null });
    })));
    chainSel.addEventListener('change', function () { state.chain = chainSel.value; writeHash(); render(); });
    var scopeSel = h('select', { id: 'scope', 'aria-label': 'Watchlist or early' }, [
      h('option', { value: 'all', text: 'Watchlist + early' }),
      h('option', { value: 'watchlist', text: 'Watchlist only (' + DATA.watchlist_size + ')' }),
      h('option', { value: 'early', text: 'Early only (' + DATA.early_size + ')' })
    ]);
    scopeSel.value = state.scope;
    scopeSel.addEventListener('change', function () { state.scope = scopeSel.value; writeHash(); render(); });
    var pre = h('button', { type: 'button', 'aria-pressed': state.tab === 'pre' ? 'true' : 'false', text: 'Pre-token (' + DATA.board_size + ')', onclick: function () { state.tab = 'pre'; writeHash(); render(); } });
    var live = h('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token (' + DATA.live.length + ')', onclick: function () { state.tab = 'live'; writeHash(); render(); } });
    var peers = h('button', { type: 'button', 'aria-pressed': state.tab === 'peers' ? 'true' : 'false', text: 'Peer multiples (' + DATA.peers.length + ')', onclick: function () { state.tab = 'peers'; writeHash(); render(); } });
    return h('div', { class: 'controls' }, [
      h('div', { class: 'field' }, [h('label', { for: 'q', text: 'Search' }), search]),
      h('div', { class: 'field' }, [h('label', { for: 'category', text: 'Category' }), catSel]),
      h('div', { class: 'field' }, [h('label', { for: 'chain', text: 'Chain' }), chainSel]),
      h('div', { class: 'field' }, [h('label', { for: 'scope', text: 'Scope' }), scopeSel]),
      h('div', { class: 'field' }, [h('span', { class: 'lab', text: 'Token status' }), h('div', { class: 'tabs' }, [pre, live, peers])]),
      h('div', { class: 'field' }, [h('span', { class: 'lab', text: 'Export' }), h('button', { class: 'button', type: 'button', text: 'Download CSV', onclick: downloadCsv })]),
      h('span', { class: 'count', text: state.tab === 'pre' ? filteredRows().length + ' of ' + DATA.board_size + ' rows shown' : state.tab === 'live' ? DATA.live.length + ' live-token protocols' : DATA.peers.length + ' categories with live-token peers' })
    ]);
  }
  function sortHeader(key, label) {
    return h('th', { scope: 'col' }, [
      h('button', { type: 'button', onclick: function () {
        if (state.sort === key) state.dir = -state.dir;
        else { state.sort = key; state.dir = (key === 'name' || key === 'category' || key === 'rank') ? 1 : -1; }
        render();
      } }, [label, state.sort === key ? h('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null])
    ]);
  }
  function rowCells(r, maxImplied) {
    var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
    var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
    var value = sandboxValue(r);
    return [
      h('td', { class: 'num', text: String(r.rank) }),
      h('td', null, [h('div', { class: 'name' }, [
        h('b', { text: r.name }),
        h('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + ((r.chains || []).slice(0, 2).join(', ') || 'an unnamed chain') })
      ])]),
      h('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
      h('td', { class: 'num ' + growthClass, text: growth }),
      h('td', { class: 'num', text: fmtAge(r.age_days) }),
      h('td', null, [h('div', { class: 'implied' }, [
        h('div', { class: 'bar', 'aria-hidden': 'true' }, [h('i', { style: 'width:' + Math.max(3, Math.round((value / maxImplied) * 100)) + '%' })]),
        h('span', { class: 'num', text: fmtUsd(value) })
      ])]),
      h('td', null, [h('span', { class: 'status' + (WATCH[r.slug] ? ' watch' : ''), text: WATCH[r.slug] ? 'watchlist · no token' : 'no token' })])
    ];
  }
  function boardTable() {
    var list = sortedRows(filteredRows());
    if (list.length === 0) {
      return h('div', { class: 'panel' }, [h('div', { class: 'empty' }, [
        h('h2', { text: 'No protocol matches that filter' }),
        h('p', { text: 'Clear the search or pick another category, chain or scope to see the board again.' }),
        h('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.scope = 'all'; writeHash(); render(); } })
      ])]);
    }
    var max = Math.max.apply(null, list.map(function (r) { return sandboxValue(r); })) || 1;
    var tbody = h('tbody');
    list.forEach(function (r) {
      var tr = h('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      }, rowCells(r, max));
      tbody.appendChild(tr);
    });
    return h('div', { class: 'panel' }, [h('div', { class: 'table-wrap' }, [
      h('table', null, [
        h('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model breakdown and farm plan.' }),
        h('thead', null, [h('tr', null, [
          sortHeader('rank', 'Rank'),
          sortHeader('name', 'Protocol'),
          sortHeader('tvl', 'TVL'),
          sortHeader('growth', '7d'),
          sortHeader('age', 'Age'),
          sortHeader('implied', 'Implied value'),
          h('th', { scope: 'col', text: 'Token' })
        ])]),
        tbody
      ])
    ])]);
  }
  function liveTable() {
    var tbody = h('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(h('tr', null, [
        h('td', { class: 'num', text: 'live' }),
        h('td', null, [h('div', { class: 'name' }, [
          h('b', { text: r.name }),
          h('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + ((r.chains || []).slice(0, 2).join(', ') || 'an unnamed chain') })
        ])]),
        h('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        h('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        h('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        h('td', null, [h('span', { class: 'status live', text: 'already trades' })])
      ]));
    });
    return h('div', { class: 'panel' }, [h('div', { class: 'table-wrap' }, [
      h('table', null, [
        h('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking, and their ratios are what the peer multiples are built from.' }),
        h('thead', null, [h('tr', null, [
          h('th', { scope: 'col', text: 'Status' }),
          h('th', { scope: 'col', text: 'Protocol' }),
          h('th', { scope: 'col', text: 'TVL' }),
          h('th', { scope: 'col', text: '7d' }),
          h('th', { scope: 'col', text: 'Market cap' }),
          h('th', { scope: 'col', text: 'Token' })
        ])]),
        tbody
      ])
    ])]);
  }
  function peersTable() {
    var tbody = h('tbody');
    DATA.peers.forEach(function (p) {
      var rowsOnBoard = DATA.rows.filter(function (r) { return (r.category || 'Other') === p.category; }).length;
      var capped = p.multiple < p.shrunk_multiple - 1e-12;
      tbody.appendChild(h('tr', null, [
        h('td', null, [h('b', { text: p.category })]),
        h('td', { class: 'num', text: String(p.live_count) }),
        h('td', { class: 'num', text: fmtMult(p.median_ratio) }),
        h('td', { class: 'num', text: fmtMult(p.aggregate_ratio) }),
        h('td', { class: 'num', text: fmtMult(p.shrunk_multiple) }),
        h('td', { class: 'num', text: fmtMult(p.confidence_cap) }),
        h('td', { class: 'num' + (capped ? ' capped' : ''), text: fmtMult(p.multiple) + (capped ? ' *' : '') }),
        h('td', { class: 'num', text: String(rowsOnBoard) })
      ]));
    });
    return h('div', { class: 'panel' }, [h('div', { class: 'table-wrap' }, [
      h('table', null, [
        h('caption', { class: 'sub', text: 'Every category’s peer multiple, built from the live-token protocols that already trade. Ratios are winsorized at ' + fmtMult(DATA.winsor_cap) + ' (the snapshot’s 95th percentile of live ratios) before the median is taken; the blend is half the median ratio and half the aggregate ratio (all live market cap over all live TVL in the category); the shrunk multiple is pulled toward the global median ' + MODEL.global_median + ' with a prior of ' + MODEL.shrink_prior + '; the final multiple is the smaller of the shrunk multiple and the confidence cap 2.5x x n / (n + ' + MODEL.confidence_prior + '). * marks a multiple the confidence cap held down. Categories with no live peers price at the global median.' }),
        h('thead', null, [h('tr', null, [
          h('th', { scope: 'col', text: 'Category' }),
          h('th', { scope: 'col', text: 'Live peers' }),
          h('th', { scope: 'col', text: 'Median mcap/TVL' }),
          h('th', { scope: 'col', text: 'Aggregate mcap/TVL' }),
          h('th', { scope: 'col', text: 'Shrunk multiple' }),
          h('th', { scope: 'col', text: 'Confidence cap' }),
          h('th', { scope: 'col', text: 'Final multiple' }),
          h('th', { scope: 'col', text: 'Rows on board' })
        ])]),
        tbody
      ])
    ])]);
  }
  function detailView() {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === state.selected) row = r; });
    if (!row) return h('div', { class: 'panel' }, [h('div', { class: 'empty' }, [
      h('h2', { text: 'No protocol with that name' }),
      h('p', { text: 'The link names a protocol this board does not rank.' }),
      h('button', { class: 'button primary', type: 'button', text: 'Back to the board', onclick: closeDetail })
    ])]);
    var rawGrowth = row.change_7d === null ? 0 : row.change_7d;
    var growth = rawGrowth / (1 + Math.abs(rawGrowth) / MODEL.growth_dampen);
    var base = Math.round(row.tvl_usd * row.peer_multiple);
    var recomputed = impliedOf(row, { growth: MODEL.growth_weight, maturity: MODEL.maturity_range, breadth: MODEL.breadth_weight });
    var steps = (row.farm_steps || []).map(function (s) {
      var at = s.indexOf(' Cost: ');
      var action = at >= 0 ? s.slice(0, at) : s;
      var tail = at >= 0 ? s.slice(at + 1) : '';
      return h('li', null, [h('b', { text: action }), h('span', { class: 'cost', text: tail })]);
    });
    return h('section', { class: 'panel detail', 'aria-label': 'Protocol detail' }, [
      h('div', { class: 'detail-head' }, [
        h('div', null, [
          h('span', { class: 'kicker', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (WATCH[row.slug] ? ' · watchlist' : ' · early') }),
          h('h2', { id: 'detail-title', text: row.name }),
          h('p', { text: (row.category || 'Other') + ' on ' + ((row.chains || []).join(', ') || 'an unnamed chain') + ' · records no token' })
        ]),
        h('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Back to board', onclick: closeDetail })
      ]),
      h('div', { class: 'detail-sec' }, [
        h('h3', { text: 'Implied value — how the model gets there' }),
        h('div', { class: 'equation' }, [
          h('div', null, [h('span', { text: 'TVL' }), h('b', { text: fmtUsd(row.tvl_usd) })]),
          h('div', null, [h('span', { text: 'Peer multiple (' + (row.category || 'Other') + ', ' + row.peer_live_count + (row.peer_live_count === 1 ? ' live peer)' : ' live peers)') }), h('b', { text: fmtMult(row.peer_multiple) })]),
          h('div', null, [h('span', { text: 'Base value (TVL x peer)' }), h('b', { text: fmtUsd(base) })]),
          h('div', null, [h('span', { text: 'Seven-day growth (dampened)' }), h('b', { text: fmtPct(row.change_7d) + ' → ' + fmtPct(growth) })]),
          h('div', null, [h('span', { text: 'Growth multiplier' }), h('b', { text: fmtMult(row.growth_multiplier) })]),
          h('div', null, [h('span', { text: 'Maturity multiplier' }), h('b', { text: fmtMult(row.maturity_multiplier) })]),
          h('div', null, [h('span', { text: 'Size multiplier (TVL ' + fmtUsd(row.tvl_usd) + ')' }), h('b', { text: fmtMult(row.size_multiplier) })]),
          h('div', null, [h('span', { text: 'Breadth multiplier (' + (row.chains || []).length + ' chains)' }), h('b', { text: fmtMult(row.breadth_multiplier) })]),
          h('div', null, [h('span', { text: 'Age with no token' }), h('b', { text: fmtAge(row.age_days) + (row.listed_at ? ' · since ' + row.listed_at : '') })]),
          h('div', { class: 'total' }, [h('span', { text: 'Implied value' }), h('b', { text: fmtUsd(row.implied_value_usd) })])
        ]),
        h('p', { class: 'sub', text: 'The page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + ' This is an estimate from the snapshot record, not a price.' })
      ]),
      h('div', { class: 'detail-sec' }, [
        h('h3', { text: 'Farm plan — ' + steps.length + ' steps, each with its cost and time' }),
        h('ol', { class: 'steps' }, steps)
      ])
    ]);
  }
  function sandbox() {
    function slider(id, label, min, max, step, value, key) {
      var out = h('output', { for: id, text: String(value) });
      var input = h('input', { type: 'range', id: id, min: String(min), max: String(max), step: String(step), value: String(value), 'aria-label': label });
      input.addEventListener('input', function () {
        state.sandbox[key] = parseFloat(input.value);
        state.sandbox.active = true;
        out.textContent = input.value;
        render();
      });
      return h('div', { class: 'slider' }, [
        h('label', { for: id }, [h('span', { text: label }), out]),
        input
      ]);
    }
    var note = state.sandbox.active
      ? h('p', { class: 'sandbox-note', text: 'Sandbox on: the table above is re-ranked with your weights. The board file still carries the published model. ' })
      : null;
    var reset = state.sandbox.active
      ? h('button', { class: 'button', type: 'button', text: 'Reset to the published model', onclick: function () { state.sandbox.growth = MODEL.growth_weight; state.sandbox.maturity = MODEL.maturity_range; state.sandbox.breadth = MODEL.breadth_weight; state.sandbox.active = false; render(); } })
      : null;
    return h('section', { class: 'panel sandbox' }, [
      h('h2', { text: 'Model sandbox — change the weights, watch the board move' }),
      h('p', { text: 'The peer multiple stays fixed (it comes from the live market); these three weights are yours to test. Growth weight scales the seven-day change, maturity range scales how much age matters, breadth weight scales the bonus for running on more chains.' }),
      h('div', { class: 'sliders' }, [
        slider('sb-growth', 'Growth weight', 0, 1, 0.05, state.sandbox.growth, 'growth'),
        slider('sb-maturity', 'Maturity range', 0, 0.8, 0.05, state.sandbox.maturity, 'maturity'),
        slider('sb-breadth', 'Breadth weight', 0, 0.05, 0.005, state.sandbox.breadth, 'breadth')
      ]),
      note,
      reset
    ]);
  }
  function method() {
    var m = MODEL;
    return h('section', { class: 'panel method' }, [
      h('h2', { text: 'Methodology — the whole model, in one place' }),
      h('div', { class: 'formula', text: 'implied = round( tvl_usd x peerMultiple(category) x (1 + dampen(change_7d) / 100 x ' + m.growth_weight + ') x (' + m.maturity_floor + ' + ' + m.maturity_range + ' x (1 - exp(-age_days / ' + m.maturity_scale + '))) x (' + m.size_min + ' + ' + (1 - m.size_min).toFixed(2) + ' x min(tvl_usd / $500M, 1)) x (1 + ' + m.breadth_weight + ' x min(chains - 1, ' + m.breadth_max_extra + ')) )' }),
      h('div', { class: 'formula', text: 'peerMultiple(category) = min( shrunk blend, ' + m.multiple_cap + 'x x n / (n + ' + m.confidence_prior + '), ' + m.multiple_cap + 'x ), blend = ' + m.peer_blend + ' x median + ' + (1 - m.peer_blend) + ' x aggregate over live ratios winsorized at ' + fmtMult(DATA.winsor_cap) + ', shrunk toward ' + m.global_median + ' with a prior of ' + m.shrink_prior + ' protocols' }),
      h('ul', null, [
        h('li', { text: 'Peer multiple, in three guarded steps. First, every live market-cap/TVL ratio is winsorized at ' + fmtMult(DATA.winsor_cap) + ' — the snapshot’s own 95th percentile of live ratios — so one protocol with $7M of TVL and a $2.6B market cap cannot drag its whole category to the ceiling. Second, the category is priced two ways and blended half and half: the median ratio, and the aggregate ratio of all the category’s live market cap over all its live TVL, both built from winsorized ratios — the median overweights tiny protocols, the aggregate overweights the giants, and the blend prices a typical dollar of TVL. Third, the blend is shrunk toward the global median ' + m.global_median + ' with a prior of ' + m.shrink_prior + ' protocols, and a confidence cap of ' + m.multiple_cap + 'x x n / (n + ' + m.confidence_prior + ') holds down multiples built on few peers: one live peer can never price a category above ' + fmtMult(m.multiple_cap * 1 / (1 + m.confidence_prior)) + '. A category with no live peers uses the global median. The full per-category table is on the Peer multiples tab.' }),
        h('li', { text: 'Seven-day growth is dampened, not clamped: the move that enters the model is g / (1 + |g| / ' + m.growth_dampen + '), so a 44x week fades toward +100% instead of being cut at an arbitrary line, and a down week fades the same way. A week’s move mostly reverts; the model pays for the direction, not the print.' }),
        h('li', { text: 'Age is the time since the protocol was first listed; a protocol with no listing date is scored at ' + m.unknown_age_days + ' days. Time with no token saturates: the first year matters most, then the curve flattens toward ' + (m.maturity_floor + m.maturity_range) + ' — a protocol that has run for years without a token is overdue and proven, a three-month-old record is not.' }),
        h('li', { text: 'Thin TVL carries a small discount: TVL just above the $' + Math.round(DATA.floor_usd / 1e6) + 'M floor is less sticky, so the size multiplier runs from ' + m.size_min + ' at the floor to 1.00 at $500M of TVL.' }),
        h('li', { text: 'The board ranks every rankable pre-token protocol: the ' + DATA.watchlist_size + ' on the watchlist plus ' + DATA.early_size + ' early ones below the floor. ' + DATA.set_aside_size + ' pre-token protocols are set aside as exchanges, versioned pools or wrapped / staked / bridged products, and live-token protocols are shown separately with their market caps.' }),
        h('li', { text: '“Records no token” means the snapshot carries no market cap, CoinGecko id or symbol for the protocol. It is a statement about the record, not a claim that no token exists.' }),
        h('li', { text: 'Farm plans are derived from each protocol’s own record — category, chains, TVL and age — never from a hand-written list of names. Never pay to claim; claim only from the protocol’s own points or rewards page.' })
      ])
    ]);
  }

  function render() {
    app.textContent = '';
    var shell = h('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    if (!state.selected && state.tab === 'pre') shell.appendChild(topChart());
    shell.appendChild(state.selected ? detailView() : state.tab === 'pre' ? boardTable() : state.tab === 'live' ? liveTable() : peersTable());
    if (state.tab === 'pre') shell.appendChild(sandbox());
    shell.appendChild(method());
    shell.appendChild(h('p', { class: 'foot', text: 'Snapshot ' + DATA.as_of + ' · ' + DATA.source + ' · Token Radar, model ' + DATA.model_version + '. Implied values are model estimates, not investment advice.' }));
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
  }

  readHash();
  render();
  window.addEventListener('hashchange', function () { readHash(); render(); });
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.selected) closeDetail();
  });
})();
