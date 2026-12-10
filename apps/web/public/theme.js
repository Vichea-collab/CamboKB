/* global localStorage, document */
// Runs before the first paint, so someone who chose the light theme never sees a dark flash.
// A file of its own because the security policy forbids inline scripts.
(function () {
  try {
    if (localStorage.getItem('cambo.theme') !== 'light') return;
  } catch {
    return;
  }
  document.documentElement.setAttribute('data-theme', 'light');
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.setAttribute('content', '#f4f5f7');
})();
