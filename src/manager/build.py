"""Turn the published artifact page into the standalone, installable app."""
import os
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
P = lambda n: os.path.join(HERE, n)
OUT = os.path.join(ROOT, 'site', 'manager', 'index.html')
src = open(P('weekly-staff-pay.html'), encoding='utf-8').read()
s = src


def rep(old, new):
    global s
    n = s.count(old)
    assert n == 1, (n, old[:90])
    s = s.replace(old, new)


# ---- document head (the artifact skeleton is not there off-platform)
i = s.index('<style>')
head = r'''<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#0E1A2E" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0C121D" media="(prefers-color-scheme: dark)">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="My Shifts">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="icon" type="image/png" href="icon-192.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap">
<title>My Shifts Manager</title>
<style>
html { -webkit-text-size-adjust: 100%; padding-top: env(safe-area-inset-top, 0px); padding-bottom: env(safe-area-inset-bottom, 0px); }
body { margin: 0; }
[hidden] { display: none !important; }
img { max-width: 100%; }'''
s = head + s[i + len('<style>'):]
rep('</style>', open(P('premium.css'), encoding='utf-8').read() + '</style>\n</head>\n<body>')
s = s.rstrip() + '\n</body>\n</html>\n'

# ---- tabs: add Backup
rep('.tabs { display: grid; grid-template-columns: repeat(4, 1fr);', '.tabs { display: grid; grid-template-columns: repeat(3, 1fr);')
rep('padding: 8px 6px; border-radius: 8px; font-weight: 600; font-size: 14px;',
    'padding: 8px 2px; border-radius: 8px; font-weight: 600; font-size: 13px;')
rep('id="tab-month">Month</button>',
    'id="tab-month">Month</button>\n      <button class="tab" role="tab" data-act="tab" data-tab="slips" id="tab-slips">Payslips</button>\n      <button class="tab" role="tab" data-act="tab" data-tab="backup" id="tab-backup">Backup</button>')
rep("['today', 'week', 'staff', 'month'].forEach(function (t) {",
    "['today', 'week', 'staff', 'month', 'slips', 'backup'].forEach(function (t) {")
rep("ui.tab === 'staff' ? staffHTML() : monthHTML();",
    "ui.tab === 'staff' ? staffHTML() : ui.tab === 'backup' ? settingsHTML() : ui.tab === 'slips' ? slipsTabHTML() : monthHTML();")

# ---- tab icons for the bottom app bar
TAB_ICONS = {
 'today': '<path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="8.5"/>',
 'week': '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/>',
 'staff': '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3.2 2.9-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="16.8" cy="9.2" r="2.5"/><path d="M15.6 14.3c2.3.1 4.2 1.7 4.9 4.7"/>',
 'month': '<path d="M5 20V11M10 20V5M15 20v-6M20 20V9"/>',
 'slips': '<path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/>',
 'backup': '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'}
def tabsvg(k): return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + TAB_ICONS[k] + '</svg>'
def cut_tt(a, b, new):
    global s
    i = s.index(a); j = s.index(b, i)
    s = s[:i] + new + s[j:]
# ---- weekly timetable: days as rows, people as columns
cut_tt('  function ttBody(wid, rows) {', '  function timetableHTML(wid, rows) {', open(P('tt_rows.js'), encoding='utf-8').read())
rep('Hours worked each day with in and out times. Scroll sideways to see the whole week.', 'Hours each person worked, day by day, with in and out times. Scroll sideways to see everyone.')
rep('<table class="tt" id="tt">', '<table class="tt" id="tt" style="min-width:\' + (96 + (rows.length + 1) * 92) + \'px">')
# ---- css
rep('input[type="text"], input[type="number"], input[type="date"], input[type="time"], select {',
    'input[type="text"], input[type="number"], input[type="date"], input[type="time"], input[type="email"], input[type="password"], input[type="tel"], select {')
rep('/* toast */', '''.nudge { display: grid; grid-template-columns: 1fr auto; gap: 12px; align-items: center; background: var(--accent-soft); border-color: transparent; }
.nudge p { margin-top: 2px; }
input[type="file"] { font-size: 14px; width: 100%; min-width: 0; }
input[type="time"], input[type="date"] { -webkit-appearance: none; appearance: none; display: block; min-width: 0; max-width: 100%; }
input[type="time"]::-webkit-date-and-time-value, input[type="date"]::-webkit-date-and-time-value { text-align: center; }
.staffrow .fields .coderow { grid-column: 1 / -1; display: grid; gap: 8px; background: var(--surface-2); border-radius: 8px; padding: 10px; }
.coderow .cl { display: block; font-size: 12px; font-weight: 600; color: var(--ink-2); }
.coderow .cv { font-size: 17px; letter-spacing: .04em; word-break: break-all; }
.coderow .cbtns { display: flex; gap: 8px; flex-wrap: wrap; }
.coderow .cbtns .btn { flex: 1 1 120px; }
.hint.seen:empty { display: none; }
.branchbar select { font-weight: 600; }
/* six tabs and the branch picker are too tall to pin to the top of a phone */
.top { position: static; }
.authcard { display: grid; gap: 12px; margin-top: 8px; }
.authh { font-size: 20px; margin: 0; }
.authlinks { display: grid; gap: 8px; }
details > summary.btn { list-style: none; text-align: center; }
details > summary.btn::-webkit-details-marker { display: none; }
.slitem { display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: center; padding: 10px 0; border-top: 1px solid var(--line); }
.slitem:first-child { border-top: 0; padding-top: 0; }
.slitem strong { display: block; }
.field small.hint { font-weight: 400; }
.fields2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.slrow { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding: 10px 0; border-top: 1px solid var(--line); }
.slrow:first-of-type { border-top: 0; padding-top: 0; }
.slrow .btn { grid-column: 1 / -1; }
.slip { display: grid; gap: 8px; }
.slip h3 { font-size: 17px; margin: 0; }
.slip h4 { font-size: 12px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--ink-2); margin: 8px 0 0; }
.slip table { width: 100%; border-collapse: collapse; font-size: 14px; }
.slk th { text-align: left; font-weight: 500; color: var(--ink-2); padding: 4px 8px 4px 0; width: 50%; }
.slk td { text-align: right; font-variant-numeric: tabular-nums; padding: 4px 0; font-weight: 600; word-break: break-word; }
.slk tr + tr th, .slk tr + tr td { border-top: 1px solid var(--line); }
.slscroll { overflow-x: auto; }
.slt th { text-align: left; font-size: 12px; color: var(--ink-2); padding: 4px 6px; border-bottom: 1px solid var(--line); }
.slt td { padding: 5px 6px; border-bottom: 1px solid var(--line); }
.slt .n { text-align: right; font-variant-numeric: tabular-nums; }
.brrow { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: end; }
.hint.seen.wait { color: var(--bad); font-weight: 600; }
.hint.seen.ok { color: var(--good); font-weight: 600; }

/* toast */''')

# ---- storage wording
rep("'Saved on this device only'", "'Saved'")

# ---- staff codes UI
rep("(mode === 'cloud' ? codeField(s) : '')", "codeRow(s, id)")
rep("    if (mode === 'cloud') h += staffAccessHTML();", "")

# ---- shared records: note every local change; apply the supervisor's limits after each render
rep("    p.timer = setTimeout(function () { flush(kind, id); }, delay || 0);\n    scheduleSync();",
    "    p.timer = setTimeout(function () { flush(kind, id); }, delay || 0);\n    markDirty(kind, id); scheduleSync();")
rep("  function render() {", "  function render() { var tb = document.getElementById('tabs'), bb = document.getElementById('branchbar'), h1 = document.querySelector('.bar h1'); if (h1) h1.textContent = netCfg().company || 'My Shifts'; if (needAuth()) { if (tb) tb.hidden = true; if (bb) { bb.hidden = true; bb.setAttribute('data-off', '1'); } app.innerHTML = authHTML(); return; } if (bb) bb.removeAttribute('data-off'); renderCore(); if (ui.slip && ui.tab === 'slips' && !isSup() && state.staff[ui.slip.sid]) app.innerHTML = slipHTML(); else { ui.slip = null; } enhance(); pendingShow(); applyRole(); branchBar(); }\n  function renderCore() {")

# salaried staff: a fixed weekly amount instead of hours x rate
rep("      var total = round2(regPay + otPay);",
    "      var sal = sn ? (typeof sn.salary === 'number' ? sn.salary : null) : (live && live.payType === 'salary' && wid >= mondayOf(todayISO()) ? num(live.salary) : null);\n      var total = round2(regPay + otPay);\n      if (sal !== null) { otMin = 0; otPay = 0; regPay = round2(sal); total = regPay; }")
rep("        rate: rate, mins: mins, otMin: otMin,", "        salaried: sal !== null, rate: rate, mins: mins, otMin: otMin,")
rep("""      '<label class="field rate"><span>€ per hour</span><input class="num" type="number" inputmode="decimal" step="0.01" min="0" data-f="rate" value="' + r.rate.toFixed(2) + '"></label></div>' +""",
    """      (r.salaried ? '<div class="field rate salary"><span>Weekly salary</span><b class="num">' + eur(r.regPay) + '</b></div></div>' : '<label class="field rate"><span>€ per hour</span><input class="num" type="number" inputmode="decimal" step="0.01" min="0" data-f="rate" value="' + r.rate.toFixed(2) + '"></label></div>') +""")
rep("""      '<div><dt>Regular pay</dt><dd data-o="reg">' + eur(r.regPay) + '</dd></div>' +""",
    """      '<div><dt>' + (r.salaried ? 'Salary' : 'Regular pay') + '</dt><dd data-o="reg">' + eur(r.regPay) + '</dd></div>' +""")
rep("      c.querySelector('[data-o=\"norate\"]').hidden = !(r.rate === 0 && r.mins > 0);", "      c.querySelector('[data-o=\"norate\"]').hidden = !(r.rate === 0 && r.mins > 0 && !r.salaried);")
rep("""<p class="warn" data-o="norate"' + (r.rate === 0 && r.mins > 0 ? '' : ' hidden')""", """<p class="warn" data-o="norate"' + (r.rate === 0 && r.mins > 0 && !r.salaried ? '' : ' hidden')""")


# month totals: a weekly salary is spread over the days of that week, with or without hours
rep("      rowsFor(wid).forEach(function (r) {\n        if (!r.mins) return;",
    "      rowsFor(wid).forEach(function (r) {\n        if (r.salaried) {\n          var o0 = null;\n          for (var di = 0; di < 7; di++) { if (addDays(wid, di).slice(0, 7) !== ym) continue; o0 = o0 || get(r.sid, wid); o0.total += r.total / 7; o0.bank += r.bank / 7; }\n          shifts.forEach(function (s) { if (s.sid !== r.sid || String(s.date).slice(0, 7) !== ym) return; var m = shiftMin(s, cfg); if (!m) return; var o = get(r.sid, wid); o.mins += m; o.days[s.date] = 1; });\n          return;\n        }\n        if (!r.mins) return;")


# staff app: each shift carries its hours (after the break), and the schedule reaches back to the start of the month
rep("    var from = addDays(todayISO(), -14), shifts = [], off = [];",
    "    var from = addDays(todayISO(), -14), ms = todayISO().slice(0, 8) + '01', shifts = [], off = []; if (ms < from) from = ms;")
rep("if (x.sid === sid && x.date >= from && x.in) shifts.push({ d: x.date, i: x.in, o: x.out || '' }); });",
    "if (x.sid === sid && x.date >= from && x.in) shifts.push({ d: x.date, i: x.in, o: x.out || '', m: x.out ? shiftMin(x, cfgOf(wid)) : 0 }); });")

rep('<h2 class="sec-title">Sign in</h2>', '<h2 class="sec-title">Add shifts</h2>')
# branches + long leave
rep("  var state = { staff: {}, weeks: {} };", "  var state = { staff: {}, weeks: {}, branches: {}, settings: {} };")
rep("state.staff = o.staff || {}; state.weeks = o.weeks || {}; } } catch (e) { memOnly = true; } }", "state.staff = o.staff || {}; state.weeks = o.weeks || {}; state.branches = o.branches || {}; state.settings = o.settings || {}; } } catch (e) { memOnly = true; } }")
rep("    return Object.keys(state.staff).map(function (id) { return [id, state.staff[id]]; }).sort(function (a, b) {",
    "    return Object.keys(state.staff).map(function (id) { return [id, state.staff[id]]; }).filter(function (e) { return inBranch(e[1]); }).sort(function (a, b) {")
rep("    Object.keys(used).forEach(function (sid) { if (!seen[sid]) { ids.push(sid); seen[sid] = 1; } });",
    "    Object.keys(used).forEach(function (sid) { if (!seen[sid] && inBranchSid(sid, snap[sid])) { ids.push(sid); seen[sid] = 1; } });\n    ids = ids.filter(function (sid) { var l = state.staff[sid]; return !(l && !used[sid] && leaveAllWeek(l, wid)); });")
rep("rate: num(s.rate), bank: num(s.bank) }; }\n    });\n    return w;", "rate: num(s.rate), bank: num(s.bank), branch: branchOfStaff(s) }; if (s.payType === 'salary') w.snap[sid].salary = num(s.salary); }\n    });\n    return w;")
rep("staff = sortedStaff(), cfg = cfgOf(wid), isToday = date === todayISO();", "staff = sortedStaff().filter(function (e) { return !onLeave(e[1], date); }), cfg = cfgOf(wid), isToday = date === todayISO();")
rep("      sortedStaff().forEach(function (e) { if (!findShift(dayWid(), e[0], ui.day)", "      sortedStaff().filter(function (e) { return !onLeave(e[1], ui.day); }).forEach(function (e) { if (!findShift(dayWid(), e[0], ui.day)")
rep("    return { name: state.staff[sid].name, shifts: shifts, off: off };", "    return { name: state.staff[sid].name, shifts: shifts, off: off, leave: onLeave(state.staff[sid], todayISO()) };")
rep("rate: num(n.rate), bank: num(n.bank), order: order + 1 };", "rate: num(n.rate), bank: num(n.bank), order: order + 1, branch: curBranch() || firstBranch() };")
rep("    var shifts = (w.shifts || []).slice().sort(function (a, b) {", "    var shifts = (w.shifts || []).filter(function (x) { return inBranchSid(x.sid, (w.snap || {})[x.sid]); }).sort(function (a, b) {")
rep("    var isThis = wid === mondayOf(todayISO()), staff = sortedStaff();", "    var isThis = wid === mondayOf(todayISO()), staff = sortedStaff().filter(function (e) { return !leaveAllWeek(e[1], wid); });")
rep("    </nav>", "    </nav>\n    <div id=\"branchbar\" class=\"branchbar\" hidden></div>")

# ---- reminder card + restore shortcut on Today
rep('''    var h = '<section class="card"><div class="weeknav">' +
      '<button class="icon" data-act="d-prev"''',
    '''    var h = nudgeHTML() + '<section class="card"><div class="weeknav">' +
      '<button class="icon" data-act="d-prev"''')
rep('''<p>Add your employees first, then record their hours here every day.</p><button class="btn primary" data-act="tab" data-tab="staff">Add staff</button>''',
    '''<p>Add your employees first, then record their hours here every day.</p><button class="btn primary" data-act="tab" data-tab="staff">Add staff</button><button class="btn" data-act="tab" data-tab="backup">Restore a backup</button>''')

# ---- events
rep("    else if (act === 'add-shift') addShift();",
    """    else if (/^(code|fb|sup|br|leave|slip|auth|team|acct|staff|start|month|report|fix)-/.test(act)) fbAct(act, b);
    else if (act === 'bk-email') backupEmail();
    else if (act === 'bk-save') { if (downloadBackup()) { markBackup(); ui.bkMsg = 'Backup file saved to your phone.'; ui.bkErr = false; } else { ui.bkMsg = 'Could not create the backup file.'; ui.bkErr = true; } render(); }
    else if (act === 'bk-restore-yes') restoreApply();
    else if (act === 'bk-restore-no') { ui.restore = null; render(); }
    else if (act === 'add-shift') addShift();""")
rep("    else if (f === 'f-sid') ui.form.sid = t.value;",
    "    else if (f === 'bk-file') readBackupFile(t);\n    else if (fbInput(f, t)) { }\n    else if (f === 'f-sid') ui.form.sid = t.value;")
rep("    else if (f === 'ns-bank') ui.newStaff.bank = t.value;",
    "    else if (f === 'ns-bank') ui.newStaff.bank = t.value;\n    else if (f === 'bk-email') setSetting('email', t.value.trim());")

# ---- staff codes + publishing to the staff app (replaces the artifact's cloud-only versions)
def cut(a, b, new):
    global s
    i = s.index(a); j = s.index(b, i)
    s = s[:i] + new + s[j:]

cut('  function genCode() {', '  /* What a worker may see', r"""  var CODE_OK = /^[A-Z2-9]{6}$/;
  function genCode() {
    var used = {}, c, A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    Object.keys(state.staff).forEach(function (k) { if (state.staff[k].code) used[state.staff[k].code] = 1; });
    do {
      var a = new Uint32Array(6); (window.crypto || window.msCrypto).getRandomValues(a);
      c = ''; for (var i = 0; i < 6; i++) c += A[a[i] % A.length];
    } while (used[c]);
    return c;
  }
  /* Every employee gets a random 6-character code. Old numeric codes are replaced. */
  function ensureCodesLocal() {
    var ch = false;
    Object.keys(state.staff).forEach(function (sid) { if (!CODE_OK.test(state.staff[sid].code || '')) { state.staff[sid].code = genCode(); ch = true; } });
    if (ch) localSave();
    return ch;
  }
""")
s = s.replace("function ensureCodes() {", "function ensureCodes_unused() {", 1) if "function ensureCodes() {" in s else s

cut('  function scheduleSync() {', '  function svClose()', open(P('fb_sync.js'), encoding='utf-8').read())

# ---- backup code + standalone start-up (replaces the cloud start-up)
j = s.index('  /* ---------- start ---------- */')
k = s.index('</script>')
backup_js = r'''  /* ---------- backup ---------- */
  var LSS = 'weekly-staff-pay-settings-v1';
  function getSettings() { try { return JSON.parse(localStorage.getItem(LSS) || '{}') || {}; } catch (e) { return {}; } }
  function setSetting(k, v) { var o = getSettings(); o[k] = v; try { localStorage.setItem(LSS, JSON.stringify(o)); } catch (e) {} }
  function hasData() { return Object.keys(state.staff).length > 0 || Object.keys(state.weeks).length > 0; }
  function backupAge() { var t = getSettings().lastBackup; return t ? Math.floor((Date.now() - t) / 86400000) : null; }
  function markBackup() { setSetting('lastBackup', Date.now()); }
  function nudgeHTML() {
    if (!hasData()) return '';
    if (fbOn()) return netCfg().err ? '<section class="card nudge"><div><strong>Online backup has a problem</strong><p class="hint">' + esc(netCfg().err) + '</p></div><button class="btn primary" data-act="tab" data-tab="staff">Open</button></section>' : '';
    return '<section class="card nudge"><div><strong>Automatic backup is off</strong><p class="hint">Turn it on once at the bottom of the Staff tab. Your records are then saved online after every change.</p></div><button class="btn primary" data-act="tab" data-tab="staff">Turn on</button></section>';
    var a = backupAge();
    if (a !== null && a < 7) return '';
    return '<section class="card nudge"><div><strong>' + (a === null ? 'No backup yet' : 'Last backup was ' + a + ' days ago') + '</strong>' +
      '<p class="hint">Email yourself a copy so your records are safe if you lose or change your phone.</p></div>' +
      '<button class="btn primary" data-act="tab" data-tab="backup">Back up</button></section>';
  }
  function backupPayload() { return { app: 'weekly-staff-pay', version: 1, exportedAt: new Date().toISOString(), staff: state.staff, weeks: state.weeks, branches: state.branches || {}, settings: state.settings || {} }; }
  function backupName() { return 'staff-pay-backup-' + todayISO() + '.json'; }
  function summaryText() {
    var ids = Object.keys(state.weeks).filter(function (id) { return (state.weeks[id].shifts || []).length; }).sort().reverse();
    var lines = ['My Shifts backup, ' + todayISO(), ''];
    ids.slice(0, 4).forEach(function (id) {
      var T = totalsOf(rowsFor(id));
      lines.push(fShort.format(parse(id)) + ' – ' + fShort.format(parse(addDays(id, 6))) + ': ' + fmtHM(T.mins) + ' h, ' + eur(T.total) + ' (bank ' + eur(T.bank) + ', cash ' + eur(T.cash) + ')');
    });
    if (ids.length) {
      lines.push('', 'Latest week by employee:');
      rowsFor(ids[0]).forEach(function (r) { if (r.mins || r.total) lines.push(r.name + ': ' + fmtHM(r.mins) + ' h, ' + eur(r.total) + ' (bank ' + eur(r.bank) + ', cash ' + eur(r.cash) + ')'); });
    }
    lines.push('', 'The attached file restores everything: Backup tab, Restore from a backup file.');
    return lines.join('\n');
  }
  function downloadBackup() {
    try {
      var blob = new Blob([JSON.stringify(backupPayload(), null, 1)], { type: 'application/json' });
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = backupName(); document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      return true;
    } catch (e) { return false; }
  }
  function backupEmail() {
    var email = (getSettings().email || '').trim(), text = summaryText(), files = null, types = ['application/json', 'text/plain'];
    try {
      if (navigator.share && navigator.canShare) {
        for (var i = 0; i < types.length && !files; i++) {
          var f = new File([JSON.stringify(backupPayload(), null, 1)], backupName(), { type: types[i] });
          if (navigator.canShare({ files: [f] })) files = [f];
        }
      }
    } catch (e) { files = null; }
    if (files) {
      navigator.share({ files: files, title: 'Staff pay backup ' + todayISO(), text: text }).then(function () {
        markBackup(); ui.bkMsg = 'Backup shared. If you chose Mail, send it to ' + (email || 'yourself') + '.'; ui.bkErr = false; render();
      }, function (err) {
        if (err && err.name === 'AbortError') { ui.bkMsg = 'Cancelled. Nothing was sent.'; ui.bkErr = false; }
        else { ui.bkMsg = 'Could not open the share sheet. Use “Save backup file” instead.'; ui.bkErr = true; }
        render();
      });
      return;
    }
    var saved = downloadBackup();
    if (saved) markBackup();
    ui.bkMsg = saved ? 'Backup file saved. Your mail app should open: attach the saved file and send.' : 'Could not create the backup file.';
    ui.bkErr = !saved; render();
    if (saved) {
      var href = 'mailto:' + encodeURIComponent(email).replace(/%40/g, '@') + '?subject=' + encodeURIComponent('Staff pay backup ' + todayISO()) +
        '&body=' + encodeURIComponent(text + '\n\n(Attach the saved file ' + backupName() + ')');
      setTimeout(function () { location.href = href; }, 400);
    }
  }
  function readBackupFile(input) {
    var f = input.files && input.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var o = JSON.parse(String(rd.result));
        if (!o || o.app !== 'weekly-staff-pay' || typeof o.staff !== 'object' || typeof o.weeks !== 'object') throw new Error('bad file');
        ui.restore = { data: o, name: f.name, staffN: Object.keys(o.staff).length, weekN: Object.keys(o.weeks).length };
        ui.bkMsg = ''; ui.bkErr = false;
      } catch (e) { ui.restore = null; ui.bkMsg = 'That file is not a My Shifts backup.'; ui.bkErr = true; }
      render();
    };
    rd.onerror = function () { ui.bkMsg = 'Could not read that file.'; ui.bkErr = true; render(); };
    rd.readAsText(f);
  }
  function restoreApply() {
    var r = ui.restore; if (!r) return;
    Object.keys(pending).forEach(function (k) { clearTimeout(pending[k].timer); delete pending[k]; });
    state.staff = r.data.staff || {}; state.weeks = r.data.weeks || {}; state.branches = r.data.branches || {}; state.settings = r.data.settings || {}; ensureBranches(); ensureCodesLocal();
    var ok = localSave(); scheduleSync(); ui.restore = null; ui.confirmRm = null;
    ui.bkMsg = ok ? 'Restored ' + Object.keys(state.staff).length + ' employees and ' + Object.keys(state.weeks).length + ' weeks.' : 'Restored, but this device could not save it.';
    ui.bkErr = !ok; setStatus(ok ? 'saved' : 'error'); render();
  }
  function backupHTML() {
    var S = getSettings(), a = backupAge();
    var last = S.lastBackup ? new Date(S.lastBackup).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + (a === 0 ? ' (today)' : ' (' + a + ' days ago)') : 'Never';
    var h = '<section class="card"><h2 class="sec-title">Email backup</h2><div class="addform">' +
      '<label class="field"><span>Your email</span><input type="email" id="bk-email" data-f="bk-email" inputmode="email" autocomplete="email" placeholder="name@example.com" value="' + esc(S.email || '') + '"></label>' +
      '<p class="hint">Last backup: <strong>' + esc(last) + '</strong></p>' +
      '<button class="btn primary" data-act="bk-email">Email me a backup</button>' +
      '<p class="hint">Opens your phone’s share sheet with the backup file attached. Pick Mail and send it to yourself. Do this at the end of each week.</p>' +
      '<p class="msg' + (ui.bkErr ? ' err' : '') + '" role="status">' + esc(ui.bkMsg || '') + '</p></div></section>';
    h += '<section class="card"><h2 class="sec-title">Save or restore</h2><div class="addform">' +
      '<button class="btn" data-act="bk-save">Save backup file to this phone</button>' +
      '<label class="field"><span>Restore from a backup file</span><input type="file" id="bk-file" data-f="bk-file" accept=".json,application/json,text/plain"></label>';
    if (ui.restore) {
      h += '<div class="card" style="background:var(--surface-2)"><p><strong>' + esc(ui.restore.name) + '</strong></p>' +
        '<p class="hint">Contains ' + ui.restore.staffN + ' employees and ' + ui.restore.weekN + ' weeks. Restoring replaces everything on this phone.</p>' +
        '<div style="display:flex;gap:8px;margin-top:10px"><button class="btn primary" style="flex:1" data-act="bk-restore-yes">Replace my data</button><button class="btn" style="flex:1" data-act="bk-restore-no">Cancel</button></div></div>';
    }
    h += '</div></section>' +
      '<p class="hint">Your records live on this phone. Keep the app on your home screen and back up regularly. If you clear the browser’s website data or delete the app, the records are gone unless you have a backup.</p>';
    return h;
  }

  /* ---------- start ---------- */
  mode = 'local'; localLoad(); ensureBranches(); ensureCodesLocal(); render(); setStatus('local');
  var netWake = function () { if (fbOn()) { netPoll().then(function () { return runSync(false); }); netStatus(); } };
  netWake();
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') netWake(); });
  setInterval(function () { if (document.visibilityState === 'visible' && fbOn()) netPoll(); }, 20000);
  setInterval(function () { if (document.visibilityState === 'visible' && fbOn()) netStatus(); }, 60000);
  if (navigator.storage && navigator.storage.persist) { navigator.storage.persist().catch(function () {}); }
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) { navigator.serviceWorker.register('sw.js').catch(function () {}); }
})();
'''
s = s[:j] + backup_js + s[k:]

open(OUT, 'w', encoding='utf-8').write(s)
print('built', len(s), 'bytes')

# ---- bottom app bar: icon above each label
for k, label, shown in [('today','Today','Today'),('week','Week','Week'),('staff','Staff','Staff'),('month','Month','Month'),('slips','Payslips','Payslips'),('backup','Backup','Settings')]:
    old = 'id="tab-' + k + '">' + label + '</button>'
    assert old in s, old
    s = s.replace(old, 'id="tab-' + k + '">' + tabsvg(k) + '<span>' + shown + '</span></button>')
open(OUT, 'w', encoding='utf-8').write(s)
