// Copy buttons. Everything else on the site works without JavaScript.
document.addEventListener('click', function (e) {
  var b = e.target.closest('[data-copy]');
  if (!b) return;
  var label = b.querySelector('span');
  var done = function (text) { if (!label) return; var o = label.textContent; label.textContent = text; setTimeout(function () { label.textContent = o; }, 1400); };
  if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copy).then(function () { done('Copied'); }, function () { done('Select it'); });
  else done('Select it');
});
