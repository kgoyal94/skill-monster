// Phone menu, copy buttons and tabs. Everything else on the site works without JavaScript.
(function () {
  var btn = document.getElementById('menu-toggle');
  var drawer = document.getElementById('mob-drawer');
  if (!btn || !drawer) return;
  btn.hidden = false;
  btn.addEventListener('click', function () {
    var open = drawer.hidden;
    drawer.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    btn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  });
})();

document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-copy]');
  if (!b) return;
  var label = b.querySelector('span');
  var done = function (text) { if (!label) return; var o = label.textContent; label.textContent = text; setTimeout(function () { label.textContent = o; }, 1400); };
  if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy).then(function () { done('Copied'); }, function () { done('Select it'); });
  else done('Select it');
});

// Tabs (overview roles, setup steps). Without JavaScript every panel shows, stacked.
(function () {
  var blocks = document.querySelectorAll('[data-tabs]');
  if (!blocks.length) return;
  function select(block, btn, focus) {
    var btns = block.querySelectorAll('[role="tab"]');
    for (var i = 0; i < btns.length; i++) {
      var on = btns[i] === btn;
      btns[i].setAttribute('aria-selected', on);
      btns[i].tabIndex = on ? 0 : -1;
      document.getElementById(btns[i].getAttribute('aria-controls')).hidden = !on;
    }
    if (focus) btn.focus();
  }
  function byPanel(id) {
    var panel = document.getElementById(id);
    var block = panel && panel.closest('[data-tabs]');
    return block && { block: block, btn: block.querySelector('[aria-controls="' + id + '"]') };
  }
  for (var b = 0; b < blocks.length; b++) (function (block) {
    block.classList.add('tabs-on');
    var list = block.querySelector('[role="tablist"]');
    list.hidden = false;
    var btns = Array.prototype.slice.call(list.querySelectorAll('[role="tab"]'));
    select(block, btns[0]);
    list.addEventListener('click', function (e) {
      var t = e.target.closest('[role="tab"]');
      if (!t) return;
      select(block, t);
      if (block.dataset.tabs === 'step') history.replaceState(null, '', '#' + t.getAttribute('aria-controls'));
    });
    list.addEventListener('keydown', function (e) {
      var i = btns.indexOf(document.activeElement), n = btns.length;
      if (i < 0) return;
      var j = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + n) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
      if (j < 0) return;
      e.preventDefault();
      select(block, btns[j], true);
    });
  })(blocks[b]);
  // "Next step" links and deep links like /install/#step-test
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-tab-go]');
    if (!a) return;
    var hit = byPanel(a.dataset.tabGo);
    if (!hit) return;
    e.preventDefault();
    select(hit.block, hit.btn);
    history.replaceState(null, '', '#' + a.dataset.tabGo);
    hit.block.scrollIntoView({ block: 'start' });
    hit.btn.focus({ preventScroll: true });
  });
  var hit = location.hash && byPanel(location.hash.slice(1));
  if (hit) select(hit.block, hit.btn);
})();

