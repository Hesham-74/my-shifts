  /* ---------- online: publish schedules to the staff app + automatic backup (same site, /api/) ---------- */
  var API = '/api/';
  var netRun = { timer: null, running: false, again: false, lastSig: '' };
  function netCfg() { return getSettings().net || {}; }
  function netSet(patch) { var f = netCfg(); Object.keys(patch).forEach(function (k) { f[k] = patch[k]; }); setSetting('net', f); return f; }
  function fbOn() { return !!netCfg().token; }
  function phoneKey(p) { var d = String(p == null ? '' : p).replace(/\D/g, ''); return d.length >= 9 ? d.slice(-9) : d; }
  function sha256hex(str) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(str)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    });
  }
  function netApi(method, path, body, token) {
    var opts = { method: method, headers: token === 'x' ? {} : { 'Authorization': 'Bearer ' + (token || netCfg().token || '') }, cache: 'no-store' };
    if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(API + path, opts).then(function (r) {
      return r.text().then(function (t) {
        var j = {}; try { j = t ? JSON.parse(t) : {}; } catch (e) { j = {}; }
        if (r.ok) return j;
        var e2 = new Error(j.error || ('http ' + r.status)); e2.status = r.status; e2.data = j; throw e2;
      });
    }, function () { var e = new Error('net'); e.status = 0; throw e; });
  }
  function netWhy(e) {
    if (e.status === 0) return 'No internet connection. It will retry next time you open the app.';
    if (e.status === 401) return 'The password is no longer accepted. Turn it on again with your password.';
    if (e.status === 404) return 'The online service was not found. Open this app from its website link.';
    return 'Could not reach the online service (' + (e.message || 'error') + ').';
  }
  function netStatusLine() {
    var f = netCfg();
    if (f.err) return f.err;
    if (!fbOn()) return '';
    return f.last ? 'Published and backed up ' + new Date(f.last).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + '.' : 'On. Nothing sent yet.';
  }
  function fbShowStatus() {
    var el = document.getElementById('fb-status');
    if (el) { el.textContent = netStatusLine(); el.className = 'msg' + (netCfg().err ? ' err' : ''); }
  }
  /* Each shift carries the names of the others working at the same time in the same branch (no times). */
  function addMates(sc, sid) {
    var me = state.staff[sid], br = me ? branchOfStaff(me) : '', byDay = {};
    var span = function (x) { var a = toMin(x.in), b = toMin(x.out); if (isNaN(a)) return null; if (isNaN(b)) b = a + 360; if (b <= a) b += 1440; return [a, b]; };
    var MINTOG = 30;   /* only people who are in together for at least half an hour */
    Object.keys(state.weeks).forEach(function (wid) { (state.weeks[wid].shifts || []).forEach(function (x) { if (x.sid !== sid && x.in) (byDay[x.date] = byDay[x.date] || []).push([wid, x]); }); });
    sc.shifts.forEach(function (x) {
      var mine = span({ in: x.i, out: x.o }), names = [];
      if (!mine) return;
      (byDay[x.d] || []).forEach(function (p) {
        var o = p[1], live = state.staff[o.sid], sn = (state.weeks[p[0]].snap || {})[o.sid];
        if (live ? branchOfStaff(live) !== br : !inBranchSid(o.sid, sn)) return;
        var t = span(o); if (!t || Math.min(t[1], mine[1]) - Math.max(t[0], mine[0]) < MINTOG) return;
        var n = String(live ? live.name : (sn && sn.name) || '').trim(); if (n && names.indexOf(n) < 0) names.push(n);
      });
      if (names.length) x.w = names.sort();
    });
    return sc;
  }
  function netPayload() {
    var schedules = {};
    Object.keys(state.staff).forEach(function (sid) { var k = phoneKey(state.staff[sid].phone); if (k.length >= 7 && !schedules[k]) schedules[k] = addMates(buildSchedule(sid), sid); });
    return { schedules: schedules, today: todayISO(), baseRev: netCfg().rev || 0, backup: hasData() ? { staff: state.staff, weeks: state.weeks, branches: state.branches || {}, settings: state.settings || {} } : null };
  }
  function scheduleSync() {
    ensureCodesLocal();
    if (!fbOn()) return;
    clearTimeout(netRun.timer); netRun.timer = setTimeout(function () { runSync(false); }, 2500);
  }
  /* ---------- shared records: several phones (manager, supervisor) work on the same data ---------- */
  var dirtySeq = 0;
  function markDirty(kind, id) { var d = netCfg().dirty || {}; d[kind + '/' + id] = ++dirtySeq + ':' + Date.now(); netSet({ dirty: d }); }
  function isSup() { return fbOn() && netCfg().role === 'supervisor'; }
  /* Take the server's records, then put this phone's unsent changes back on top. */
  function adopt(server) {
    var next = { staff: server.staff || {}, weeks: server.weeks || {}, branches: server.branches || {}, settings: server.settings || {} }, d = netCfg().dirty || {};
    if (!state.branches) state.branches = {};
    if (!state.settings) state.settings = {};
    Object.keys(d).forEach(function (k) {
      var i = k.indexOf('/'), kind = k.slice(0, i), id = k.slice(i + 1);
      if (kind !== 'staff' && kind !== 'weeks' && kind !== 'branches' && kind !== 'settings') return;
      if (isSup() && kind !== 'weeks') return;
      if (state[kind][id] !== undefined) next[kind][id] = state[kind][id]; else delete next[kind][id];
    });
    Object.keys(pending).forEach(function (k) { clearTimeout(pending[k].timer); delete pending[k]; });
    state.staff = next.staff; state.weeks = next.weeks; state.branches = next.branches; state.settings = next.settings; ensureBranches(); ensureCodesLocal(); localSave();
    netSet({ rev: server.rev || 0 });
    /* Nothing unsent here: what this phone holds is what the server holds, so there is nothing to send back. */
    if (Object.keys(d).length) netRun.lastSig = ''; else { var pl = netPayload(); netRun.lastSig = canon({ s: pl.schedules, b: pl.backup }); }
    safeRender();
  }
  function safeRender() {
    var a = document.activeElement;
    if (a && app.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)) { netRun.renderLater = true; return; }
    netRun.renderLater = false; render();
  }
  document.addEventListener('focusout', function () { setTimeout(function () { if (netRun.renderLater) safeRender(); }, 50); });
  function netPoll() {
    if (!fbOn() || netRun.running) return Promise.resolve();
    /* A supervisor's phone must not keep pay rates it was given before this rule existed: fetch a clean copy. */
    var stale = isSup() && Object.keys(state.staff).some(function (k) { return state.staff[k].rate !== undefined || state.staff[k].bank !== undefined; });
    return netApi('GET', 'data?rev=' + (stale ? -1 : (netCfg().rev || 0))).then(function (res) {
      if (res.role && res.role !== netCfg().role) {
        /* Promoted or demoted: fetch the records again, with or without pay, to match the new role. */
        var wasSup = netCfg().role === 'supervisor';
        netSet({ role: res.role, rev: -1 }); ui.team = null;
        if (wasSup || res.role === 'supervisor') { netRun.running = false; return netPoll().then(function () { safeRender(); toast('Your role is now ' + ROLE_LABEL[res.role] + '.'); }); }
        safeRender(); toast('Your role is now ' + ROLE_LABEL[res.role] + '.');
      }
      if (res.fixes) fixesSet(res.fixes);
      if (!res.same && res.has) { adopt(res); if (Object.keys(netCfg().dirty || {}).length) scheduleSync(); }
    }, function (e) { if (e.status === 401) { wipeLocal(); setSetting('net', {}); ui.authMsg = 'You were signed out. Sign in again.'; ui.authErr = true; safeRender(); } });
  }
  function runSync(force, retried) {
    if (!fbOn()) return Promise.resolve();
    if (netRun.running) { netRun.again = true; return Promise.resolve(); }
    var payload = netPayload(), sig = canon({ s: payload.schedules, b: payload.backup });
    if (!force && sig === netRun.lastSig) return Promise.resolve();
    netRun.running = true;
    var sent = JSON.parse(JSON.stringify(netCfg().dirty || {})), stale = null;
    return netApi('PUT', 'sync', payload).then(function (res) {
      var d = netCfg().dirty || {}; Object.keys(sent).forEach(function (k) { if (d[k] === sent[k]) delete d[k]; });
      netRun.lastSig = sig; netSet({ last: Date.now(), err: '', rev: res.rev || 0, dirty: d }); if (res && res.status) { netRun.status = res.status; seenShow(); } if (res && res.fixes) fixesSet(res.fixes); if (res && typeof res.pending === 'number') { netRun.pending = res.pending; netRun.pendingSince = res.pendingSince; pendingShow(); }
    }, function (e) {
      if (e.status === 409 && e.data && e.data.error === 'stale') { stale = e.data; return; }
      if (e.status === 409 && e.data && e.data.error === 'nodata') { netSet({ err: 'The manager has not saved any records yet.' }); return; }
      if (e.status === 401) netSet({ token: '', err: netWhy(e) }); else netSet({ err: netWhy(e) });
    }).then(function () {
      netRun.running = false; fbShowStatus();
      if (stale) { adopt(stale); if (!retried) return runSync(true, true); return; }
      if (netRun.again) { netRun.again = false; return runSync(false); }
    });
  }
  /* Who has seen their latest change, and who has notifications on. */
  var fWhenS = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  function seenLine(s) {
    var k = phoneKey(s.phone), st = netRun.status && netRun.status[k];
    if (!fbOn() || k.length < 7 || !st) return '';
    var a = !st.chg ? (st.lastSeen ? 'Last opened ' + fWhenS.format(new Date(st.lastSeen)) : 'Has not opened the app yet')
      : st.seen ? 'Seen ' + fWhenS.format(new Date(st.seen))
      : 'Changed ' + fWhenS.format(new Date(st.chg)) + ', not seen yet';
    return (st.ask ? 'Says hours are missing (' + fWhenS.format(new Date(st.ask)) + '), not seen yet by you · ' : '') + a + (st.push ? ' · notifications on' : ' · notifications off') + (st.pin ? ' · code set' : ' · no code yet');
  }
  function seenShow() {
    Object.keys(state.staff).forEach(function (sid) {
      var el = document.querySelector('.staffrow[data-sid="' + sid + '"] [data-seen]');
      if (el) { var t = seenLine(state.staff[sid]); el.textContent = t; el.className = 'hint seen' + (/not seen yet/.test(t) ? ' wait' : /^Seen/.test(t) ? ' ok' : ''); }
    });
  }
  /* Shift changes wait here until the manager sends them, or until 30 minutes after the last change. */
  function pendingHTML() {
    var n = netRun.pending || 0; if (!fbOn() || !n) return '';
    var left = netRun.pendingSince ? Math.max(1, Math.ceil((netRun.pendingSince + 30 * 60000 - Date.now()) / 60000)) : 30;
    return '<section class="card nudge" id="pendbar"><div><strong>' + n + (n === 1 ? ' person has' : ' people have') + ' new times not sent yet</strong>' +
      '<p class="hint">They get one notification when you tap Send, or automatically about ' + left + ' min after your last change.</p></div>' +
      '<button class="btn primary" data-act="fb-notify-now">' + (ui.notifyBusy ? 'Sending…' : 'Send') + '</button></section>';
  }
  function pendingShow() {
    var el = document.getElementById('pendbar'), html = (ui.tab === 'today' || ui.tab === 'week') && !needAuth() ? pendingHTML() : '';
    if (el && !html) { el.remove(); return; }
    if (!html) return;
    if (el) el.outerHTML = html; else app.insertAdjacentHTML('afterbegin', html);
  }
  setInterval(function () { if (netRun.pending && document.visibilityState === 'visible') pendingShow(); }, 60000);
  function netStatus() {
    if (!fbOn()) return;
    netApi('GET', 'status').then(function (res) { netRun.status = res.status || {}; seenShow(); if (typeof res.pending === 'number') { netRun.pending = res.pending; netRun.pendingSince = res.pendingSince; pendingShow(); } }, function () {});
  }
  function netRestore() {
    return netApi('GET', 'backup').then(function (o) {
      if (!o || o.app !== 'weekly-staff-pay' || typeof o.staff !== 'object' || typeof o.weeks !== 'object') throw new Error('bad backup');
      Object.keys(pending).forEach(function (k) { clearTimeout(pending[k].timer); delete pending[k]; });
      state.staff = o.staff || {}; state.weeks = o.weeks || {}; state.branches = o.branches || {}; state.settings = o.settings || {}; ensureBranches(); ensureCodesLocal(); localSave();
      return o;
    });
  }

  /* A payslip laid out for reading. The figures are exactly what the employer entered from their payroll. */
  function slipView(sl) {
    var m = function (x) { return x === undefined || x === null || x === '' ? '' : String(x); };
    var kv = function (rows) { return '<table class="slk">' + rows.map(function (r) { return '<tr><th scope="row">' + esc(r[0]) + '</th><td>' + esc(m(r[1])) + '</td></tr>'; }).join('') + '</table>'; };
    var el = (sl.el || []).filter(function (r) { return r && (r.d || r.v || r.h); }), de = (sl.de || []).filter(function (r) { return r && (r.d || r.v || r.tot); });
    return '<div class="slip">' +
      '<h3>' + esc(m(sl.company) || 'Payslip') + '</h3>' +
      kv([['Name', sl.fullName], ['PPS No.', sl.pps], ['Number', sl.number], ['Dept', sl.dept], ['Cost', sl.cost], ['Freq.', sl.freq], ['Period', sl.period], ['Pay Date', sl.payDate]].filter(function (r) { return m(r[1]); })) +
      '<h4>Pay Elements</h4><div class="slscroll"><table class="slt"><thead><tr><th>Description</th><th>Tax</th><th>Hours</th><th>Value</th></tr></thead><tbody>' +
      (el.length ? el.map(function (r) { return '<tr><td>' + esc(m(r.d)) + '</td><td>' + esc(m(r.t)) + '</td><td class="n">' + esc(m(r.h)) + '</td><td class="n">' + esc(m(r.v)) + '</td></tr>'; }).join('') : '<tr><td colspan="4">None</td></tr>') + '</tbody></table></div>' +
      '<h4>Deductions</h4><div class="slscroll"><table class="slt"><thead><tr><th>Description</th><th>Tax</th><th>Value</th><th>Total</th></tr></thead><tbody>' +
      (de.length ? de.map(function (r) { return '<tr><td>' + esc(m(r.d)) + '</td><td>' + esc(m(r.t)) + '</td><td class="n">' + esc(m(r.v)) + '</td><td class="n">' + esc(m(r.tot)) + '</td></tr>'; }).join('') : '<tr><td colspan="4">None</td></tr>') + '</tbody></table></div>' +
      '<h4>Summary</h4>' + kv([['Gross Pay', sl.gross], ['Total Deds', sl.totalDeds], ['Non-Tax Adjs', sl.nonTaxAdjs], ['Rounding', sl.rounding], ['Nett Pay', sl.nett], ['Pay Method', sl.method]]) +
      '<h4>Cumulative Details</h4>' + kv([['Gross Pay', sl.cGross], ['Non-Tax Deds', sl.cNonTaxDeds], ['Taxable Pay', sl.cTaxable], ['Tax Credit T.D', sl.cTaxCredit], ['Cut-Off T.D', sl.cCutOff], ['Total Tax', sl.cTotalTax]]) +
      '<h4>Tax/PRSI</h4>' + kv([['Tax Code', sl.taxCode], ['Emer. Start Per.', sl.emerStart], ['Tax Credit T.P', sl.taxCreditTP], ['Pay Rel. Code', sl.payRel], ['Total Insur. Wk.', sl.insurWk], ['Emp’er PRSI Per.', sl.erPrsiPer], ['Emp’er PRSI TD.', sl.erPrsiTD]]) +
      (m(sl.comments) ? '<h4>Comments</h4><p>' + esc(sl.comments) + '</p>' : '') + (m(sl.notes) ? '<h4>Notes</h4><p>' + esc(sl.notes) + '</p>' : '') + '</div>';
  }

  /* ---------- payslips: the owner copies in the figures from their payroll; the app releases them weekly ---------- */
  var SL_HEAD = [['payDate', 'Pay date', 'date'], ['period', 'Period'], ['freq', 'Freq.'], ['number', 'Number'], ['dept', 'Dept'], ['cost', 'Cost']];
  var SL_SUM = [['gross', 'Gross Pay'], ['totalDeds', 'Total Deds'], ['nonTaxAdjs', 'Non-Tax Adjs'], ['rounding', 'Rounding'], ['nett', 'Nett Pay'], ['method', 'Pay Method', 'text']];
  var SL_CUM = [['cGross', 'Gross Pay'], ['cNonTaxDeds', 'Non-Tax Deds'], ['cTaxable', 'Taxable Pay'], ['cTaxCredit', 'Tax Credit T.D'], ['cCutOff', 'Cut-Off T.D'], ['cTotalTax', 'Total Tax']];
  var SL_TAX = [['taxCode', 'Tax Code', 'text'], ['emerStart', 'Emer. Start Per.'], ['taxCreditTP', 'Tax Credit T.P'], ['payRel', 'Pay Rel. Code', 'text'], ['insurWk', 'Total Insur. Wk.'], ['erPrsiPer', 'Emp’er PRSI Per.'], ['erPrsiTD', 'Emp’er PRSI TD.']];
  function mainSet() { if (!state.settings) state.settings = {}; if (!state.settings.main) state.settings.main = {}; return state.settings.main; }
  function slipOf(wid, sid, make) {
    var w = make ? ensureWeek(wid) : state.weeks[wid]; if (!w) return null;
    if (!w.slips) { if (!make) return null; w.slips = {}; }
    if (!w.slips[sid] && make) w.slips[sid] = { freq: 'W', payDate: addDays(wid, 6), method: 'Credit Transfer', el: [{ d: 'Basic', t: 'Y', h: '', v: '' }], de: [{ d: 'Tax', t: '', v: '', tot: '' }, { d: 'PRSI EE', t: '', v: '', tot: '' }, { d: 'USC', t: '', v: '', tot: '' }] };
    return w.slips[sid] || null;
  }
  function slipPrev(wid, sid) {
    var best = null; Object.keys(state.weeks).sort().forEach(function (k) { if (k < wid && state.weeks[k].slips && state.weeks[k].slips[sid]) best = state.weeks[k].slips[sid]; });
    return best;
  }
  function slipButtons() { }
  function slIn(k, label, val, type) {
    return '<label class="field"><span>' + esc(label) + '</span><input type="' + (type === 'date' ? 'date' : 'text') + '"' + (type || type === 'text' ? '' : ' inputmode="decimal" class="num"') + ' data-f="sl-f" data-k="' + esc(k) + '" value="' + esc(val === undefined || val === null ? '' : val) + '" autocomplete="off"></label>';
  }
  function deIdx(sl, re) { var at = -1; (sl.de || []).forEach(function (r, i) { if (at < 0 && re.test(String(r.d || ''))) at = i; }); return at; }
  function deIn(sl, re, label, hint) {
    var i = deIdx(sl, re); if (i < 0) return '';
    return '<label class="field"><span>' + esc(label) + '</span><input type="text" inputmode="decimal" class="num" data-f="sl-f" data-k="de.' + i + '.v" value="' + esc(sl.de[i].v || '') + '" autocomplete="off"><small class="hint">' + esc(hint) + '</small></label>';
  }
  function big(k, label, val, hint, type) {
    return '<label class="field"><span>' + esc(label) + '</span><input type="' + (type === 'date' ? 'date' : 'text') + '"' + (type ? '' : ' inputmode="decimal" class="num"') + ' data-f="sl-f" data-k="' + esc(k) + '" value="' + esc(val === undefined || val === null ? '' : val) + '" autocomplete="off">' + (hint ? '<small class="hint">' + esc(hint) + '</small>' : '') + '</label>';
  }
  /* The Payslips tab: pick the week, see everyone, open one. */
  function slipsTabHTML() {
    var wid = ui.wid, end = addDays(wid, 6), staff = sortedStaff().filter(function (e) { return !leaveAllWeek(e[1], wid); });
    var h = '<section class="card"><div class="weeknav"><button class="icon" data-act="prev" aria-label="Previous week">' + ICON.left + '</button>' +
      '<div class="weeklabel"><strong>' + esc(fShort.format(parse(wid)) + ' – ' + fShort.format(parse(end))) + '</strong><span>Payslips for this week</span></div>' +
      '<button class="icon" data-act="next" aria-label="Next week">' + ICON.right + '</button></div></section>';
    if (!staff.length) return h + '<div class="card empty"><strong>No staff here</strong><p>Add your employees in the Staff tab first.</p></div>';
    var n = { ready: 0, started: 0 }, canCopy = 0;
    var rows = staff.map(function (e) {
      var sl = slipOf(wid, e[0], false), stt = sl ? (sl.ready ? 'ready' : 'started') : 'none';
      if (sl) n[stt]++; else if (slipPrev(wid, e[0])) canCopy++;
      return '<div class="slitem" data-sid="' + esc(e[0]) + '"><div><strong>' + esc(e[1].name) + '</strong><span class="hint seen' + (stt === 'ready' ? ' ok' : stt === 'started' ? ' wait' : '') + '">' +
        (stt === 'ready' ? (sl.auto ? 'Repeated from last week' : 'Ready to send') + (sl.nett ? ' · take-home ' + esc(sl.nett) : '') : stt === 'started' ? 'Started, not ready yet' : 'No payslip yet') + '</span></div>' +
        '<button class="btn' + (stt === 'none' ? ' primary' : '') + '" data-act="slip-open">' + (stt === 'none' ? 'Add' : 'Open') + '</button></div>';
    }).join('');
    h += '<section class="card"><h2 class="sec-title">Employees</h2><div class="sllist">' + rows + '</div>' +
      (canCopy ? '<button class="btn" style="margin-top:12px;width:100%" data-act="slip-copyall">Start ' + canCopy + (canCopy === 1 ? ' payslip' : ' payslips') + ' from last time’s figures</button>' : '') + '</section>';
    h += '<p class="hint">' + n.ready + ' ready, ' + n.started + ' started. Only ready payslips are sent. ' + esc(slipWhen()) + '</p>' + slipSetHTML();
    return h;
  }
  /* One payslip, the short way: the few boxes that change every week, then everything else behind one button. */
  function slipHTML() {
    var wid = ui.slip.wid, sid = ui.slip.sid, st = state.staff[sid], sl = slipOf(wid, sid, true), pay = st.pay || {};
    if (ui.slip.preview) {
      var full = JSON.parse(JSON.stringify(sl)); full.fullName = pay.fullName || st.name; full.pps = pay.pps || ''; full.company = mainSet().company || '';
      return '<section class="card">' + slipView(full) + '</section>' + (fbOn() ? '<button class="btn" data-act="slip-pdf">' + (ui.slipPdfBusy ? 'Making the PDF…' : 'Download as PDF') + '</button>' : '') + '<button class="btn primary" data-act="slip-edit">Back to editing</button>';
    }
    var grid = function (list) { return '<div class="fields2">' + list.map(function (f) { return slIn(f[0], f[1], sl[f[0]], f[2]); }).join('') + '</div>'; };
    var h = '<section class="card nudge"><div><strong>' + esc(st.name) + '</strong><p class="hint">Week ' + esc(fShort.format(parse(wid)) + ' – ' + fShort.format(parse(addDays(wid, 6)))) + '. Look at the payslip from your payroll and copy the numbers into the same boxes here.</p></div><button class="btn" data-act="slip-close">Back</button></section>';
    if (slipPrev(wid, sid)) h += '<button class="btn" data-act="slip-copy">' + (ui.slip.copyAsk ? 'Tap again: replaces what is typed here' : 'Use last time’s figures as a start') + '</button>';
    h += '<section class="card"><h2 class="sec-title">1. Pay</h2><div class="addform">' +
      big('el.0.h', 'Hours', (sl.el && sl.el[0] || {}).h, 'The Hours box under Pay Elements.') +
      big('gross', 'Gross Pay (€)', sl.gross, 'Pay before anything is taken off.') + '</div></section>';
    h += '<section class="card"><h2 class="sec-title">2. Taken off</h2><div class="addform">' +
      deIn(sl, /^tax$/i, 'Tax (€)', 'The Value next to Tax under Deductions.') +
      deIn(sl, /prsi/i, 'PRSI (€)', 'The Value next to PRSI EE.') +
      deIn(sl, /usc/i, 'USC (€)', 'The Value next to USC.') +
      (sl.de || []).map(function (r, i) {
        if (/^tax$/i.test(r.d || '') || /prsi|usc/i.test(r.d || '')) return '';
        return '<div class="slrow">' + slIn('de.' + i + '.d', 'What it is', r.d, 'text') + slIn('de.' + i + '.v', 'Amount (€)', r.v) + '<button class="btn danger" data-act="slip-rm" data-k="de.' + i + '">Remove</button></div>';
      }).join('') +
      '<button class="btn" data-act="slip-add" data-k="de">Add another line (pension, employer part…)</button></div></section>';
    h += '<section class="card"><h2 class="sec-title">3. Take-home</h2><div class="addform">' +
      big('nett', 'Nett Pay (€)', sl.nett, 'What the employee actually gets.') +
      '<button class="btn" data-act="slip-calc">Work it out: Gross minus what is taken off</button>' +
      big('payDate', 'Pay date', sl.payDate, '', 'date') + '</div></section>';
    h += '<section class="card"><h2 class="sec-title">4. Send to</h2><div class="addform">' +
      '<label class="field"><span>Employee’s email</span><input type="text" inputmode="email" data-f="sl-f" data-k="@email" value="' + esc(pay.email || '') + '" autocomplete="off"><small class="hint">Leave empty to show the payslip in their app only.</small></label></div></section>';
    h += '<button class="btn" data-act="slip-more">' + (ui.slip.more ? 'Hide the extra boxes' : 'Show every box on the payslip (optional)') + '</button>';
    if (ui.slip.more) {
      h += '<section class="card"><h2 class="sec-title">Employee</h2><div class="fields2">' + slIn('@fullName', 'Full name on payslip', pay.fullName || st.name, 'text') + slIn('@pps', 'PPS No.', pay.pps, 'text') + '</div></section>';
      h += '<section class="card"><h2 class="sec-title">Period</h2>' + grid(SL_HEAD.slice(1)) + '</section>';
      h += '<section class="card"><h2 class="sec-title">Pay elements</h2>' + (sl.el || []).map(function (r, i) {
        return '<div class="slrow">' + slIn('el.' + i + '.d', 'Description', r.d, 'text') + slIn('el.' + i + '.t', 'Tax (Y/N)', r.t, 'text') + slIn('el.' + i + '.h', 'Hours', r.h) + slIn('el.' + i + '.v', 'Value', r.v) + '<button class="btn danger" data-act="slip-rm" data-k="el.' + i + '">Remove row</button></div>';
      }).join('') + '<button class="btn" data-act="slip-add" data-k="el">Add pay row</button></section>';
      h += '<section class="card"><h2 class="sec-title">Deductions: totals to date</h2><div class="fields2">' + (sl.de || []).map(function (r, i) { return slIn('de.' + i + '.tot', (r.d || 'Line ' + (i + 1)) + ' total', r.tot) + slIn('de.' + i + '.t', (r.d || 'Line ' + (i + 1)) + ' tax (Y/N)', r.t, 'text'); }).join('') + '</div></section>';
      h += '<section class="card"><h2 class="sec-title">Summary</h2>' + grid(SL_SUM.filter(function (f) { return f[0] !== 'gross' && f[0] !== 'nett'; })) + '</section>';
      h += '<section class="card"><h2 class="sec-title">Cumulative details</h2>' + grid(SL_CUM) + '</section>';
      h += '<section class="card"><h2 class="sec-title">Tax / PRSI</h2>' + grid(SL_TAX) + '</section>';
      h += '<section class="card"><h2 class="sec-title">Comments and notes</h2><div class="addform">' + slIn('comments', 'Comments', sl.comments, 'text') + slIn('notes', 'Notes', sl.notes, 'text') + '</div></section>';
    }
    h += '<section class="card"><div class="addform"><button class="btn" data-act="slip-preview">See it as the employee will</button>' +
      (fbOn() ? '<button class="btn" data-act="slip-pdf">' + (ui.slipPdfBusy ? 'Making the PDF…' : 'Download as PDF') + '</button>' : '') +
      '<button class="btn' + (sl.ready ? '' : ' primary') + '" data-act="slip-ready">' + (sl.ready ? 'Ready to send ✓ (tap to hold it back)' : 'Finished: mark ready to send') + '</button>' +
      '<p class="hint">' + esc(slipWhen()) + '</p>' +
      '<button class="btn danger" data-act="slip-del">' + (ui.slip.delAsk ? 'Tap again to delete this payslip' : 'Delete this payslip') + '</button></div></section>';
    return h;
  }
  /* Figures read from real payslips, prepared as a file. Each matches an employee by name (or PPS number). */
  function importSlips(input) {
    var file = input.files && input.files[0]; if (!file) return;
    var rd = new FileReader();
    rd.onload = function () {
      var o; try { o = JSON.parse(String(rd.result)); } catch (e) { o = null; }
      if (!o || o.app !== 'myshifts-payslips' || !Array.isArray(o.slips)) { toast('That file is not a My Shifts payslip file.'); return; }
      var wid = /^\d{4}-\d{2}-\d{2}$/.test(o.week || '') ? mondayOf(o.week) : ui.wid, done = [], missed = [];
      var key = function (x) { return String(x || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };
      o.slips.forEach(function (x) {
        var sid = Object.keys(state.staff).filter(function (k) { var st = state.staff[k], p = st.pay || {}; return (x.pps && key(p.pps) === key(x.pps)) || key(st.name) === key(x.name) || (p.fullName && key(p.fullName) === key(x.fullName || x.name)); })[0];
        if (!sid) { missed.push(x.name || x.fullName || '?'); return; }
        var st = state.staff[sid]; st.pay = st.pay || {};
        if (x.fullName) st.pay.fullName = x.fullName; if (x.pps) st.pay.pps = x.pps; if (x.email) st.pay.email = x.email;
        queueSave('staff', sid, 0);
        var sl = JSON.parse(JSON.stringify(x.slip || {})); sl.ready = true; delete sl.auto;
        var w = ensureWeek(wid); w.slips = w.slips || {}; w.slips[sid] = sl; done.push(st.name);
      });
      if (done.length) queueSave('weeks', wid, 0);
      ui.wid = wid; input.value = ''; render();
      toast('Imported ' + done.length + (done.length === 1 ? ' payslip' : ' payslips') + (missed.length ? '. Not found: ' + missed.join(', ') : '.'));
    };
    rd.readAsText(file);
  }
  var DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function slipWhen() { var m = mainSet(); return m.slipDay === undefined || m.slipDay === '' || m.slipDay === null ? 'Weekly sending is off.' : 'Sent every ' + DOW[Number(m.slipDay)] + ' at ' + pad(Number(m.slipHour) || 0) + ':00.'; }
  function slipSetHTML() {
    if (isSup()) return '';
    var m = mainSet(), d = m.slipDay === undefined || m.slipDay === null ? '' : String(m.slipDay), hr = Number(m.slipHour) || 0, o = '<option value=""' + (d === '' ? ' selected' : '') + '>Off</option>', ho = '';
    for (var i = 1; i <= 7; i++) { var k = i % 7; o += '<option value="' + k + '"' + (d === String(k) ? ' selected' : '') + '>' + DOW[k] + '</option>'; }
    for (var j = 0; j < 24; j++) ho += '<option value="' + j + '"' + (j === hr ? ' selected' : '') + '>' + pad(j) + ':00</option>';
    return '<div class="card" style="background:var(--surface-2);display:grid;gap:10px"><strong>Payslips</strong>' +
      '<label class="field"><span>Company name on payslips</span><input type="text" data-f="sl-company" value="' + esc(m.company || '') + '" autocomplete="off"></label>' +
      '<div class="row2"><label class="field"><span>Send every</span><select data-f="sl-day">' + o + '</select></label><label class="field"><span>At</span><select data-f="sl-hour">' + ho + '</select></label></div>' +
      '<label class="tog"><input type="checkbox" data-f="sl-auto"' + (m.slipAuto === false ? '' : ' checked') + '><span><strong>Repeat payslips every week</strong><br><span class="hint">The day before sending, each person’s last payslip is carried into the new week: same weekly figures, next period, totals to date moved on. Change anyone whose pay changed.</span></span></label>' +
      '<label class="field"><span>Import payslip figures (a file from My Shifts support)</span><input type="file" accept=".json,application/json" data-f="sl-import"></label>' +
      '<p class="hint">On the chosen day, ready payslips appear in each employee’s app with a notification. You get a notification the day before (the daily reminder must be on for this phone).</p></div>';
  }
  /* Save or share a PDF on the phone: the share sheet where the phone has one, a download otherwise. */
  function savePdf(blob, name) {
    try {
      var f = new File([blob], name, { type: blob.type || 'application/pdf' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f], title: name }).catch(function () {});
    } catch (e) {}
    var u = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = u; a.download = name; a.target = '_blank'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
  }
  function slipAct(act, b) {
    var S = ui.slip;
    if (act === 'slip-copyall') {
      sortedStaff().forEach(function (e) { var pv0 = slipPrev(ui.wid, e[0]); if (leaveAllWeek(e[1], ui.wid) || slipOf(ui.wid, e[0], false) || !pv0) return; var c = JSON.parse(JSON.stringify(pv0)); c.ready = false; c.payDate = addDays(ui.wid, 6); if (/^\d+$/.test(String(c.period || ''))) c.period = String(Number(c.period) + 1); ensureWeek(ui.wid).slips = ensureWeek(ui.wid).slips || {}; state.weeks[ui.wid].slips[e[0]] = c; });
      queueSave('weeks', ui.wid, 0); render(); toast('Started from last time’s figures. Open each one, check the numbers, then mark it ready.'); return;
    }
    if (act === 'slip-open') { var sid = cardSid(b); if (!state.staff[sid]) return; ui.slip = { wid: ui.wid, sid: sid }; slipOf(ui.wid, sid, true); queueSave('weeks', ui.wid, 0); render(); window.scrollTo(0, 0); return; }
    if (!S) return;
    var sl = slipOf(S.wid, S.sid, true), k = b.getAttribute('data-k') || '';
    if (act === 'slip-close') { ui.slip = null; render(); return; }
    if (act === 'slip-preview') { S.preview = true; render(); window.scrollTo(0, 0); return; }
    if (act === 'slip-edit') { S.preview = false; render(); return; }
    if (act === 'slip-more') { S.more = !S.more; render(); return; }
    if (act === 'slip-pdf') {
      if (ui.slipPdfBusy) return;
      ui.slipPdfBusy = true; render();
      var nm = 'Payslip-' + String((state.staff[S.sid].pay || {}).fullName || state.staff[S.sid].name).replace(/[^A-Za-z0-9]+/g, '-') + '-' + S.wid + '.pdf';
      runSync(true).then(function () {
        return fetch(API + 'payslip-pdf?wid=' + encodeURIComponent(S.wid) + '&sid=' + encodeURIComponent(S.sid), { headers: { 'Authorization': 'Bearer ' + netCfg().token }, cache: 'no-store' });
      }).then(function (r) { if (!r.ok) throw new Error('pdf'); return r.blob(); }).then(function (bl) { ui.slipPdfBusy = false; render(); savePdf(bl, nm); },
        function () { ui.slipPdfBusy = false; render(); toast('Could not make the PDF. Check your internet and try again.'); });
      return;
    }
    if (act === 'slip-calc') {
      var g = num(sl.gross), dd = 0; (sl.de || []).forEach(function (r) { if (!/emp.?er|employer/i.test(String(r.d || ''))) dd += num(r.v); });
      if (!g) { toast('Enter the Gross Pay first.'); return; }
      sl.totalDeds = round2(dd).toFixed(2); sl.nett = round2(g - dd + num(sl.nonTaxAdjs) + num(sl.rounding)).toFixed(2);
    }
    else if (act === 'slip-ready') { sl.ready = !sl.ready; if (sl.ready) { if (!sl.nett || !sl.gross) { sl.ready = false; toast('Enter the Gross Pay and the Nett Pay first.'); return; } queueSave('weeks', S.wid, 0); ui.slip = null; render(); toast(state.staff[S.sid].name + '’s payslip is ready to send.'); return; } }
    else if (act === 'slip-add') { sl[k] = sl[k] || []; sl[k].push(k === 'el' ? { d: '', t: '', h: '', v: '' } : { d: '', t: '', v: '', tot: '' }); }
    else if (act === 'slip-rm') { var p = k.split('.'); (sl[p[0]] || []).splice(Number(p[1]), 1); }
    else if (act === 'slip-copy') { if (!S.copyAsk) { S.copyAsk = true; render(); return; } S.copyAsk = false; var pv = JSON.parse(JSON.stringify(slipPrev(S.wid, S.sid))); pv.ready = false; pv.payDate = addDays(S.wid, 6); if (/^\d+$/.test(String(pv.period || ''))) pv.period = String(Number(pv.period) + 1); state.weeks[S.wid].slips[S.sid] = pv; }
    else if (act === 'slip-del') { if (!S.delAsk) { S.delAsk = true; render(); return; } delete state.weeks[S.wid].slips[S.sid]; ui.slip = null; }
    queueSave('weeks', S.wid, 0); render();
  }
  function slipInput(f, t) {
    if (f === 'sl-auto') { mainSet().slipAuto = !!t.checked; queueSave('settings', 'main', 0); toast(t.checked ? 'Payslips will repeat every week.' : 'Payslips will no longer repeat by themselves.'); return true; }
    if (f === 'sl-import') { importSlips(t); return true; }
    if (f === 'sl-company' || f === 'sl-day' || f === 'sl-hour') {
      var m = mainSet();
      if (f === 'sl-company') m.company = t.value.trim(); else if (f === 'sl-day') m.slipDay = t.value === '' ? '' : Number(t.value); else m.slipHour = Number(t.value) || 0;
      try { m.tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { m.tz = 'UTC'; }
      queueSave('settings', 'main', 300); return true;
    }
    if (f !== 'sl-f' || !ui.slip) return false;
    var S = ui.slip, k = t.getAttribute('data-k'), v = t.value.trim();
    if (k.charAt(0) === '@') { var st = state.staff[S.sid]; st.pay = st.pay || {}; st.pay[k.slice(1)] = v; queueSave('staff', S.sid, 400); return true; }
    var sl = slipOf(S.wid, S.sid, true), p = k.split('.');
    if (p.length === 3) { if (sl[p[0]] && sl[p[0]][Number(p[1])]) sl[p[0]][Number(p[1])][p[2]] = v; } else sl[k] = v;
    if (k === 'gross' && sl.el && sl.el.length === 1) sl.el[0].v = v;
    queueSave('weeks', S.wid, 400); return true;
  }

  /* ---------- branches ---------- */
  function branchList() { return Object.keys(state.branches || {}).map(function (id) { return [id, state.branches[id]]; }).sort(function (a, b) { return (num(a[1].order) - num(b[1].order)) || String(a[1].name).localeCompare(String(b[1].name)); }); }
  function firstBranch() { var l = branchList(); return l.length ? l[0][0] : ''; }
  function ensureBranches() {
    if (!state.branches) state.branches = {};
    if (Object.keys(state.branches).length) return;
    /* The first business keeps its two original branches; every new business starts with one. */
    state.branches = netCfg().cid === 'legacy' ? { b_tralee: { name: 'Pizza King Tralee', order: 1 }, b_drogheda: { name: 'Pizza King Drogheda', order: 2 } } : { b_main: { name: 'Main branch', order: 1 } };
    localSave();
    if (!isSup()) Object.keys(state.branches).forEach(function (k) { markDirty('branches', k); });
  }
  function branchOfStaff(st) { return st && st.branch && state.branches[st.branch] ? st.branch : firstBranch(); }
  function curBranch() { var b = getSettings().branch || ''; return b && state.branches && state.branches[b] ? b : ''; }
  function inBranch(st) { var c = curBranch(); return !c || branchOfStaff(st) === c; }
  function inBranchSid(sid, sn) { var c = curBranch(), live = state.staff[sid]; if (!c) return true; if (live) return branchOfStaff(live) === c; return ((sn && sn.branch && state.branches[sn.branch]) ? sn.branch : firstBranch()) === c; }
  function branchBar() {
    var el = document.getElementById('branchbar'); if (!el) return;
    var l = branchList(), c = curBranch();
    el.hidden = !l.length || el.getAttribute('data-off') === '1' || ui.tab === 'backup';
    el.innerHTML = '<label class="field"><span>Branch</span><select id="br-sel" data-f="br-sel"><option value="">All branches</option>' +
      l.map(function (e) { return '<option value="' + esc(e[0]) + '"' + (e[0] === c ? ' selected' : '') + '>' + esc(e[1].name) + '</option>'; }).join('') + '</select></label>';
  }
  function branchesHTML() {
    var counts = {}; Object.keys(state.staff).forEach(function (sid) { var b = branchOfStaff(state.staff[sid]); counts[b] = (counts[b] || 0) + 1; });
    var l = branchList();
    return '<section class="card"><h2 class="sec-title">Branches</h2><div class="addform">' + l.map(function (e) {
      var n = counts[e[0]] || 0;
      return '<div class="brrow" data-bid="' + esc(e[0]) + '"><label class="field"><span>' + n + (n === 1 ? ' employee' : ' employees') + '</span><input type="text" data-f="br-name" value="' + esc(e[1].name) + '" autocomplete="off"></label>' +
        (l.length > 1 && !n ? '<button class="btn danger" data-act="br-rm">Remove</button>' : '') + '</div>';
    }).join('') +
      '<label class="field"><span>New branch name</span><input type="text" id="br-new" data-f="br-new" placeholder="e.g. City Centre" autocomplete="off"></label>' +
      '<button class="btn" data-act="br-add">Add branch</button>' +
      '<p class="hint">Pick a branch at the top to see only its people, hours and pay. Move an employee with the Branch box on their card. A branch can be removed once nobody is in it.</p></div></section>';
  }

  /* ---------- long leave ---------- */
  function onLeave(st, date) { return (st && st.leaves || []).some(function (l) { return l.from <= date && (!l.to || l.to >= date); }); }
  function leaveAllWeek(st, wid) { var end = addDays(wid, 6); return (st && st.leaves || []).some(function (l) { return l.from <= wid && (!l.to || l.to >= end); }); }
  function activeLeave(st) { var a = null; (st && st.leaves || []).forEach(function (l) { if (!l.to) a = l; }); return a; }

  var SUP_NO_F = ['rate', 'bank', 'cfg-lunch', 'cfg-otAfter', 'cfg-otPremium', 'st-name', 'st-position', 'st-rate', 'st-bank', 'st-phone', 'ns-name', 'ns-position', 'ns-rate', 'ns-bank', 'bk-file', 'st-branch', 'br-name', 'br-new', 'st-paytype', 'st-salary'];
  var SUP_NO_ACT = ['rm-staff', 'rm-confirm', 'add-staff', 'code-reset', 'fb-restore', 'bk-restore-yes', 'sup-save', 'sup-remove', 'team-add', 'team-rm', 'br-add', 'br-rm', 'leave-on', 'leave-off'];
  /* A supervisor sees everything but only records hours and days off. */
  function applyRole() {
    if (!isSup()) return;
    SUP_NO_F.forEach(function (f) { Array.prototype.forEach.call(app.querySelectorAll('[data-f="' + f + '"]'), function (el) { el.disabled = true; }); });
    SUP_NO_ACT.forEach(function (a) { Array.prototype.forEach.call(app.querySelectorAll('[data-act="' + a + '"]'), function (el) { el.hidden = true; }); });
    var add = app.querySelector('#ns-name'); if (add && add.closest('section')) add.closest('section').hidden = true;
    /* A supervisor never sees money: rates, pay, bank or cash. Their phone is not sent those numbers either. */
    Array.prototype.forEach.call(app.querySelectorAll('[data-f="rate"], [data-f="bank"], [data-f="st-rate"], [data-f="st-bank"]'), function (el) { var l = el.closest('label'); if (l) l.hidden = true; });
    Array.prototype.forEach.call(app.querySelectorAll('.split, .bank, .overnote, [data-o="norate"]'), function (el) { el.hidden = true; });
    Array.prototype.forEach.call(app.querySelectorAll('b, dd, strong, td, span, p'), function (el) {
      if (el.children.length > 1 || el.textContent.indexOf('€') < 0) return;
      var box = el.closest('.tile, .stats > div, .hist-nums > div, td, th') || el; box.hidden = true;
    });
    Array.prototype.forEach.call(app.querySelectorAll('th'), function (el) { if (/pay|cash|bank|€/i.test(el.textContent)) el.hidden = true; });
    ['tab-slips'].forEach(function (id) { var bt = document.getElementById(id); if (bt) bt.hidden = true; });
    if (ui.tab === 'slips') { ui.tab = 'today'; render(); }
  }
  /* ---------- accounts: every business signs in with its own email (or phone) and password ---------- */
  function isAcct() { return fbOn() && !!netCfg().acct; }
  function needAuth() { return !fbOn() || !!ui.forceAuth; }
  function wipeLocal() {
    Object.keys(pending).forEach(function (k) { clearTimeout(pending[k].timer); delete pending[k]; });
    state.staff = {}; state.weeks = {}; state.branches = {}; state.settings = {}; localSave();
    setSetting('branch', ''); netRun.lastSig = ''; netRun.status = null;
  }
  var AUTH_ERR = { notallowed: 'Only an owner can do that.', member: 'That person cannot be changed.', wrong: 'That email or phone number and password do not match.', locked: 'Too many wrong tries. Wait 15 minutes and try again.', emailtaken: 'An account with this email already exists. Sign in instead.', phonetaken: 'This phone number is already used by another account.', email: 'Enter a valid email address.', phone: 'Enter the full phone number.', password: 'Use a password of 8 characters or more.', company: 'Enter the name of your business.', code: 'That code is wrong or too old. Ask for a new one.', id: 'Enter an email or a phone number.' };
  function authErr(e) { return e.status === 0 ? 'No internet connection.' : AUTH_ERR[e.message] || 'Something went wrong. Try again in a moment.'; }
  function aIn(id, label, type, extra) {
    return '<label class="field"><span>' + esc(label) + '</span><input id="' + id + '" type="' + type + '" ' + (extra || '') + ' value="' + esc((ui.authDraft || {})[id] || '') + '"></label>';
  }
  function authHTML() {
    var m = ui.auth || 'login', legacy = fbOn() && !isAcct();
    var msg = '<p class="msg' + (ui.authErr ? ' err' : '') + '" role="status">' + esc(ui.authBusy ? 'One moment…' : ui.authMsg || '') + '</p>';
    var link = function (to, text) { return '<button class="btn" type="button" data-act="auth-mode" data-m="' + to + '">' + esc(text) + '</button>'; };
    var hero = m === 'login' ? '<div class="authhero"><div class="mark" aria-hidden="true"></div><h2>Welcome back</h2><p>Rotas, hours, pay and payslips for your restaurant team, in one place.</p></div>'
      : m === 'signup' && !legacy ? '<div class="authhero"><div class="mark" aria-hidden="true"></div><h2>Run your team’s week in minutes</h2><ul class="authpoints"><li>Record hours day by day, see pay, bank and cash per person</li><li>Staff see their own shifts and payslips on their phone</li><li>Branches, supervisors and reminders built in</li></ul></div>' : '';
    var h = hero + '<section class="card authcard"><h2 class="authh">' + (m === 'signup' ? (legacy ? 'Move to your own account' : 'Create your business account') : m === 'forgot' ? 'Forgot your password' : m === 'reset' ? 'Set a new password' : 'Sign in') + '</h2>';
    if (m === 'signup') {
      h += (legacy ? '<p class="hint">Your records, staff and payslips move to this account. From now on you sign in with your email and password.</p>' : '<p class="hint">One account for your business. You add your branches, staff and supervisors after this.</p>') +
        '<form id="auth-f" class="addform" autocomplete="on">' + aIn('a-company', 'Business name', 'text', 'autocomplete="organization" placeholder="e.g. Harbour Pizza"') + aIn('a-name', 'Your name', 'text', 'autocomplete="name"') +
        aIn('a-email', 'Email', 'email', 'autocomplete="email" inputmode="email" autocapitalize="off"') + aIn('a-phone', 'Phone number (optional, you can sign in with it too)', 'tel', 'autocomplete="tel" inputmode="tel"') +
        aIn('a-pw', 'Password (8 characters or more)', 'password', 'autocomplete="new-password"') + aIn('a-pw2', 'The same password again', 'password', 'autocomplete="new-password"') +
        '<button class="btn primary" type="submit"' + (ui.authBusy ? ' disabled' : '') + '>' + (legacy ? 'Create account and move my records' : 'Create account') + '</button></form>' + msg +
        (legacy ? link('stay', 'Not now') : link('login', 'I already have an account'));
    } else if (m === 'forgot') {
      h += '<p class="hint">We email you a 6-digit code.</p><form id="auth-f" class="addform">' + aIn('a-email', 'Email', 'email', 'autocomplete="email" inputmode="email" autocapitalize="off"') +
        '<button class="btn primary" type="submit"' + (ui.authBusy ? ' disabled' : '') + '>Email me a code</button></form>' + msg + link('login', 'Back to sign in');
    } else if (m === 'reset') {
      h += '<p class="hint">Check your email for the code. It works for 30 minutes.</p><form id="auth-f" class="addform">' + aIn('a-code', 'Code from the email', 'text', 'inputmode="numeric" autocomplete="one-time-code" maxlength="6"') +
        aIn('a-pw', 'New password (8 characters or more)', 'password', 'autocomplete="new-password"') + aIn('a-pw2', 'The same password again', 'password', 'autocomplete="new-password"') +
        '<button class="btn primary" type="submit"' + (ui.authBusy ? ' disabled' : '') + '>Save and sign in</button></form>' + msg + link('forgot', 'Send a new code');
    } else {
      h += '<form id="auth-f" class="addform" autocomplete="on">' + aIn('a-id', 'Email or phone number', 'text', 'autocomplete="username" autocapitalize="off" spellcheck="false"') + aIn('a-pw', 'Password', 'password', 'autocomplete="current-password"') +
        '<button class="btn primary" type="submit"' + (ui.authBusy ? ' disabled' : '') + '>Sign in</button></form>' + msg +
        '<div class="authlinks">' + link('forgot', 'Forgot password') + link('signup', 'Create a business account') + '</div>' +
        '<p class="hint">Supervisors sign in with the email or phone number and password their manager gave them.</p>';
    }
    return h + '</section><a class="btn" style="text-align:center;text-decoration:none" href="/" data-role="staff">I work here: see my shifts</a>' +
      '<p class="authfoot">My Shifts · <a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a> · <a href="/support/">Help</a></p>';
  }
  /* Typed values live in memory only (never saved), so a refresh of the screen does not empty the form. */
  function keepDraft() { ui.authDraft = ui.authDraft || {}; Array.prototype.forEach.call(app.querySelectorAll('#auth-f input'), function (el) { ui.authDraft[el.id] = el.value; }); }
  document.addEventListener('input', function (e) { if (e.target && e.target.closest && e.target.closest('#auth-f')) keepDraft(); });
  function authDone(res, kind) {
    var prev = netCfg().cid, legacyBefore = fbOn() && !isAcct();
    if (kind !== 'signup' && prev !== res.cid) wipeLocal();
    netSet({ token: res.token, acct: true, role: res.role, cid: res.cid, company: res.company, name: res.name, email: res.email || '', err: '', rev: 0, dirty: {}, last: 0 });
    ui.forceAuth = false; ui.auth = 'login'; ui.authBusy = false; ui.authMsg = ''; ui.authDraft = {};
    try { localStorage.setItem('myshifts-role', 'manager'); } catch (e) {}
    if (res.company && !mainSet().company && res.role !== 'supervisor') mainSet().company = res.company;
    return netApi('GET', 'data').then(function (d) {
      if (d.has) { adopt(d); render(); toast(res.moved ? 'Your records moved to your new account.' : 'Signed in.'); return; }
      render();
      if (res.role !== 'supervisor' && hasData()) return runSync(true).then(function () { toast(legacyBefore ? 'Your records moved to your new account.' : 'Account ready. Your records are saved online.'); });
      toast(res.role !== 'supervisor' ? 'Account ready. Add your staff in the Staff tab.' : 'Signed in. Your manager has not saved any records yet.');
    });
  }
  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('[data-role="staff"]'); if (a) { try { localStorage.setItem('myshifts-role', 'staff'); } catch (x) {} } });
  document.addEventListener('submit', function (e) {
    if (!e.target || e.target.id !== 'auth-f') return;
    e.preventDefault(); if (ui.authBusy) return;
    var v = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
    var m = ui.auth || 'login', fail = function (t) { ui.authBusy = false; ui.authErr = true; ui.authMsg = t; render(); };
    keepDraft();
    if ((m === 'signup' || m === 'reset') && v('a-pw').length < 8) return fail(AUTH_ERR.password);
    if ((m === 'signup' || m === 'reset') && document.getElementById('a-pw').value !== document.getElementById('a-pw2').value) return fail('The two passwords are not the same.');
    ui.authBusy = true; ui.authErr = false; ui.authMsg = ''; render();
    var req;
    if (m === 'login') req = netApi('POST', 'auth/login', { id: v('a-id'), password: document.getElementById('a-pw') ? (ui.lastPw = v('a-pw')) : '' }, 'x');
    else if (m === 'signup') req = netApi('POST', 'auth/signup', { company: v('a-company'), name: v('a-name'), email: v('a-email'), phone: v('a-phone'), password: v('a-pw'), legacy: fbOn() && !isAcct() ? netCfg().token : '' }, 'x');
    else if (m === 'forgot') {
      ui.resetEmail = v('a-email');
      return netApi('POST', 'auth/forgot', { email: ui.resetEmail }, 'x').then(function () { ui.authBusy = false; ui.auth = 'reset'; ui.authErr = false; ui.authMsg = 'If ' + ui.resetEmail + ' has an account, a code is on its way.'; render(); }, function (e) { fail(authErr(e)); });
    } else req = netApi('POST', 'auth/reset', { email: ui.resetEmail, code: v('a-code'), password: v('a-pw') }, 'x');
    req.then(function (res) { return authDone(res, m); }).catch(function (e) { fail(authErr(e)); });
  });
  function signOut() {
    var t = netCfg().token;
    if (t && isAcct()) netApi('POST', 'auth/logout', {}, t).catch(function () {});
    wipeLocal(); setSetting('net', {}); ui.team = null; ui.auth = 'login'; ui.forceAuth = false; render(); window.scrollTo(0, 0);
    try { localStorage.removeItem('myshifts-role'); } catch (e) {}
  }
  /* Owner: who else can sign in to this business. */
  function loadTeam() { if (!isAcct() || isSup() || ui.teamBusy) return; ui.teamBusy = true; netApi('GET', 'team').then(function (r) { ui.teamBusy = false; ui.team = r.members || []; if (ui.tab === 'staff') safeRender(); }, function () { ui.teamBusy = false; }); }
  var ROLE_LABEL = { owner: 'Owner', manager: 'Manager', supervisor: 'Supervisor', admin: 'Owner' };
  var ROLE_WHAT = { owner: 'Everything, including people, payslips and deleting the business.', manager: 'Everything except changing owners and managers or deleting the business.', supervisor: 'Records hours and days off. Never sees pay, rates, bank or payslips.' };
  function myRank() { return { owner: 3, admin: 3, manager: 2, supervisor: 1 }[netCfg().role] || 0; }
  function supHTML() {
    if (isSup()) return '';
    if (!isAcct()) return '<div class="card nudge"><div><strong>Move to an email account</strong><p class="hint">Sign in with your email from any phone, add supervisors and get your password back if you forget it.</p></div><button class="btn primary" data-act="auth-mode" data-m="signup">Set up</button></div>';
    if (!ui.team) loadTeam();
    var owner = myRank() >= 3;
    var list = (ui.team || []).map(function (m) {
      var who = [m.email, m.phone].filter(Boolean).join(' · ');
      var canEdit = !m.me && !m.founder && (owner || m.role === 'supervisor');
      var roleCtl = owner && canEdit ? '<select data-f="team-role" aria-label="Role for ' + esc(m.name || who) + '">' + ['owner', 'manager', 'supervisor'].map(function (r) { return '<option value="' + r + '"' + (m.role === r ? ' selected' : '') + '>' + ROLE_LABEL[r] + '</option>'; }).join('') + '</select>'
        : '<span class="rolechip r-' + esc(m.role) + '">' + esc(ROLE_LABEL[m.role] || m.role) + (m.founder ? ' · founder' : '') + (m.me ? ' · you' : '') + '</span>';
      return '<div class="member" data-uid="' + esc(m.uid) + '"><div class="mtop"><div><strong>' + esc(m.name || who) + '</strong><span class="hint">' + esc(who) + '</span></div>' + roleCtl + '</div>' +
        (canEdit ? '<button class="btn danger" data-act="team-rm">' + (ui.teamAsk === m.uid ? 'Tap again to remove ' + esc(m.name || 'them') : 'Remove') + '</button>' : '') + '</div>';
    }).join('');
    var addRoles = owner ? ['supervisor', 'manager', 'owner'] : ['supervisor'];
    return '<div class="card teambox" style="background:var(--surface-2);display:grid;gap:10px"><strong>People who can sign in</strong>' +
      '<div class="members">' + (list || '<p class="hint">Loading…</p>') + '</div>' +
      (owner ? '<p class="hint">Change someone’s role with the box next to their name. It applies the next time their app checks in, within a minute.</p>' : '') +
      '<details class="roles"><summary class="hint">What each role can do</summary><ul>' + ['owner', 'manager', 'supervisor'].map(function (r) { return '<li><strong>' + ROLE_LABEL[r] + ':</strong> ' + esc(ROLE_WHAT[r]) + '</li>'; }).join('') + '</ul></details>' +
      '<strong style="margin-top:6px">Add someone</strong>' +
      '<label class="field"><span>Name</span><input type="text" id="t-name" data-f="t-in" autocomplete="off"></label>' +
      (addRoles.length > 1 ? '<label class="field"><span>Role</span><select id="t-role" data-f="t-in">' + addRoles.map(function (r) { return '<option value="' + r + '">' + ROLE_LABEL[r] + '</option>'; }).join('') + '</select></label>' : '') +
      '<label class="field"><span>Email (or leave empty and use a phone number)</span><input type="email" id="t-email" data-f="t-in" inputmode="email" autocapitalize="off" autocomplete="off"></label>' +
      '<label class="field"><span>Phone number</span><input type="tel" id="t-phone" data-f="t-in" inputmode="tel" autocomplete="off"></label>' +
      '<label class="field"><span>Their password (8 characters or more)</span><input type="text" id="t-pw" data-f="t-in" autocomplete="off" autocapitalize="off"></label>' +
      '<button class="btn primary" data-act="team-add">Add</button>' +
      '<p class="msg' + (ui.supErr ? ' err' : '') + '" role="status">' + esc(ui.supMsg || '') + '</p></div>';
  }
  function accountHTML() {
    if (!isAcct()) return '';
    var f = netCfg();
    return '<section class="card"><h2 class="sec-title">Your account</h2><div class="addform">' +
      '<p><strong>' + esc(f.company || '') + '</strong><br><span class="hint">' + esc(f.name || '') + (f.email ? ' · ' + esc(f.email) : '') + ' · ' + (ROLE_LABEL[netCfg().role] || 'Owner') + '</span></p>' +
      '<details><summary class="btn">Change my password</summary><div class="addform" style="margin-top:10px">' +
      '<label class="field"><span>Current password</span><input type="password" id="p-old" data-f="t-in" autocomplete="current-password"></label>' +
      '<label class="field"><span>New password (8 characters or more)</span><input type="password" id="p-new" data-f="t-in" autocomplete="new-password"></label>' +
      '<button class="btn primary" data-act="acct-pw">Save new password</button></div></details>' +
      '<button class="btn" data-act="fb-off">Sign out of this phone</button>' +
      '<details' + (ui.delOpen ? ' open' : '') + '><summary class="btn danger">Delete my account</summary><div class="addform" style="margin-top:10px">' +
      '<p class="hint">' + (isSup() ? 'Removes your supervisor login. The business and its records stay.' : 'Deletes your business for good: all staff, hours, pay, payslips, branches and supervisor logins. Your staff can no longer see their shifts. This cannot be undone. Save a backup first if you may need the records.') + '</p>' +
      '<label class="field"><span>Your password, to confirm</span><input type="password" id="del-pw" data-f="t-in" autocomplete="current-password"></label>' +
      '<button class="btn danger" data-act="acct-del">' + (ui.delAsk ? 'Tap again: delete for good' : (isSup() ? 'Delete my login' : 'Delete my business and all its records')) + '</button></div></details>' +
      '<p class="authfoot"><a href="/privacy/">Privacy</a> · <a href="/terms/">Terms</a> · <a href="/support/">Help</a></p></div></section>';
  }
  function teamAct(act, b) {
    var val = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
    if (act === 'auth-mode') {
      var to = b.getAttribute('data-m');
      if (to === 'stay') { ui.forceAuth = false; render(); return; }
      keepDraft(); ui.auth = to; ui.authMsg = ''; ui.authErr = false; if (fbOn()) ui.forceAuth = true; render(); window.scrollTo(0, 0); return;
    }
    if (act === 'team-add') {
      ui.supMsg = 'Adding…'; ui.supErr = false;
      netApi('POST', 'team/add', { name: val('t-name'), role: val('t-role') || 'supervisor', email: val('t-email'), phone: val('t-phone'), password: val('t-pw') }).then(function (r) {
        ui.team = r.members; ui.supErr = false; ui.supMsg = 'Added. Give them the app link and their password.'; render();
      }, function (e) { ui.supErr = true; ui.supMsg = authErr(e); render(); });
      return;
    }
    if (act === 'team-rm') {
      var uidR = b.closest('[data-uid]').getAttribute('data-uid');
      if (ui.teamAsk !== uidR) { ui.teamAsk = uidR; render(); return; }
      ui.teamAsk = null;
      netApi('POST', 'team/remove', { uid: uidR }).then(function (r) { ui.team = r.members; ui.supMsg = 'Removed. They are signed out.'; ui.supErr = false; render(); }, function (e) { ui.supErr = true; ui.supMsg = authErr(e); render(); });
      return;
    }
    if (act === 'acct-del') {
      ui.delOpen = true;
      var pwD = val('del-pw'); if (!pwD) { toast('Enter your password to confirm.'); return; }
      if (!ui.delAsk) { ui.delAsk = true; render(); var d0 = document.getElementById('del-pw'); if (d0) d0.value = pwD; return; }
      ui.delAsk = false;
      netApi('POST', 'auth/delete', { password: pwD }).then(function (r) {
        ui.delOpen = false; wipeLocal(); setSetting('net', {}); ui.team = null; ui.auth = 'login'; render(); window.scrollTo(0, 0);
        toast(r.deleted === 'business' ? 'Your business and all its records were deleted.' : 'Your login was deleted.');
      }, function (e) { render(); toast(e.status === 401 ? 'The password is wrong. Nothing was deleted.' : authErr(e)); });
      return;
    }
    if (act === 'acct-pw') {
      netApi('POST', 'auth/password', { old: val('p-old'), password: val('p-new') }).then(function (r) { netSet({ token: r.token }); toast('Password changed. Other phones are signed out.'); render(); }, function (e) { toast(e.status === 401 ? 'The current password is wrong.' : authErr(e)); });
    }
  }

  /* ---------- staff tab pieces ---------- */
  function codeRow(s, id) {
    var lv = activeLeave(s), bl = branchList(), bcur = branchOfStaff(s);
    return '<label class="field"><span>Branch</span><select data-f="st-branch">' + bl.map(function (e) { return '<option value="' + esc(e[0]) + '"' + (e[0] === bcur ? ' selected' : '') + '>' + esc(e[1].name) + '</option>'; }).join('') + '</select></label>' +
      '<div class="coderow">' + (lv ? '<p class="hint seen wait">On long leave since ' + esc(fShort.format(parse(lv.from))) + '. Not counted in hours or weeks.</p><div class="cbtns"><button class="btn primary" data-act="leave-off">Back at work</button></div>'
        : '<div class="cbtns"><button class="btn" data-act="leave-on">' + (ui.leaveAsk === id ? 'Tap again: on leave from today' : 'Mark on long leave') + '</button></div>') + '</div>' +
      '<label class="field"><span>Phone number (their login to the staff app)</span><input type="tel" inputmode="tel" autocomplete="off" data-f="st-phone" placeholder="085 123 4567" value="' + esc(s.phone || '') + '"></label>' +
      '<div class="coderow"><p class="hint seen' + (/not seen yet/.test(seenLine(s)) ? ' wait' : /^Seen/.test(seenLine(s)) ? ' ok' : '') + '" data-seen role="status">' + esc(seenLine(s)) + '</p><div class="cbtns"><button class="btn" data-act="code-send">Send app link to ' + esc(s.name) + '</button>' +
      '<button class="btn" data-act="code-nudge">Remind to check times</button>' +
      '<button class="btn' + (ui.pinReset === id ? ' danger' : '') + '" data-act="code-reset">' + (ui.pinReset === id ? 'Tap again: they must make a new code' : 'Reset their code') + '</button></div></div>';
  }
  function publishHTML() {
    var f = netCfg(), on = fbOn();
    var h = '<section class="card"><h2 class="sec-title">Staff app, notifications and backup</h2><div class="addform">';
    if (on) {
      h += '<p><strong>Signed in as ' + (ROLE_LABEL[netCfg().role] || 'Owner') + '.</strong> <span class="hint">Staff app: ' + esc(location.origin) + '/</span></p>' +
        '<p id="fb-status" class="msg' + (f.err ? ' err' : '') + '" role="status">' + esc(netStatusLine()) + '</p>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" style="flex:1 1 140px" data-act="fb-publish">Save online now</button>' +
        '<button class="btn' + (ui.netRestoreAsk ? ' danger' : '') + '" style="flex:1 1 140px" data-act="fb-restore">' + (ui.netRestoreAsk ? 'Tap again: replaces this phone’s data' : 'Restore online backup') + '</button></div>' +
        '<button class="btn" data-act="fb-nudge">Remind all staff to check their times</button>' +
        remindHTML() + supHTML() +
        '<p class="hint">A few seconds after every change, each employee’s days and times are published to the staff app, and a full private backup of your records is saved online. Staff log in with their phone number and never see pay, rate, bank or cash.</p>';
    } else {
      h += '<p class="hint">Sign in with your manager or supervisor password. Records are shared between your phones, published to the staff app and backed up online after every change.</p>' +
        '<label class="field"><span>Password (8 characters or more)</span><input type="password" id="fb-pw" data-f="fb-pw" autocomplete="current-password" value="' + esc(ui.netPw || '') + '"></label>' +
        '<button class="btn primary" data-act="fb-connect"' + (ui.fbBusy ? ' disabled' : '') + '>' + (ui.fbBusy ? 'Connecting…' : 'Sign in') + '</button>' +
        '<p id="fb-status" class="msg' + (ui.fbErr || f.err ? ' err' : '') + '" role="status">' + esc(ui.fbMsg || f.err || '') + '</p>' +
        '<p class="hint">The very first sign-in sets the manager password. Keep it safe: you need it to get your records back on a new phone.</p>';
    }
    return h + '</div></section>';
  }
  /* ---------- daily "record the hours" reminder for the manager ---------- */
  var mPushOK = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  function b64ToBytes(b64) {
    var pad = '='.repeat((4 - b64.length % 4) % 4), raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/')), out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function remindHTML() {
    var r = netCfg().remind || {}, hour = r.hour == null ? 0 : r.hour, opts = '';
    for (var i = 0; i < 24; i++) opts += '<option value="' + i + '"' + (i === hour ? ' selected' : '') + '>' + pad(i) + ':00</option>';
    var h = '<div class="card" style="background:var(--surface-2);display:grid;gap:10px"><strong>Daily reminder to record hours</strong>';
    if (!mPushOK) return h + '<p class="hint">Add this app to your Home Screen and open it from there to turn the reminder on.</p></div>';
    h += '<label class="field"><span>Remind me every day at</span><select id="fb-hour" data-f="fb-hour">' + opts + '</select></label>';
    h += r.on ? '<p class="hint seen ok">On: every day at ' + pad(hour) + ':00.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" style="flex:1 1 120px" data-act="fb-remind-on">Save new time</button><button class="btn" style="flex:1 1 120px" data-act="fb-remind-off">Turn reminder off</button></div>'
      : '<button class="btn primary" data-act="fb-remind-on">Turn on daily reminder</button>';
    return h + '<p class="msg' + (ui.remErr ? ' err' : '') + '" role="status">' + esc(ui.remMsg || '') + '</p></div>';
  }
  function remindOn() {
    var hour = parseInt((document.getElementById('fb-hour') || {}).value, 10) || 0, tz = 'UTC';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) {}
    ui.remMsg = 'Turning on…'; ui.remErr = false; render();
    Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') throw new Error('denied');
      return Promise.all([navigator.serviceWorker.ready, fetch(API + 'push-key', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('key'); return r.json(); })]);
    }).then(function (a) {
      return a[0].pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(a[1].key) });
    }).then(function (sub) {
      return netApi('POST', 'admin-remind', { sub: sub.toJSON(), hour: hour, tz: tz, branch: curBranch() });
    }).then(function (res) {
      netSet({ remind: { on: true, hour: res.hour } }); ui.remMsg = 'A test notification was sent to this phone.'; ui.remErr = false; render();
    }).catch(function (e) {
      ui.remErr = true;
      ui.remMsg = e && e.message === 'denied' ? 'Notifications are blocked for this app. Allow them in your phone settings, then try again.' : 'Could not turn the reminder on. Try again in a moment.';
      render();
    });
  }
  function remindOff() {
    var done = function () { netSet({ remind: { on: false, hour: (netCfg().remind || {}).hour || 0 } }); ui.remMsg = 'Reminder is off.'; ui.remErr = false; render(); };
    navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(function (sub) {
      return netApi('POST', 'admin-remind', { off: true, sub: sub ? sub.toJSON() : null }).then(function () { if (sub) sub.unsubscribe(); });
    }).then(done, done);
  }
  function nudge(phone, name) {
    netApi('POST', 'nudge', phone ? { phone: phone } : {}).then(function (res) {
      if (phone) toast(res.sent ? 'Reminder sent to ' + name + '.' : name + ' has not turned notifications on yet.');
      else toast('Reminder sent to ' + res.sent + (res.sent === 1 ? ' person' : ' people') + (res.off ? '. ' + res.off + ' have notifications off.' : '.'));
    }, function (e) { toast(netWhy(e)); });
  }

  function fbAct(act, b) {
    if (enhanceAct(act, b)) return;
    if (/^(auth|team|acct)-/.test(act)) { teamAct(act, b); return; }
    if (act.indexOf('slip-') === 0) { if (!isSup()) slipAct(act, b); return; }
    if (act === 'code-send') {
      var sid = cardSid(b), s = state.staff[sid]; if (!s) return;
      if (phoneKey(s.phone).length < 7) { toast('Enter ' + s.name + '’s phone number first.'); return; }
      var text = 'Hi ' + s.name + ',\nSee your work times here: ' + location.origin + '/\n(iPhone: Share, then Add to Home Screen. Android: menu, then Install app.)\nOpen it and enter your phone number: ' + s.phone + '\nThe first time, you choose your own code.';
      if (navigator.share) { navigator.share({ text: text }).catch(function () {}); return; }
      try { navigator.clipboard.writeText(text).then(function () { toast('Message copied. Paste it into WhatsApp.'); }, function () { toast(text); }); } catch (e) { toast(text); }
    } else if (act === 'code-reset') {
      var sid3 = cardSid(b), s3 = state.staff[sid3]; if (!s3) return;
      if (!fbOn()) { toast('Turn the staff app on first (bottom of this page).'); return; }
      if (phoneKey(s3.phone).length < 7) { toast('Enter ' + s3.name + '’s phone number first.'); return; }
      if (isSup()) return;
      if (ui.pinReset !== sid3) { ui.pinReset = sid3; render(); return; }
      ui.pinReset = null;
      netApi('POST', 'resetpin', { phone: s3.phone }).then(function (res) {
        netRun.status = netRun.status || {}; Object.keys(res.status || {}).forEach(function (k) { netRun.status[k] = res.status[k]; });
        render(); toast(s3.name + ' can now make a new code in the staff app.');
      }, function (e) { render(); toast(netWhy(e)); });
    } else if (act === 'code-nudge') {
      var sid4 = cardSid(b), s4 = state.staff[sid4]; if (!s4) return;
      if (!fbOn()) { toast('Turn the staff app on first (bottom of this page).'); return; }
      if (phoneKey(s4.phone).length < 7) { toast('Enter ' + s4.name + '’s phone number first.'); return; }
      nudge(s4.phone, s4.name);
    } else if (act === 'fb-notify-now') {
      if (ui.notifyBusy) return;
      ui.notifyBusy = true; pendingShow();
      runSync(false).then(function () { return netApi('POST', 'notify-now', {}); }).then(function (r) {
        ui.notifyBusy = false; netRun.pending = 0; pendingShow();
        toast(r.people ? r.people + (r.people === 1 ? ' person was' : ' people were') + ' told about their new times' + (r.people - r.sent > 0 ? ' (' + (r.people - r.sent) + ' have notifications off)' : '') + '.' : 'Nothing new to send.');
      }, function (e) { ui.notifyBusy = false; pendingShow(); toast(netWhy(e)); });
    } else if (act === 'fb-nudge') { nudge('', '');
    } else if (act === 'fb-remind-on') { remindOn();
    } else if (act === 'fb-remind-off') { remindOff();
    } else if (act === 'sup-save') {
      var spw = (document.getElementById('sup-pw') || {}).value || '';
      if (spw.length < 8) { ui.supMsg = 'Use a password of 8 characters or more.'; ui.supErr = true; render(); return; }
      sha256hex('staffpay:' + spw).then(function (t) { return netApi('POST', 'supervisor', { token: t }); }).then(function () {
        netSet({ hasSup: true }); ui.supMsg = 'Saved. Give this password to your supervisor.'; ui.supErr = false; ui.supAsk = false; render();
      }, function (e) { ui.supErr = true; ui.supMsg = e.message === 'same' ? 'Choose a different password from your own.' : netWhy(e); render(); });
    } else if (act === 'sup-remove') {
      if (!ui.supAsk) { ui.supAsk = true; render(); return; }
      ui.supAsk = false;
      netApi('POST', 'supervisor', { remove: true }).then(function () { netSet({ hasSup: false }); ui.supMsg = 'Supervisor removed. Their password no longer works.'; ui.supErr = false; render(); }, function (e) { ui.supErr = true; ui.supMsg = netWhy(e); render(); });
    } else if (act === 'leave-on') {
      var sidL = cardSid(b), sL = state.staff[sidL]; if (!sL) return;
      if (ui.leaveAsk !== sidL) { ui.leaveAsk = sidL; render(); return; }
      ui.leaveAsk = null; sL.leaves = (sL.leaves || []).concat([{ from: todayISO() }]); queueSave('staff', sidL, 0); render(); toast(sL.name + ' is on long leave from today.');
    } else if (act === 'leave-off') {
      var sidB = cardSid(b), sB = state.staff[sidB]; if (!sB) return;
      var yest = addDays(todayISO(), -1);
      sB.leaves = (sB.leaves || []).map(function (l) { return l.to ? l : { from: l.from, to: yest }; }).filter(function (l) { return l.to >= l.from; });
      queueSave('staff', sidB, 0); render(); toast(sB.name + ' is back at work from today.');
    } else if (act === 'br-add') {
      var nm = ((document.getElementById('br-new') || {}).value || '').trim(); if (!nm) { toast('Enter the branch name.'); return; }
      var ord = 0; branchList().forEach(function (e) { ord = Math.max(ord, num(e[1].order)); });
      var bid = uid('b'); state.branches[bid] = { name: nm, order: ord + 1 }; queueSave('branches', bid, 0); render();
    } else if (act === 'br-rm') {
      var rb = b.closest('[data-bid]'), rid = rb && rb.getAttribute('data-bid'); if (!rid || branchList().length < 2) return;
      if (Object.keys(state.staff).some(function (k) { return branchOfStaff(state.staff[k]) === rid; })) return;
      delete state.branches[rid]; queueSave('branches', rid, 0); if (getSettings().branch === rid) setSetting('branch', ''); render();
    } else if (act === 'fb-publish') {
      var el = document.getElementById('fb-status'); if (el) { el.textContent = 'Sending…'; el.className = 'msg'; }
      runSync(true);
    } else if (act === 'fb-off') {
      signOut();
    } else if (act === 'fb-restore') {
      if (!ui.netRestoreAsk) { ui.netRestoreAsk = true; render(); return; }
      ui.netRestoreAsk = false;
      netRestore().then(function () { netRun.lastSig = ''; render(); toast('Restored from the online backup.'); }, function (e) { render(); toast(e.status === 404 ? 'There is no online backup yet.' : netWhy(e)); });
    } else if (act === 'fb-connect') {
      var pw = (document.getElementById('fb-pw') || {}).value || ui.netPw || '';
      if (pw.length < 8) { ui.fbMsg = 'Use a password of 8 characters or more.'; ui.fbErr = true; render(); return; }
      ui.fbBusy = true; ui.fbMsg = ''; ui.fbErr = false; render();
      var tok = '';
      sha256hex('staffpay:' + pw).then(function (t) { tok = t; return netApi('POST', 'login', {}, t); }).then(function (res) {
        netSet({ token: tok, err: '', last: 0, role: res.role || 'admin', hasSup: !!res.hasSupervisor }); ui.netPw = ''; ui.fbBusy = false;
        return netApi('GET', 'data').then(function (d) {
          if (d.has && (res.role === 'supervisor' || !hasData() || d.rev > 0)) { adopt(d); render(); toast('Records loaded.'); return; }
          if (res.role === 'supervisor') { netSet({ err: 'The manager has not saved any records yet.' }); render(); return; }
          netSet({ rev: d.rev || 0 }); render();
          return runSync(true);
        });
      }, function (e) {
        ui.fbBusy = false; ui.fbErr = true;
        ui.fbMsg = e.status === 401 ? 'Wrong password.' : netWhy(e);
        render();
      });
    }
  }
  function fbInput(f, t) {
    if (slipInput(f, t)) return true;
    if (f === 'fb-pw') { ui.netPw = t.value; return true; }
    if (f === 'staff-q') { ui.staffQ = t.value; filterStaff(); return true; }
    if (f === 'fb-hour' || f === 'sup-pw' || f === 'br-new' || f === 't-in') return true;
    if (f === 'team-role') {
      var uidT = t.closest('[data-uid]').getAttribute('data-uid'), roleT = t.value;
      netApi('POST', 'team/role', { uid: uidT, role: roleT }).then(function (r) { ui.team = r.members; ui.supErr = false; ui.supMsg = 'Role changed to ' + ROLE_LABEL[roleT] + '.'; render(); }, function (e) { ui.supErr = true; ui.supMsg = e.message === 'notallowed' ? 'Only an owner can change roles.' : authErr(e); render(); });
      return true;
    }
    if (f === 'br-sel') { setSetting('branch', t.value); ui.confirmRm = null; render(); return true; }
    if (f === 'st-paytype' || f === 'st-salary') { var sp = cardSid(t), so = state.staff[sp]; if (!so) return true; if (f === 'st-paytype') so.payType = t.value === 'salary' ? 'salary' : 'hour'; else so.salary = Math.max(0, num(t.value)); queueSave('staff', sp, 0); salarySnap(sp); if (f === 'st-paytype') { ui.staffOpen = ui.staffOpen || {}; ui.staffOpen[sp] = true; render(); } return true; }
    if (f === 'st-branch') { var sb = cardSid(t); if (state.staff[sb] && state.branches[t.value]) { state.staff[sb].branch = t.value; queueSave('staff', sb, 0); render(); } return true; }
    if (f === 'br-name') { var row = t.closest('[data-bid]'), id2 = row && row.getAttribute('data-bid'), v2 = t.value.trim(); if (id2 && state.branches[id2] && v2) { state.branches[id2].name = v2; queueSave('branches', id2, 300); branchBar(); } return true; }
    if (f === 'st-phone') {
      var sid = cardSid(t); if (!state.staff[sid]) return true;
      state.staff[sid].phone = t.value.trim(); queueSave('staff', sid, 500); return true;
    }
    return false;
  }


  /* ---------- Settings tab: account, people, branches, staff app, backups, help ---------- */
  function settingsHTML() {
    var h = accountHTML() || '';
    h += publishHTML();
    if (!isSup()) h += branchesHTML() + '<section class="card"><h2 class="sec-title">Backups</h2><p class="hint" style="margin-bottom:10px">Your records are saved online after every change. You can also keep a copy as a file.</p></section>' + backupHTML();
    h += '<section class="card"><h2 class="sec-title">Help</h2><div class="addform"><a class="btn" href="/support/">Help and contact</a><a class="btn" href="/privacy/">Privacy policy</a><a class="btn" href="/terms/">Terms of use</a></div></section>';
    return h;
  }

  /* ---------- Staff tab: a tidy list; tap a person to open their details ---------- */
  function staffChips(s) {
    var c = [];
    if (activeLeave(s)) c.push('<span class="chip2 warn2">On leave</span>');
    if (s.payType === 'salary' && !isSup()) c.push('<span class="chip2">Salary</span>');
    if (branchList().length > 1 && !curBranch()) { var b = state.branches[branchOfStaff(s)]; if (b) c.push('<span class="chip2">' + esc(b.name) + '</span>'); }
    if (fbOn() && phoneKey(s.phone).length < 7) c.push('<span class="chip2 warn2">No phone</span>');
    var st = netRun.status && netRun.status[phoneKey(s.phone)];
    if (st && st.ask) c.push('<span class="chip2 warn2">Says hours missing</span>');
    else if (st && !st.pin) c.push('<span class="chip2">App not set up</span>');
    return c.join('');
  }
  function enhanceStaff() {
    if (ui.tab !== 'staff') return;
    ui.staffOpen = ui.staffOpen || {};
    var rows = app.querySelectorAll('.staffrow[data-sid]');
    if (rows.length > 6 && !app.querySelector('#staff-q')) {
      var first = rows[0];
      first.insertAdjacentHTML('beforebegin', '<label class="field searchbox"><span class="sr">Find an employee</span><input type="search" id="staff-q" data-f="staff-q" placeholder="Find an employee" value="' + esc(ui.staffQ || '') + '" autocomplete="off"></label>');
    }
    Array.prototype.forEach.call(rows, function (row) {
      var sid = row.getAttribute('data-sid'), s = state.staff[sid]; if (!s) return;
      var open = !!ui.staffOpen[sid] || ui.confirmRm === sid || ui.leaveAsk === sid || ui.pinReset === sid;
      row.classList.toggle('collapsed', !open);
      row.insertAdjacentHTML('afterbegin', '<button class="srow" data-act="staff-toggle" aria-expanded="' + open + '"><span class="av">' + esc((s.name || '?').trim().charAt(0).toUpperCase()) + '</span>' +
        '<span class="sname"><strong>' + esc(s.name) + '</strong><span class="hint">' + esc(s.position || 'No position') + '</span><span class="chips2">' + staffChips(s) + '</span></span>' +
        '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>');
    });
    filterStaff();
    var intro = app.querySelector('main > p.hint, #app > p.hint'); if (intro && /Bank amount is the fixed part/.test(intro.textContent)) intro.classList.add('introhint');
  }
  function filterStaff() {
    var q = String(ui.staffQ || '').trim().toLowerCase();
    Array.prototype.forEach.call(app.querySelectorAll('.staffrow[data-sid]'), function (row) {
      var s = state.staff[row.getAttribute('data-sid')]; row.hidden = !!q && !(s && (String(s.name).toLowerCase().indexOf(q) > -1 || String(s.position || '').toLowerCase().indexOf(q) > -1));
    });
  }

  /* ---------- Getting started: a short checklist for a new business ---------- */
  function startHTML() {
    if (isSup() || !fbOn() || getSettings().startDone) return '';
    var staff = Object.keys(state.staff).map(function (k) { return state.staff[k]; }).filter(function (s) { return !activeLeave(s); });
    var st = netRun.status || {}, m = mainSet(), rem = (netCfg().remind || {}).on;
    var steps = [
      [staff.length > 0, 'Add your staff and their hourly rates', 'staff'],
      [staff.length > 0 && staff.every(function (s) { return phoneKey(s.phone).length >= 7; }), 'Add each person’s phone number', 'staff'],
      [Object.keys(st).some(function (k) { return st[k].pin; }), 'Send your staff the app link', 'staff'],
      [!!rem, 'Turn on your daily reminder', 'backup'],
      [m.slipDay !== undefined && m.slipDay !== '' && m.slipDay !== null, 'Choose your payslip day (optional)', 'slips']
    ];
    var done = steps.filter(function (x) { return x[0]; }).length;
    if (done === steps.length) return '';
    return '<section class="card startcard" id="startcard"><div class="sc-head"><div><strong>Get set up</strong><span class="hint">' + done + ' of ' + steps.length + ' done</span></div><button class="btn" data-act="start-hide">Hide</button></div>' +
      '<div class="sc-bar"><i style="width:' + Math.round(done / steps.length * 100) + '%"></i></div><ol class="sc-list">' + steps.map(function (x) {
        return '<li class="' + (x[0] ? 'done' : '') + '"><button data-act="tab" data-tab="' + x[2] + '">' + esc(x[1]) + '</button></li>';
      }).join('') + '</ol></section>';
  }

  /* ---------- Month tab: download the month as a spreadsheet ---------- */
  function monthExportHTML() {
    if (isSup() || ui.tab !== 'month') return '';
    return '<button class="btn" data-act="month-csv" id="month-csv">Download this month as a spreadsheet</button>';
  }
  function monthCsv() {
    var st = monthStats(ui.month), q = function (v) { v = String(v === undefined || v === null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var rows = [['Employee', 'Position', 'Days worked', 'Days off', 'Hours', 'Total pay (EUR)', 'Bank (EUR)', 'Cash (EUR)']];
    st.list.forEach(function (o) { rows.push([o.name, o.position, o.daysN, o.offN, fmtHM(o.mins), o.total.toFixed(2), o.bank.toFixed(2), o.cash.toFixed(2)]); });
    rows.push(['Total', '', '', '', fmtHM(st.T.mins), st.T.total.toFixed(2), st.T.bank.toFixed(2), st.T.cash.toFixed(2)]);
    var name = (netCfg().company || 'My Shifts').replace(/[^A-Za-z0-9]+/g, '-') + '-' + ui.month + (curBranch() ? '-' + state.branches[curBranch()].name.replace(/[^A-Za-z0-9]+/g, '-') : '') + '.csv';
    var blob = new Blob(['﻿' + rows.map(function (r) { return r.map(q).join(','); }).join('\r\n')], { type: 'text/csv' });
    savePdf(blob, name);
  }


  /* ---------- Week tab: weekly report, saved as PDF or Excel ---------- */
  function reportData(wid) {
    var rows = rowsFor(wid), w = state.weeks[wid] || { shifts: [] }, cfg = cfgOf(wid), T = totalsOf(rows), money = !isSup();
    var dayLabels = [], dayIso = [];
    for (var i = 0; i < 7; i++) { var dd = addDays(wid, i); dayIso.push(dd); dayLabels.push(fDay.format(parse(dd)) + ' ' + parse(dd).getDate()); }
    var dayT = [0, 0, 0, 0, 0, 0, 0], otT = 0;
    var shifts = (w.shifts || []).filter(function (x) { return inBranchSid(x.sid, (w.snap || {})[x.sid]); });
    var out = rows.map(function (r) {
      var days = [0, 0, 0, 0, 0, 0, 0];
      shifts.forEach(function (s) { if (s.sid === r.sid) { var k = dayIso.indexOf(s.date); if (k > -1) days[k] += shiftMin(s, cfg); } });
      days.forEach(function (m, k) { dayT[k] += m; });
      otT += r.otMin;
      var live = state.staff[r.sid];
      return { sid: r.sid, name: r.name, position: r.position, days: days, daysN: days.filter(function (m) { return m > 0; }).length, mins: r.mins, otMin: r.otMin,
        off: r.offDays.length, leave: !!(live && dayIso.some(function (d) { return onLeave(live, d); })),
        rate: money ? r.rate : 0, total: money ? r.total : 0, bank: money ? r.bank : 0, cash: money ? r.cash : 0 };
    }).filter(function (r) { return r.mins > 0 || r.total || r.leave || r.off; });
    var list = shifts.slice().sort(function (a, b) { return a.date.localeCompare(b.date) || nameOf(wid, a.sid).localeCompare(nameOf(wid, b.sid)) || String(a.in).localeCompare(String(b.in)); })
      .map(function (s) { var d = parse(s.date); return { date: s.date, day: fDay.format(d) + ' ' + fShort.format(d), name: nameOf(wid, s.sid), in: s.in || '', out: s.out || '', mins: shiftMin(s, cfg) }; });
    var end = addDays(wid, 6), br = curBranch();
    return {
      wid: wid, company: netCfg().company || 'My Shifts', branch: br ? state.branches[br].name : '',
      label: fShort.format(parse(wid)) + ' – ' + fShort.format(parse(end)) + ' ' + parse(end).getFullYear(),
      dayLabels: dayLabels, money: money, rows: out, shifts: list, breakMin: Math.round(num(cfg.lunch) * 60),
      made: fShort.format(new Date()) + ' ' + pad(new Date().getHours()) + ':' + pad(new Date().getMinutes()),
      T: { mins: T.mins, otMin: otT, total: T.total, bank: T.bank, cash: T.cash, days: dayT, people: out.filter(function (r) { return r.mins > 0; }).length }
    };
  }
  function reportHTML() {
    var rp = reportData(ui.wid), m = rp.money;
    var head = '<tr><th scope="col">Employee</th><th scope="col">Days</th><th scope="col">Hours</th><th scope="col">Overtime</th>' + (m ? '<th scope="col">Pay</th>' : '') + '</tr>';
    var body = rp.rows.map(function (r) {
      return '<tr><th scope="row">' + esc(r.name) + (r.leave ? ' <small class="hint">on leave</small>' : '') + '</th><td>' + (r.daysN || '–') + '</td><td>' + (r.mins ? fmtHM(r.mins) : '–') + '</td><td>' + (r.otMin ? fmtHM(r.otMin) : '–') + '</td>' +
        (m ? '<td>' + eur(r.total) + '</td>' : '') + '</tr>';
    }).join('');
    var foot = '<tr><th scope="row">All</th><td></td><td>' + fmtHM(rp.T.mins) + '</td><td>' + (rp.T.otMin ? fmtHM(rp.T.otMin) : '–') + '</td>' + (m ? '<td>' + eur(rp.T.total) + '</td>' : '') + '</tr>';
    return '<section class="card report" id="weekreport"><div class="rp-head"><div><h2 class="sec-title" style="margin:0">Weekly report</h2><span class="hint">' + esc(rp.label) + (rp.branch ? ' · ' + esc(rp.branch) : '') + ' · ' + rp.T.people + (rp.T.people === 1 ? ' person' : ' people') + ' worked</span></div></div>' +
      (rp.rows.length ? '<div class="rp-scroll"><table class="rp-table"><thead>' + head + '</thead><tbody>' + body + '</tbody><tfoot>' + foot + '</tfoot></table></div>' : '<p class="hint">No hours recorded this week yet.</p>') +
      '<div class="rp-actions"><button class="btn primary" data-act="report-pdf" id="report-pdf">Save as PDF</button><button class="btn" data-act="report-xlsx" id="report-xlsx">Save as Excel</button></div>' +
      '<p class="hint">The PDF and Excel file have every day’s hours for each person' + (m ? ', pay, bank and cash' : '') + ' and a list of every shift.' + (m ? '' : ' Pay is left out for supervisors.') + '</p></section>';
  }
  function reportName(rp, ext) { return ('Weekly-report-' + [rp.company, rp.branch, rp.wid].filter(Boolean).join('-')).replace(/[^A-Za-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/-$/, '') + '.' + ext; }
  function reportPdfSave(b) {
    var rp = reportData(ui.wid), tok = netCfg().token;
    if (!fbOn() || !tok) { toast('Sign in to your account to save the PDF. Excel works without signing in.'); return; }
    b.disabled = true; var t0 = b.textContent; b.textContent = 'Making the PDF…';
    fetch(API + 'report-pdf', { method: 'POST', headers: { 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(rp), cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.blob(); })
      .then(function (bl) { savePdf(bl, reportName(rp, 'pdf')); }, function () { toast('The PDF couldn’t be made. Check the internet and try again.'); })
      .then(function () { b.disabled = false; b.textContent = t0; });
  }

  /* A real .xlsx built on the phone: two sheets, Summary and Shifts. */
  var CRC_T = null;
  function crc32(u8) {
    if (!CRC_T) { CRC_T = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
    var x = 0xFFFFFFFF; for (var i = 0; i < u8.length; i++) x = CRC_T[(x ^ u8[i]) & 255] ^ (x >>> 8);
    return (x ^ 0xFFFFFFFF) >>> 0;
  }
  function zipStore(files) {
    var enc = new TextEncoder(), parts = [], central = [], off = 0, d = new Date();
    var dt = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), tm = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    function hdr(len) { var b = new DataView(new ArrayBuffer(len)); return b; }
    files.forEach(function (f) {
      var name = enc.encode(f[0]), data = enc.encode(f[1]), crc = crc32(data);
      var L = hdr(30); L.setUint32(0, 0x04034b50, true); L.setUint16(4, 20, true); L.setUint16(6, 0x0800, true); L.setUint16(8, 0, true); L.setUint16(10, tm, true); L.setUint16(12, dt, true);
      L.setUint32(14, crc, true); L.setUint32(18, data.length, true); L.setUint32(22, data.length, true); L.setUint16(26, name.length, true); L.setUint16(28, 0, true);
      var C = hdr(46); C.setUint32(0, 0x02014b50, true); C.setUint16(4, 20, true); C.setUint16(6, 20, true); C.setUint16(8, 0x0800, true); C.setUint16(10, 0, true); C.setUint16(12, tm, true); C.setUint16(14, dt, true);
      C.setUint32(16, crc, true); C.setUint32(20, data.length, true); C.setUint32(24, data.length, true); C.setUint16(28, name.length, true); C.setUint32(42, off, true);
      parts.push(new Uint8Array(L.buffer), name, data); central.push(new Uint8Array(C.buffer), name);
      off += 30 + name.length + data.length;
    });
    var csize = central.reduce(function (a, x) { return a + x.length; }, 0);
    var E = hdr(22); E.setUint32(0, 0x06054b50, true); E.setUint16(8, files.length, true); E.setUint16(10, files.length, true); E.setUint32(12, csize, true); E.setUint32(16, off, true);
    return new Blob(parts.concat(central, [new Uint8Array(E.buffer)]), { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  function xesc(v) { return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function colName(i) { var s = ''; i++; while (i) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; }
  /* cells: string, or {v:number, s:style}, or {t:string, s:style}. Styles: 1 bold, 2 hours, 3 bold hours, 4 euro, 5 bold euro, 6 title, 7 header */
  function sheetXml(rows, widths, freeze) {
    var x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
    if (freeze) x += '<sheetViews><sheetView workbookViewId="0"><pane ySplit="' + freeze + '" topLeftCell="A' + (freeze + 1) + '" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>';
    x += '<cols>' + widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>';
    rows.forEach(function (r, ri) {
      x += '<row r="' + (ri + 1) + '">';
      r.forEach(function (c, ci) {
        if (c === '' || c === null || c === undefined) return;
        var ref = colName(ci) + (ri + 1);
        if (typeof c === 'object' && typeof c.v === 'number') x += '<c r="' + ref + '"' + (c.s ? ' s="' + c.s + '"' : '') + '><v>' + c.v + '</v></c>';
        else { var t = typeof c === 'object' ? c.t : c, st = typeof c === 'object' ? c.s : 0; x += '<c r="' + ref + '" t="inlineStr"' + (st ? ' s="' + st + '"' : '') + '><is><t xml:space="preserve">' + xesc(t) + '</t></is></c>'; }
      });
      x += '</row>';
    });
    return x + '</sheetData></worksheet>';
  }
  function reportXlsx() {
    var rp = reportData(ui.wid), m = rp.money;
    var H = function (mins, s) { return { v: Math.round(mins) / 1440, s: s || 2 }; }, E = function (v, s) { return { v: Math.round(v * 100) / 100, s: s || 4 }; };
    var head = ['Employee', 'Position'].concat(rp.dayLabels, ['Days worked', 'Total hours', 'Overtime']); if (m) head.push('Hourly rate', 'Total pay', 'Bank', 'Cash');
    var A = [[{ t: rp.company + (rp.branch ? ' · ' + rp.branch : ''), s: 6 }], [{ t: 'Weekly report · ' + rp.label, s: 1 }], ['Made ' + rp.made + (rp.breakMin ? ' · hours are after a ' + rp.breakMin + '-minute break per shift' : '')], [], head.map(function (h) { return { t: h, s: 7 }; })];
    rp.rows.forEach(function (r) {
      var row = [r.name + (r.leave ? ' (on leave)' : ''), r.position].concat(r.days.map(function (x) { return x ? H(x) : ''; }), [{ v: r.daysN }, H(r.mins), r.otMin ? H(r.otMin) : '']);
      if (m) row.push(r.rate ? E(r.rate) : '', E(r.total), E(r.bank), E(r.cash));
      A.push(row);
    });
    var tot = [{ t: 'All', s: 1 }, ''].concat(rp.T.days.map(function (x) { return H(x, 3); }), ['', H(rp.T.mins, 3), H(rp.T.otMin, 3)]);
    if (m) tot.push('', E(rp.T.total, 5), E(rp.T.bank, 5), E(rp.T.cash, 5));
    A.push(tot);
    var Bs = [[{ t: 'Every shift · ' + rp.label, s: 6 }], [], ['Date', 'Day', 'Employee', 'In', 'Out', 'Hours'].map(function (h) { return { t: h, s: 7 }; })];
    rp.shifts.forEach(function (s) { Bs.push([s.date, s.day, s.name, s.in, s.out, H(s.mins)]); });
    var wA = [24, 16].concat(rp.dayLabels.map(function () { return 9; }), [12, 12, 11]); if (m) wA.push(12, 12, 12, 12);
    var styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="2"><numFmt numFmtId="164" formatCode="[h]:mm"/><numFmt numFmtId="165" formatCode="&quot;€&quot;#,##0.00"/></numFmts>' +
      '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF0E1A2E"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0E1A2E"/></patternFill></fill></fills>' +
      '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="8">' +
      '<xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/>' +
      '<xf numFmtId="165" applyNumberFormat="1"/><xf numFmtId="165" fontId="1" applyNumberFormat="1" applyFont="1"/><xf fontId="2" applyFont="1"/><xf fontId="3" fillId="2" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    var files = [
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Summary" sheetId="1" r:id="rId1"/><sheet name="Shifts" sheetId="2" r:id="rId2"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', styles],
      ['xl/worksheets/sheet1.xml', sheetXml(A, wA, 5)],
      ['xl/worksheets/sheet2.xml', sheetXml(Bs, [12, 14, 24, 8, 8, 9], 3)]
    ];
    savePdf(zipStore(files), reportName(rp, 'xlsx'));
  }


  /* ---------- hours an employee says were different ---------- */
  function sidOfKey(k) { var f = ''; Object.keys(state.staff).forEach(function (sid) { if (!f && phoneKey(state.staff[sid].phone) === k) f = sid; }); return f; }
  function fixesSet(list) {
    var sig = JSON.stringify(list || []);
    if (sig === netRun.fixSig) return;
    netRun.fixSig = sig; netRun.fixes = list || []; fixesShow();
  }
  function fixesHTML() {
    var l = (netRun.fixes || []).filter(function (f) { var sid = sidOfKey(f.k); return !sid || inBranch(state.staff[sid]); });
    if (!fbOn() || !l.length) return '';
    return '<section class="card fixcard" id="fixbar"><h2 class="sec-title" style="margin:0">' + (l.length === 1 ? '1 person says their hours were different' : l.length + ' people say their hours were different') + '</h2>' + l.map(function (f) {
      var sid = sidOfKey(f.k), w = state.weeks[mondayOf(f.d)] || { shifts: [] }, d = parse(f.d);
      var now = (w.shifts || []).filter(function (x) { return x.sid === sid && x.date === f.d; }).map(function (x) { return x.in + '–' + (x.out || '…'); }).join(', ');
      return '<div class="fixrow" data-fix="' + esc(f.id) + '"><div><strong>' + esc(sid ? state.staff[sid].name : f.name) + '</strong> <span class="hint">' + esc(fDay.format(d) + ' ' + fShort.format(d)) + '</span></div>' +
        '<div class="fixcmp"><span><small>They say</small><b>' + esc(f.i + '–' + f.o) + '</b></span><span><small>Recorded</small><b>' + esc(now || 'Nothing') + '</b></span></div>' +
        (f.note ? '<p class="fixnote">“' + esc(f.note) + '”</p>' : '') +
        '<div class="fixbtns">' + (sid ? '<button class="btn primary" data-act="fix-use">Use their hours</button>' : '') + '<button class="btn" data-act="fix-keep">' + (sid ? 'Keep as recorded' : 'Dismiss') + '</button></div></div>';
    }).join('') + '</section>';
  }
  function fixesShow() {
    var el = document.getElementById('fixbar'), html = (ui.tab === 'today' || ui.tab === 'week') && !needAuth() && !ui.slip ? fixesHTML() : '';
    if (el && !html) { el.remove(); return; }
    if (!html) return;
    if (el) el.outerHTML = html; else app.insertAdjacentHTML('afterbegin', html);
  }
  function fixAct(act, b) {
    var row = b.closest('[data-fix]'), id = row && row.getAttribute('data-fix'), f = (netRun.fixes || []).filter(function (x) { return x.id === id; })[0];
    if (!f) return;
    var used = act === 'fix-use';
    if (used) {
      var sid = sidOfKey(f.k); if (!sid) return;
      var wid = mondayOf(f.d), w = ensureWeek(wid);
      w.shifts = w.shifts.filter(function (x) { return !(x.sid === sid && x.date === f.d); });
      w.shifts.push({ id: uid('x'), sid: sid, date: f.d, in: f.i, out: f.o });
      queueSave('weeks', wid, 0);
    }
    netRun.fixes = netRun.fixes.filter(function (x) { return x.id !== id; }); netRun.fixSig = '';
    render();
    toast(used ? 'Changed to ' + f.i + '–' + f.o + '. They get a notification.' : 'Kept as recorded. They get a notification.');
    netApi('POST', 'fix-done', { id: id, used: used }).then(function (r) { if (r && r.fixes) fixesSet(r.fixes); }, function () {});
  }

  /* ---------- staff editor: paid by the hour or a weekly salary ---------- */
  function payTypeHTML(s) {
    var sal = s.payType === 'salary';
    return '<label class="field"><span>Paid by</span><select data-f="st-paytype"><option value="hour"' + (sal ? '' : ' selected') + '>The hour</option><option value="salary"' + (sal ? ' selected' : '') + '>Weekly salary (same every week)</option></select></label>' +
      (sal ? '<label class="field"><span>Salary per week (€)</span><input class="num" type="number" inputmode="decimal" step="0.01" min="0" data-f="st-salary" placeholder="0.00" value="' + (num(s.salary) ? num(s.salary) : '') + '"></label><p class="hint full">Hours you record for them still show on the rota, but their pay is the salary, with no overtime.</p>' : '');
  }
  function salarySnap(sid) {
    /* This week and later weeks already started take the new pay type; past weeks keep what they were paid. */
    var s = state.staff[sid], from = mondayOf(todayISO());
    Object.keys(state.weeks).forEach(function (wid) {
      var sn = wid >= from && state.weeks[wid].snap && state.weeks[wid].snap[sid]; if (!sn) return;
      if (s.payType === 'salary') sn.salary = num(s.salary); else delete sn.salary;
      queueSave('weeks', wid, 300);
    });
  }

  function enhance() {
    enhanceStaff();
    if (ui.tab === 'today') { var sc = startHTML(); if (sc) app.insertAdjacentHTML('afterbegin', sc); }
    if (ui.tab === 'month' && !isSup()) app.insertAdjacentHTML('beforeend', monthExportHTML());
    fixesShow();
    if (!isSup()) Array.prototype.forEach.call(app.querySelectorAll('.staffrow[data-sid] [data-f="st-rate"]'), function (el) {
      var row = el.closest('.staffrow'), s = state.staff[row.getAttribute('data-sid')], lab = el.closest('label'); if (!s || !lab) return;
      lab.insertAdjacentHTML('beforebegin', payTypeHTML(s)); if (s.payType === 'salary') lab.hidden = true;
    });
    if (ui.tab === 'week' && !ui.slip) { var tl = app.querySelector('.tiles'); if (tl) tl.insertAdjacentHTML('afterend', reportHTML()); }
  }
  function enhanceAct(act, b) {
    if (act === 'staff-toggle') { var sid = cardSid(b); ui.staffOpen = ui.staffOpen || {}; ui.staffOpen[sid] = !ui.staffOpen[sid]; var row = b.closest('.staffrow'); row.classList.toggle('collapsed', !ui.staffOpen[sid]); b.setAttribute('aria-expanded', String(!!ui.staffOpen[sid])); return true; }
    if (act === 'start-hide') { setSetting('startDone', true); var c = document.getElementById('startcard'); if (c) c.remove(); return true; }
    if (act === 'month-csv') { monthCsv(); return true; }
    if (act === 'report-pdf') { reportPdfSave(b); return true; }
    if (act === 'fix-use' || act === 'fix-keep') { fixAct(act, b); return true; }
    if (act === 'report-xlsx') { reportXlsx(); return true; }
    return false;
  }
