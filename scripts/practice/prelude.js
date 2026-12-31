/* Practice copy only: the clock stands where the buttons put it, nothing goes out to the internet, no offline helper. */
(function () {
  try { delete Navigator.prototype.serviceWorker; } catch (e) {}
  try {
    var at = +localStorage.getItem('try:at'), set = +localStorage.getItem('try:set');
    if (at && set) {
      var R = Date, off = at - set;
      var F = function () { var a = arguments; if (!(this instanceof F)) return new R(R.now() + off).toString(); return a.length ? new (Function.prototype.bind.apply(R, [null].concat([].slice.call(a))))() : new R(R.now() + off); };
      F.prototype = R.prototype; F.now = function () { return R.now() + off; }; F.parse = R.parse; F.UTC = R.UTC; window.Date = F;
    }
    var f = window.fetch;
    window.fetch = function (u) { var s = String((u && u.url) || u); return /open-meteo|\/api\//.test(s) ? Promise.reject(new TypeError('practice')) : f.apply(this, arguments); };
  } catch (e) {}
})();
