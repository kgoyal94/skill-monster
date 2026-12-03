// Pilot, pricing and overview pages: mobile menu, copy buttons, price tooltips, and the pilot request form.
// The form opens a pre-filled email. Nothing is sent to a server, and nothing is tracked.
(function () {
  var menuBtn = document.getElementById('menu-toggle');
  var drawer = document.getElementById('mob-drawer');
  if (menuBtn && drawer) {
    menuBtn.hidden = false;
    menuBtn.addEventListener('click', function () {
      var open = drawer.hidden;
      drawer.hidden = !open;
      menuBtn.setAttribute('aria-expanded', String(open));
      menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    });
  }

  document.addEventListener('click', function (e) {
    var cp = e.target.closest('[data-copy]');
    if (!cp) return;
    var label = cp.querySelector('span');
    var orig = label ? label.textContent : '';
    var done = function (t) { if (!label) return; label.textContent = t; setTimeout(function () { label.textContent = orig; }, 1600); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(cp.getAttribute('data-copy')).then(function () { done('Copied'); }, function () { done('Select it'); });
    else done('Select it');
  });

  // Prices: tap or click toggles the other-currency tooltip; Escape or a tap elsewhere closes it.
  var fxAll = document.querySelectorAll('.fx');
  var fxSet = function (fx, open) {
    fx.classList.toggle('is-open', open);
    fx.classList.toggle('is-closed', !open);
    fx.querySelector('.fx-btn').setAttribute('aria-expanded', String(open));
    if (open) {
      var tip = fx.querySelector('.fx-tip');
      tip.classList.remove('fx-flip');
      if (tip.getBoundingClientRect().right > document.documentElement.clientWidth - 8) tip.classList.add('fx-flip');
    }
  };
  var fxCloseAll = function (except) {
    Array.prototype.forEach.call(fxAll, function (fx) { if (fx !== except && fx.classList.contains('is-open')) fxSet(fx, false); });
  };
  Array.prototype.forEach.call(fxAll, function (fx) {
    var btn = fx.querySelector('.fx-btn');
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = !fx.classList.contains('is-open');
      fxCloseAll(fx);
      fxSet(fx, open);
    });
    // Hover or focus shows it again after an explicit close.
    fx.addEventListener('mouseenter', function () { fx.classList.remove('is-closed'); fxFlip(fx); });
    btn.addEventListener('focus', function () { fx.classList.remove('is-closed'); fxFlip(fx); });
  });
  function fxFlip(fx) {
    var tip = fx.querySelector('.fx-tip');
    tip.classList.remove('fx-flip');
    var r = fx.getBoundingClientRect();
    if (r.left + Math.min(240, tip.offsetWidth || 240) > document.documentElement.clientWidth - 8) tip.classList.add('fx-flip');
  }
  document.addEventListener('click', function (e) { if (!e.target.closest('.fx')) fxCloseAll(null); });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    Array.prototype.forEach.call(fxAll, function (fx) {
      if (fx.classList.contains('is-open') || fx.contains(document.activeElement)) fxSet(fx, false);
    });
  });

  var forms = document.querySelectorAll('.pilot-form');
  Array.prototype.forEach.call(forms, function (form) {
    var card = form.closest('.form-card');
    var err = form.querySelector('.f-err');
    var success = card.querySelector('.live-success');
    var again = card.querySelector('.mailto-again');
    var to = form.getAttribute('data-to');
    var key = form.getAttribute('data-key');
    var val = function (n) { var el = form.querySelector('[name="' + n + '"]'); return el ? el.value.trim() : ''; };

    form.addEventListener('change', function (e) {
      if (e.target.type !== 'checkbox' && e.target.type !== 'radio') return;
      Array.prototype.forEach.call(form.querySelectorAll('.chip-opt'), function (l) {
        var i = l.querySelector('input');
        l.classList.toggle('is-checked', !!(i && i.checked));
      });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      err.hidden = true;
      var name = val('name'), email = val('email'), company = val('company');
      if (!name || !company || email.indexOf('@') < 1) {
        err.textContent = 'Please fill in your name, work email and company.';
        err.hidden = false;
        return;
      }
      var tools = Array.prototype.map.call(form.querySelectorAll('input[name="tools"]:checked'), function (c) { return c.value; });
      var chat = form.querySelector('input[name="chat-' + key + '"]:checked');
      var body = [
        'Hi Skill Monster team,', '',
        'We would like to request a free 60-day pilot.', '',
        'Name: ' + name,
        'Work email: ' + email,
        'Company: ' + company,
        'People: ' + (val('size') || 'Not specified'),
        'AI tools in use: ' + (tools.length ? tools.join(', ') : 'Not specified'),
        'Team chat: ' + (chat ? chat.value : 'Not specified'),
        'What our AI gets wrong most: ' + (val('wrong') || 'Not specified'), ''
      ].join('\n');
      var href = 'mailto:' + to + '?subject=' + encodeURIComponent('Skill Monster 60-day pilot: ' + company) + '&body=' + encodeURIComponent(body);
      again.href = href;
      form.hidden = true;
      success.hidden = false;
      window.location.href = href;
    });

    card.querySelector('.reset-form-btn').addEventListener('click', function () {
      success.hidden = true;
      form.hidden = false;
    });
  });
})();
