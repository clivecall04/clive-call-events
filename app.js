(function () {
  'use strict';
  var LOCAL = ['localhost', '127.0.0.1', '[::1]'];
  var raw = window.__API_BASE__ || '';
  var unresolved = raw.indexOf('__PORT_') === 0;
  var API = unresolved ? (LOCAL.indexOf(location.hostname) > -1 ? '' : null) : raw.replace(/\/$/, '');

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var today = new Date();
  var iso = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var minDate = iso(today);
  ['#dc-date', '#f-date'].forEach(function (id) { var el = $(id); if (el) el.min = minDate; });
  var fc = $('#f-consult'); if (fc) fc.min = minDate + 'T08:00';

  function fmtDate(s) {
    var p = s.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  }

  function checkDate(value) {
    if (API === null) return Promise.reject(new Error('Service unavailable'));
    return fetch(API + '/api/availability?date=' + encodeURIComponent(value), { credentials: 'same-origin' })
      .then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); });
  }

  var MSG = {
    open: ['is-open', 'is open. Send an inquiry to hold it.'],
    'in-demand': ['is-demand', 'is open, and other couples have asked about it. Inquire soon.'],
    booked: ['is-booked', 'is already booked. Ask about a second DJ or a nearby date.']
  };

  // Hero date check
  var dc = $('#datecheck');
  dc && dc.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = $('#dc-date').value, out = $('#dc-result');
    if (!v) { out.textContent = 'Pick a date first.'; return; }
    out.textContent = 'Checking…';
    checkDate(v).then(function (res) {
      var m = MSG[res.status] || MSG.open;
      out.innerHTML = '';
      out.append(fmtDate(v) + ' ' + m[1] + ' ');
      var a = document.createElement('a'); a.href = '#inquire'; a.textContent = 'Request a quote →';
      a.addEventListener('click', function () { $('#f-date').value = v; showFormDate(v); });
      out.append(a);
      $('#f-date').value = v; showFormDate(v, res);
    }).catch(function () {
      out.textContent = "Couldn't check right now. Send an inquiry and I'll confirm within 24 hours.";
    });
  });

  // Form date status
  function showFormDate(v, pre) {
    var hint = $('#f-date-status');
    hint.className = 'hint'; hint.textContent = '';
    if (!v) return;
    var apply = function (res) { var m = MSG[res.status] || MSG.open; hint.className = 'hint ' + m[0]; hint.textContent = 'This date ' + m[1].replace(/ Send an inquiry to hold it\./, ''); };
    if (pre) return apply(pre);
    checkDate(v).then(apply).catch(function () {});
  }
  $('#f-date').addEventListener('change', function () { showFormDate(this.value); });

  // Package buttons prefill
  document.querySelectorAll('[data-pick]').forEach(function (b) {
    b.addEventListener('click', function () {
      var pkg = b.getAttribute('data-pick');
      $('#f-package').value = pkg;
      var t = $('#f-type');
      if (!t.value) t.value = pkg === 'Events' ? 'Party / celebration' : pkg === 'Reception' ? 'Wedding reception' : pkg === 'Complete Wedding' ? 'Ceremony + reception' : 'Full wedding day';
      $('#inquire').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      setTimeout(function () { $('#f-name').focus({ preventScroll: true }); }, 500);
    });
  });

  // Submit
  var form = $('#inquiry'), err = $('#form-error'), btn = $('#submit-btn');
  function fieldError(el, msg) { el.setAttribute('aria-invalid', 'true'); err.textContent = msg; el.focus(); }
  form.addEventListener('input', function (e) { e.target.removeAttribute('aria-invalid'); });

  function gcalLink(title, startLocal, minutes, details) {
    // startLocal "YYYY-MM-DDTHH:MM" in America/Denver; let Google handle tz via ctz
    var s = startLocal.replace(/[-:]/g, '') + '00';
    var d = new Date(startLocal + ':00'); d.setMinutes(d.getMinutes() + minutes);
    var e = iso(d).replace(/-/g, '') + 'T' + String(d.getHours()).padStart(2, '0') + String(d.getMinutes()).padStart(2, '0') + '00';
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) +
      '&dates=' + s + '/' + e + '&ctz=America/Denver&details=' + encodeURIComponent(details);
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    err.textContent = '';
    var fd = new FormData(form);
    var name = $('#f-name'), email = $('#f-email'), type = $('#f-type'), date = $('#f-date');
    if ((fd.get('name') || '').trim().length < 2) return fieldError(name, 'Please add your name.');
    if (!email.checkValidity() || !email.value) return fieldError(email, 'Please add a valid email so I can reply.');
    if (!type.value) return fieldError(type, 'Choose an event type.');
    if (!date.value) return fieldError(date, 'Add your event date (an estimate is fine).');
    if (API === null) { err.textContent = 'The inquiry service is offline right now. Please try again shortly.'; return; }

    var payload = {};
    ['name', 'partner_name', 'email', 'phone', 'event_type', 'event_date', 'start_time', 'venue', 'city', 'package', 'budget', 'consult_at', 'heard_from', 'message', 'website']
      .forEach(function (k) { payload[k] = (fd.get(k) || '').toString().trim(); });
    payload.addons = fd.getAll('addons');
    var g = parseInt(fd.get('guest_count'), 10); payload.guest_count = isNaN(g) ? null : g;

    btn.disabled = true; btn.textContent = 'Sending…';
    fetch(API + '/api/inquiries', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) {
          var d = j && j.detail; var m = Array.isArray(d) ? (d[0] && d[0].msg || '').replace(/^Value error, /, '') : d;
          throw new Error(m || 'Something went wrong. Please try again.');
        }
        return j;
      });
    }).then(function (j) {
      form.hidden = true;
      var box = $('#success'), acts = $('#success-actions');
      var first = payload.name.split(' ')[0];
      var dm = j.date_status === 'booked' ? ' That date is already booked, so I will include nearby options and a second-DJ quote.' : '';
      $('#success-msg').textContent = 'Thanks, ' + first + '. I have your details for ' + fmtDate(payload.event_date) + '. Expect a reply at ' + payload.email + ' within 24 hours with availability and a quote.' + dm;
      acts.innerHTML = '';
      if (payload.consult_at) {
        var a = document.createElement('a');
        a.className = 'btn'; a.target = '_blank'; a.rel = 'noopener';
        a.href = gcalLink('Planning call with Clive Call Events', payload.consult_at, 20, 'Requested 20-minute planning call. Clive will confirm by email or text.');
        a.textContent = 'Add call to Google Calendar';
        var b = document.createElement('a');
        b.className = 'btn btn--ghost'; b.href = API + '/api/inquiries/' + encodeURIComponent(j.uid) + '/consult.ics';
        b.setAttribute('download', 'clive-call-events-consult.ics'); b.textContent = 'Download .ics (Apple / Outlook)';
        acts.append(a, b);
      }
      box.hidden = false; box.focus();
    }).catch(function (ex) {
      err.textContent = ex.message;
    }).finally(function () {
      btn.disabled = false; btn.textContent = 'Send inquiry';
    });
  });
})();
