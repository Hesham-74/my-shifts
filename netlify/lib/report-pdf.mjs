// The weekly report as an A4 landscape PDF: totals, one row per person with hours for each day, then every shift.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

const NAVY = rgb(0.055, 0.102, 0.18), BRASS = rgb(0.725, 0.541, 0.2), INK = rgb(0.063, 0.094, 0.157);
const MUTED = rgb(0.37, 0.4, 0.45), LINE = rgb(0.88, 0.87, 0.84), PAPER = rgb(0.965, 0.957, 0.937), WHITE = rgb(1, 1, 1);
const W = 841.89, H = 595.28, M = 32;

const n = (v) => (typeof v === 'number' && isFinite(v) ? v : Number(v) || 0);
const hm = (m) => { m = Math.round(n(m)); return m ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : '-'; };
const eur = (v) => '€' + n(v).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const str = (v, max) => String(v === undefined || v === null ? '' : v).slice(0, max || 80);

// Keep the report to what the browser sent, in the shape the PDF expects.
export function cleanReport(b, money) {
  const r = b && typeof b === 'object' ? b : {};
  const rows = (Array.isArray(r.rows) ? r.rows : []).slice(0, 400).map((x) => ({
    name: str(x.name), position: str(x.position, 40), days: (Array.isArray(x.days) ? x.days : []).slice(0, 7).map(n),
    daysN: n(x.daysN), mins: n(x.mins), otMin: n(x.otMin), leave: !!x.leave, off: n(x.off),
    rate: money ? n(x.rate) : 0, total: money ? n(x.total) : 0, bank: money ? n(x.bank) : 0, cash: money ? n(x.cash) : 0
  }));
  const shifts = (Array.isArray(r.shifts) ? r.shifts : []).slice(0, 3000).map((s) => ({ day: str(s.day, 20), name: str(s.name), in: str(s.in, 5), out: str(s.out, 5), mins: n(s.mins) }));
  const T = r.T || {};
  return {
    company: str(r.company), branch: str(r.branch), label: str(r.label), wid: /^\d{4}-\d{2}-\d{2}$/.test(String(r.wid)) ? r.wid : '',
    dayLabels: (Array.isArray(r.dayLabels) ? r.dayLabels : []).slice(0, 7).map((d) => str(d, 12)), money: !!money, rows, shifts,
    T: { mins: n(T.mins), otMin: n(T.otMin), total: money ? n(T.total) : 0, bank: money ? n(T.bank) : 0, cash: money ? n(T.cash) : 0, days: (Array.isArray(T.days) ? T.days : []).slice(0, 7).map(n), people: n(T.people) },
    breakMin: n(r.breakMin), made: str(r.made, 40)
  };
}

export async function reportPdf(rp) {
  const doc = await PDFDocument.create();
  doc.setTitle('Weekly report ' + rp.label); doc.setAuthor(rp.company || 'My Shifts'); doc.setCreator('My Shifts');
  const R = await doc.embedFont(StandardFonts.Helvetica), B = await doc.embedFont(StandardFonts.HelveticaBold);
  const ok = new Set(R.getCharacterSet());
  const safe = (v) => Array.from(String(v === undefined || v === null ? '' : v)).map((c) => (ok.has(c.codePointAt(0)) ? c : c === '’' ? "'" : '?')).join('');
  let page, y, pageNo = 0;
  const text = (s, x, yy, size, font, color, align) => {
    s = safe(s); if (!s) return;
    const w = font.widthOfTextAtSize(s, size);
    page.drawText(s, { x: align === 'right' ? x - w : align === 'center' ? x - w / 2 : x, y: yy, size, font, color: color || INK });
  };
  const fit = (s, font, size, max) => { s = safe(s); while (s.length > 1 && font.widthOfTextAtSize(s, size) > max) s = s.slice(0, -2) + '.'; return s; };
  const line = (yy) => page.drawLine({ start: { x: M, y: yy }, end: { x: W - M, y: yy }, thickness: 0.6, color: LINE });
  const title = [rp.company || 'My Shifts', rp.branch].filter(Boolean).join(' · ');
  const footer = () => {
    text('Weekly report · ' + title + ' · ' + rp.label + (rp.made ? ' · made ' + rp.made : ''), M, 18, 7.5, R, MUTED);
    text('Page ' + pageNo, W - M, 18, 7.5, R, MUTED, 'right');
  };
  const newPage = (small) => {
    if (page) footer();
    page = doc.addPage([W, H]); pageNo++;
    if (small) {
      page.drawRectangle({ x: 0, y: H - 34, width: W, height: 34, color: NAVY });
      text(fit(title, B, 11, 460), M, H - 22, 11, B, WHITE);
      text(rp.label, W - M, H - 22, 10, R, rgb(0.85, 0.82, 0.74), 'right');
      y = H - 60;
    } else {
      page.drawRectangle({ x: 0, y: H - 78, width: W, height: 78, color: NAVY });
      page.drawRectangle({ x: M, y: H - 56, width: 28, height: 28, color: BRASS });
      text((safe(rp.company || 'M').trim().charAt(0) || 'M').toUpperCase(), M + 14, H - 49, 16, B, NAVY, 'center');
      text(fit(title, B, 17, 480), M + 40, H - 43, 17, B, WHITE);
      text('WEEKLY REPORT', W - M, H - 37, 10.5, B, BRASS, 'right');
      text(rp.label, W - M, H - 53, 10, R, rgb(0.85, 0.82, 0.74), 'right');
      y = H - 100;
    }
  };
  newPage(false);

  // Totals
  const tiles = [['People', String(rp.T.people)], ['Total hours', hm(rp.T.mins)], ['Overtime', hm(rp.T.otMin)]];
  if (rp.money) tiles.push(['Total pay', eur(rp.T.total)], ['Bank', eur(rp.T.bank)], ['Cash', eur(rp.T.cash)]);
  const tw = (W - 2 * M - (tiles.length - 1) * 8) / tiles.length;
  tiles.forEach((t, i) => {
    const x = M + i * (tw + 8), main = t[0] === 'Total pay';
    page.drawRectangle({ x, y: y - 46, width: tw, height: 46, color: main ? NAVY : PAPER });
    text(t[0].toUpperCase(), x + 10, y - 16, 7, B, main ? BRASS : MUTED);
    text(t[1], x + 10, y - 36, 14, B, main ? WHITE : INK);
  });
  y -= 66;

  // People table
  const cols = [{ h: 'Employee', w: 100 }, { h: 'Position', w: 62 }];
  rp.dayLabels.forEach((d) => cols.push({ h: d, w: 38, r: 1 }));
  cols.push({ h: 'Days', w: 30, r: 1 }, { h: 'Hours', w: 42, r: 1 }, { h: 'Overtime', w: 46, r: 1 });
  if (rp.money) cols.push({ h: 'Rate', w: 40, r: 1 }, { h: 'Pay', w: 58, r: 1 }, { h: 'Bank', w: 54, r: 1 }, { h: 'Cash', w: 54, r: 1 });
  // Spread the spare width across the name column.
  const used = cols.reduce((a, c) => a + c.w, 0), spare = W - 2 * M - used - 4;
  if (spare > 0) { cols[0].w += Math.round(spare * 0.7); cols[1].w += spare - Math.round(spare * 0.7); }
  let cx = M + 4; cols.forEach((c) => { c.x = cx; cx += c.w; });
  const head = () => {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 18, color: PAPER });
    cols.forEach((c) => text(c.h, c.r ? c.x + c.w - 4 : c.x, y, 7.5, B, MUTED, c.r ? 'right' : 'left'));
    y -= 20;
  };
  const cell = (c, v, font) => text(c.r ? v : fit(v, font || R, 8.5, c.w - 6), c.r ? c.x + c.w - 4 : c.x, y, 8.5, font || R, INK, c.r ? 'right' : 'left');
  const rowVals = (r) => {
    const v = [r.name + (r.leave ? ' (on leave)' : ''), r.position];
    rp.dayLabels.forEach((d, i) => v.push(hm(r.days[i])));
    v.push(String(r.daysN || '-'), hm(r.mins), hm(r.otMin));
    if (rp.money) v.push(r.rate ? eur(r.rate) : '-', eur(r.total), eur(r.bank), eur(r.cash));
    return v;
  };
  text('HOURS AND PAY BY PERSON', M, y, 8.5, B, MUTED); y -= 16;
  head();
  rp.rows.forEach((r) => {
    if (y < 60) { newPage(true); head(); }
    rowVals(r).forEach((v, i) => cell(cols[i], v, i === 0 ? B : R));
    y -= 6; line(y); y -= 12;
  });
  if (!rp.rows.length) { text('Nobody worked this week.', M + 4, y, 9, R, MUTED); y -= 18; }
  if (y < 60) { newPage(true); head(); }
  page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 18, color: NAVY });
  const tv = ['All', ''];
  rp.dayLabels.forEach((d, i) => tv.push(hm(rp.T.days[i])));
  tv.push('', hm(rp.T.mins), hm(rp.T.otMin));
  if (rp.money) tv.push('', eur(rp.T.total), eur(rp.T.bank), eur(rp.T.cash));
  tv.forEach((v, i) => { const c = cols[i]; text(v, c.r ? c.x + c.w - 4 : c.x, y, 8.5, B, WHITE, c.r ? 'right' : 'left'); });
  y -= 30;

  // Every shift
  if (rp.shifts.length) {
    if (y < 110) newPage(true);
    text('EVERY SHIFT' + (rp.breakMin ? ' (hours after a ' + rp.breakMin + '-minute break)' : ''), M, y, 8.5, B, MUTED); y -= 16;
    const sc = [{ h: 'Day', x: M + 4 }, { h: 'Employee', x: M + 110 }, { h: 'In', x: M + 380 }, { h: 'Out', x: M + 440 }, { h: 'Hours', x: M + 540, r: 1 }];
    const sHead = () => { page.drawRectangle({ x: M, y: y - 6, width: 560, height: 18, color: PAPER }); sc.forEach((c) => text(c.h, c.x, y, 7.5, B, MUTED, c.r ? 'right' : 'left')); y -= 20; };
    sHead();
    rp.shifts.forEach((s) => {
      if (y < 50) { newPage(true); sHead(); }
      text(s.day, sc[0].x, y, 8.5, R); text(fit(s.name, R, 8.5, 260), sc[1].x, y, 8.5, R);
      text(s.in || '-', sc[2].x, y, 8.5, R); text(s.out || '-', sc[3].x, y, 8.5, R); text(hm(s.mins), sc[4].x, y, 8.5, B, INK, 'right');
      y -= 5; page.drawLine({ start: { x: M, y }, end: { x: M + 560, y }, thickness: 0.5, color: LINE }); y -= 11;
    });
  }
  footer();
  return Buffer.from(await doc.save());
}

export const reportFileName = (rp) => 'Weekly-report-' + [rp.company || 'My-Shifts', rp.branch, rp.wid].filter(Boolean).join('-').replace(/[^A-Za-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '') + '.pdf';
