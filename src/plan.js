/* Lumio Booksplit core. Pure functions, no DOM, no network. Browser and Node. */
(function (root) {
  'use strict';

  var MAX_ITEMS = 200, MAX_DAYS = 366, MAX_PAGES = 100000, DAY = 86400000;
  var DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3], t = Date.UTC(y, mo - 1, d), dt = new Date(t);
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
    return t;
  }
  function fmtDate(t) { return new Date(t).toISOString().slice(0, 10); }

  // Line: Title | units [| effort multiplier [| units already done]]
  function parse(text) {
    var items = [], errors = [];
    String(text || '').split(/\r?\n/).forEach(function (raw, i) {
      var ln = i + 1, t = raw.trim();
      if (!t || /^(#|\/\/)/.test(t)) return;
      if (items.length >= MAX_ITEMS) { if (!errors.some(function (e) { return e.limit; })) errors.push({ line: ln, msg: 'More than ' + MAX_ITEMS + ' items. The rest were ignored.', limit: true }); return; }
      var p = t.split('|').map(function (x) { return x.trim(); });
      if (p.length < 2 || p.length > 4) { errors.push({ line: ln, msg: 'Use: Title | pages | effort (optional) | pages already done (optional).' }); return; }
      var title = p[0], pages = Number(p[1]), mult = p[2] === undefined || p[2] === '' ? 1 : Number(p[2]), done = p[3] === undefined || p[3] === '' ? 0 : Number(p[3]);
      if (!title) { errors.push({ line: ln, msg: 'Missing title.' }); return; }
      if (title.length > 120) { errors.push({ line: ln, msg: 'Title is longer than 120 characters.' }); return; }
      if (!/^\d+$/.test(p[1]) || pages < 1 || pages > MAX_PAGES) { errors.push({ line: ln, msg: 'Pages must be a whole number from 1 to ' + MAX_PAGES + '.' }); return; }
      if (!isFinite(mult) || mult < 0.25 || mult > 5) { errors.push({ line: ln, msg: 'Effort must be a number from 0.25 to 5 (1 = normal, 2 = twice as slow per page).' }); return; }
      if (!/^\d*$/.test(p[3] === undefined ? '' : p[3]) || done > pages) { errors.push({ line: ln, msg: 'Pages already done must be a whole number, no larger than the total.' }); return; }
      items.push({ title: title, pages: pages, mult: mult, done: done, line: ln });
    });
    return { items: items, errors: errors };
  }

  // opts: start, end ('YYYY-MM-DD'), offDays [0-6], offDates ['YYYY-MM-DD'], maxEffort (effort units/day, optional)
  function plan(items, opts) {
    opts = opts || {};
    var s = parseDate(opts.start), e = parseDate(opts.end);
    if (s === null) throw new Error('Start date is not a valid date (YYYY-MM-DD).');
    if (e === null) throw new Error('Deadline is not a valid date (YYYY-MM-DD).');
    if (e < s) throw new Error('The deadline is before the start date.');
    if ((e - s) / DAY + 1 > MAX_DAYS) throw new Error('The date range is longer than ' + MAX_DAYS + ' days.');
    var off = {}, offDays = opts.offDays || [];
    (opts.offDates || []).forEach(function (d) { var t = parseDate(d); if (t !== null) off[t] = true; });
    var days = [];
    for (var t = s; t <= e; t += DAY) {
      var wd = new Date(t).getUTCDay();
      if (offDays.indexOf(wd) < 0 && !off[t]) days.push(t);
    }
    var work = items.map(function (it) { return { title: it.title, mult: it.mult, next: it.done + 1, last: it.pages, total: it.pages }; })
      .filter(function (w) { return w.next <= w.last; });
    var remaining = work.reduce(function (a, w) { return a + (w.last - w.next + 1) * w.mult; }, 0);
    var out = { days: [], studyDays: days.length, totalEffort: remaining, warnings: [], unscheduled: 0 };
    if (!work.length) return out;
    if (!days.length) { out.warnings.push('No study days are left between the start date and the deadline.'); out.unscheduled = work.reduce(function (a, w) { return a + w.last - w.next + 1; }, 0); return out; }

    var wi = 0, left = remaining;
    days.forEach(function (day, di) {
      var budget = left / (days.length - di), spent = 0, tasks = [];
      var isLast = di === days.length - 1;
      while (wi < work.length) {
        var w = work[wi], avail = w.last - w.next + 1, want;
        if (isLast) want = avail;
        else {
          want = Math.round((budget - spent) / w.mult);
          if (want < 1 && spent === 0) want = 1;
          if (want < 1) break;
          if (want > avail) want = avail;
        }
        tasks.push({ title: w.title, from: w.next, to: w.next + want - 1, pages: want, effort: want * w.mult });
        spent += want * w.mult; w.next += want;
        if (w.next > w.last) wi++; else break;
      }
      left -= spent;
      out.days.push({ date: fmtDate(day), weekday: new Date(day).getUTCDay(), tasks: tasks, effort: spent, pages: tasks.reduce(function (a, k) { return a + k.pages; }, 0) });
    });
    out.days = out.days.filter(function (d) { return d.tasks.length; });
    var max = out.days.reduce(function (a, d) { return Math.max(a, d.effort); }, 0);
    out.maxEffort = max;
    if (opts.maxEffort && max > opts.maxEffort + 1e-9) out.warnings.push('The plan needs up to ' + Math.round(max) + ' effort-pages on a day, above your limit of ' + opts.maxEffort + '. Move the deadline, add study days or cut readings.');
    return out;
  }

  function icsEscape(s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n'); }
  function toICS(result, stamp) {
    stamp = stamp || new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Lumio//Booksplit//EN', 'CALSCALE:GREGORIAN'], n = 0;
    result.days.forEach(function (d) {
      var t = parseDate(d.date), next = fmtDate(t + DAY).replace(/-/g, '');
      var sum = 'Read: ' + d.tasks.map(function (k) { return k.title + ' p.' + (k.from === k.to ? k.from : k.from + '-' + k.to); }).join('; ');
      L.push('BEGIN:VEVENT', 'UID:booksplit-' + (++n) + '-' + d.date.replace(/-/g, '') + '@lumio', 'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + d.date.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + next, 'SUMMARY:' + icsEscape(sum.slice(0, 200)), 'END:VEVENT');
    });
    L.push('END:VCALENDAR');
    return L.join('\r\n') + '\r\n';
  }

  var api = { MAX_ITEMS: MAX_ITEMS, MAX_DAYS: MAX_DAYS, DAY_NAMES: DAY_NAMES, parseDate: parseDate, parse: parse, plan: plan, toICS: toICS };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.Booksplit = api;
})(typeof self !== 'undefined' ? self : this);
