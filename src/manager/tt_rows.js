  /* Days go down, people go across: one row per day, one column per employee, totals on the right and at the bottom. */
  function ttBody(wid, rows) {
    var w = state.weeks[wid] || { shifts: [] }, cfg = cfgOf(wid), today = todayISO(), days = [];
    for (var i = 0; i < 7; i++) days.push(addDays(wid, i));
    var h = '<thead><tr><th scope="col">Day</th>' + rows.map(function (r) { return '<th scope="col">' + esc(r.name) + '</th>'; }).join('') + '<th scope="col">Total</th></tr></thead><tbody>';
    var all = 0;
    days.forEach(function (d) {
      var cls = d === today ? ' class="today"' : '', dayM = 0;
      h += '<tr><th scope="row"' + cls + '>' + fDay.format(parse(d)) + ' ' + parse(d).getDate() + '</th>';
      rows.forEach(function (r) {
        var list = (w.shifts || []).filter(function (s) { return s.sid === r.sid && s.date === d; })
          .sort(function (a, b) { return String(a.in).localeCompare(String(b.in)); });
        if (!list.length) { h += '<td' + cls + '>' + (isOff(wid, r.sid, d) ? '<span class="off">Off</span>' : '<span class="none">–</span>') + '</td>'; return; }
        var m = 0; list.forEach(function (s) { m += shiftMin(s, cfg); });
        dayM += m;
        h += '<td' + cls + '><b>' + fmtHM(m) + '</b>' + list.map(function (s) { return '<small>' + esc(s.in) + '–' + esc(s.out || '…') + '</small>'; }).join('') + '</td>';
      });
      all += dayM;
      h += '<td' + cls + '><b>' + (dayM ? fmtHM(dayM) : '–') + '</b></td></tr>';
    });
    return h + '</tbody><tfoot><tr><th scope="row">Total</th>' + rows.map(function (r) { return '<td>' + (r.mins ? fmtHM(r.mins) : '–') + '</td>'; }).join('') + '<td>' + fmtHM(all) + '</td></tr></tfoot>';
  }
