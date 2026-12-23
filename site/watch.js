// Canh mã sắp chuyển Xanh ngay trong phiên: giá đóng cửa tối thiểu để chuyển Xanh và mã đã chuyển Xanh hôm nay.
// Suy ngược từ đúng điều kiện chuyển Xanh của signals.js, trong đó giá hôm nay cũng nằm trong các đường trung bình:
//   C > SMA(base) có C bên trong         <=>  C > trung bình (base - 1) phiên trước
//   EMA nhanh > EMA chậm có C bên trong  <=>  C > (EMA chậm trước x (1 - ks) - EMA nhanh trước x (1 - kf)) / (kf - ks)
(function (root) {
  const S = typeof module !== 'undefined' ? require('./signals.js') : root.Signals;
  const NEAR = 3; // còn cách tối đa bao nhiêu % thì đưa vào danh sách canh

  // Ngưỡng mà giá đóng cửa phiên kế tiếp phải vượt, c = các giá đóng cửa trước phiên đó
  function threshold(c, h) {
    const n = c.length, kf = 2 / (h.fast + 1), ks = 2 / (h.slow + 1);
    const mean = c.slice(-(h.base - 1)).reduce((a, b) => a + b, 0) / Math.min(n, h.base - 1);
    const ef = S.ema(c, h.fast)[n - 1], es = S.ema(c, h.slow)[n - 1];
    return Math.max(mean, (es * (1 - ks) - ef * (1 - kf)) / (kf - ks));
  }
  // Bước giá (nghìn đồng): HOSE 0,01 / 0,05 / 0,1 theo mức giá; HNX và UPCoM 0,1
  const tick = (p, floor) => floor && floor !== 'HOSE' ? 0.1 : p < 10 ? 0.01 : p < 50 ? 0.05 : 0.1;
  // Mức giá đặt được đầu tiên nằm trên ngưỡng
  function above(x, floor) {
    const t = tick(x, floor);
    return Math.round((Math.floor(x / t + 1e-6) + 1) * t * 100) / 100;
  }

  // day = phiên đang giao dịch (yyyymmdd), hoặc 0 khi đã đóng cửa: lúc đó tính mức cần vượt cho phiên sau.
  // Trả về null nếu mã đã Xanh từ phiên trước. state: 'xanh' = chuyển Xanh trong phiên day, 'cho' = còn Đỏ.
  // left: % giá còn phải tăng để chuyển Xanh (số âm = đang cao hơn mức cần giữ).
  function check(x, hk, day, floor) {
    const h = S.H[hk], n = x.c.length, traded = !!day && x.t[n - 1] === day;
    const { dir } = S.zones(x, h), m = traded ? n - 1 : n;
    if (dir[m - 1] > 0) return null;
    const price = x.c[n - 1], need = above(threshold(x.c.slice(0, m), h), floor);
    return { state: traded && dir[n - 1] > 0 ? 'xanh' : 'cho', price, need, left: (need / price - 1) * 100 };
  }

  const api = { NEAR, threshold, tick, above, check };
  if (typeof module !== 'undefined') module.exports = api; else root.Watch = api;
})(this);
