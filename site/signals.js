// Thuật toán "Xanh vào - Đỏ ra" của Sóng Xanh (dùng chung cho trang web và kiểm thử).
// Ba khung nắm giữ, mỗi khung có một đường nền:
//   T+ ngắn hạn  : SMA10    Trend trung hạn : SMA20    Dài hạn : SMA50
// Chuyển Xanh khi giá đóng cửa vượt lên đường nền và EMA nhanh nằm trên EMA chậm (đà ngắn đã quay lên).
// Chuyển Đỏ khi giá đóng cửa thủng đường nền, EMA nhanh nằm dưới EMA chậm và đường xác nhận
// (SMA ngắn hơn) đang đi xuống. Điều kiện này lọc bớt các lần thủng đường nền 1-2 phiên khi xu hướng còn lên.
// Giá chuyển màu = giá mở cửa của phiên đổi màu. Chốt lãi / cắt lỗ = đường nền hiện tại.
// Mục tiêu = giá chuyển Xanh x1,2 / x1,4 / x1,8. Vùng có thể tạo đáy = giá chuyển Đỏ / 1,2 / 1,4 / 1,8.
// Khung Trend được hiệu chỉnh trên 55 điểm chuyển màu có ngày và giá trong ảnh tham khảo (khớp 46/55).
(function (root) {
  const H = {
    tp: { key: 'tp', name: 'T+ ngắn hạn', short: 'T+', base: 10, slope: 5, fast: 2, slow: 5 },
    tr: { key: 'tr', name: 'Trend trung hạn', short: 'TREND', base: 20, slope: 10, fast: 3, slow: 8 },
    dh: { key: 'dh', name: 'Dài hạn', short: 'DH', base: 50, slope: 20, fast: 5, slow: 10 },
  };
  const P = { rsiLen: 14, targets: [1.2, 1.4, 1.8] };

  function ema(a, n) {
    const k = 2 / (n + 1), o = new Array(a.length);
    let e = a[0];
    for (let i = 0; i < a.length; i++) { e = i ? a[i] * k + e * (1 - k) : a[0]; o[i] = e; }
    return o;
  }
  function sma(a, n) {
    const o = new Array(a.length); let s = 0;
    for (let i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; o[i] = s / Math.min(i + 1, n); }
    return o;
  }
  function rsi(c, n) {
    const o = new Array(c.length).fill(50);
    let g = 0, d = 0;
    for (let i = 1; i < c.length; i++) {
      const ch = c[i] - c[i - 1], up = Math.max(ch, 0), dn = Math.max(-ch, 0);
      if (i <= n) { g += up / n; d += dn / n; } else { g = (g * (n - 1) + up) / n; d = (d * (n - 1) + dn) / n; }
      if (i >= n) o[i] = d === 0 ? 100 : 100 - 100 / (1 + g / d);
    }
    return o;
  }

  // Trạng thái Xanh (1) / Đỏ (-1) từng phiên cho một khung
  function zones(s, h) {
    const { c } = s, n = c.length;
    const base = sma(c, h.base), conf = sma(c, h.slope), ef = ema(c, h.fast), es = ema(c, h.slow);
    const dir = new Array(n);
    let d = c[0] >= base[0] ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const falling = i > 0 && conf[i] < conf[i - 1];
      if (c[i] > base[i] && ef[i] > es[i]) d = 1;
      else if (c[i] < base[i] && ef[i] < es[i] && falling) d = -1;
      dir[i] = d;
    }
    return { dir, base };
  }

  // Tính toàn bộ chỉ báo cho một mã. s = {t,o,h,l,c,v}; hk = 'tp' | 'tr' | 'dh' (mặc định Trend)
  function analyze(s, hk = 'tr') {
    const h = H[hk] || H.tr, { o, c, v } = s, n = c.length, last = n - 1;
    const { dir, base } = zones(s, h), R = rsi(c, P.rsiLen);
    const s10 = sma(c, 10), s20 = sma(c, 20), e5 = ema(c, 5), e10 = ema(c, 10);
    // dải nền tô màu quanh đường nền: 1,6 độ lệch chuẩn 20 phiên
    const up = new Array(n), lo = new Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 19); let m = 0, q = 0;
      for (let k = a; k <= i; k++) m += c[k];
      m /= i - a + 1;
      for (let k = a; k <= i; k++) q += (c[k] - m) ** 2;
      const sd = Math.sqrt(q / (i - a + 1)) * 1.6 + c[i] * 0.01;
      up[i] = base[i] + sd; lo[i] = base[i] - sd;
    }
    const flips = [];
    for (let i = 1; i < n; i++) if (dir[i] !== dir[i - 1]) flips.push(i);
    const fi = flips.length ? flips[flips.length - 1] : 0;
    const zone = dir[last], sessions = last - fi;
    const fp = o[fi] || c[fi];
    const levels = zone > 0 ? P.targets.map(k => fp * k) : P.targets.map(k => fp / k);
    const chg = (c[last] / fp - 1) * 100;
    const pct = last ? (c[last] / c[last - 1] - 1) * 100 : 0;
    const stopNow = base[last];
    const near = zone < 0 && (stopNow - c[last]) / c[last] < 0.015;
    const signal = zone > 0 ? (sessions <= 2 ? 'MUA' : 'NẮM GIỮ') : (sessions <= 2 ? 'BÁN' : near ? 'SẮP XANH' : 'ĐỨNG NGOÀI');
    const ret = k => (c[last] / c[Math.max(0, last - k)] - 1);
    const momentum = 0.4 * ret(20) + 0.3 * ret(60) + 0.3 * ret(120);
    const vAvg = v.slice(-21, -1).reduce((a, b) => a + b, 0) / Math.max(1, Math.min(20, n - 1));
    // kháng cự / hỗ trợ gần nhất từ đỉnh, đáy 20 phiên và các đường trung bình
    const hi20 = Math.max(...s.h.slice(-20)), lo20 = Math.min(...s.l.slice(-20));
    const lv = [hi20, lo20, s10[last], s20[last], e5[last], e10[last], base[last]];
    const uniq = xs => [...new Set(xs.map(x => +x.toFixed(2)))];
    const res = uniq(lv.filter(x => x > c[last] * 1.002)).sort((a, b) => a - b).slice(0, 3);
    const sup = uniq(lv.filter(x => x < c[last] * 0.998)).sort((a, b) => b - a).slice(0, 3);
    return {
      h, R, dir, base, stop: base, up, lo, flips, s10, s20, e5, e10,
      zone, sessions, flipIdx: fi, flipPrice: fp, flipDate: s.t[fi], levels, chg, pct,
      stopNow, price: c[last], rsi: R[last], signal, momentum, volRatio: vAvg ? v[last] / vAvg : 1, res, sup,
    };
  }

  // Trạng thái nhanh của cả 3 khung (dùng cho nhãn T+ / TREND / DH)
  function states(s) {
    const out = {}, n = s.c.length;
    for (const k of Object.keys(H)) {
      const { dir } = zones(s, H[k]);
      let j = n - 1; while (j > 0 && dir[j - 1] === dir[n - 1]) j--;
      out[k] = { zone: dir[n - 1], sessions: n - 1 - j, flipDate: s.t[j], flipPrice: s.o[j] || s.c[j], fresh: j === n - 1 && n > 1 };
    }
    return out;
  }

  // Xếp hạng đà tăng 1-99 trong toàn bộ danh sách
  function rank(list) {
    const xs = list.filter(x => isFinite(x.a.momentum)).sort((p, q) => p.a.momentum - q.a.momentum);
    xs.forEach((x, i) => { x.a.rs = Math.max(1, Math.round((i + 1) / xs.length * 99)); });
  }

  // Điểm sức mạnh 0-100 của Sóng Xanh: 3 khung Xanh (45), đà tăng so với các mã khác (25),
  // dòng tiền phiên gần nhất so với trung bình 20 phiên (20), RSI khỏe nhưng chưa quá mua (10).
  function strength(st, a, flow) {
    const z = (st.tp.zone > 0 ? 12 : 0) + (st.tr.zone > 0 ? 18 : 0) + (st.dh.zone > 0 ? 15 : 0);
    const m = (a.rs || 50) / 99 * 25;
    const f = Math.max(0, Math.min(20, (flow || 0) / 150 * 20));
    const r = a.rsi >= 50 && a.rsi <= 72 ? 10 : a.rsi > 72 ? 6 : Math.max(0, (a.rsi - 30) / 20 * 6);
    return Math.round((z + m + f + r) * 10) / 10;
  }
  function strengthLabel(x) {
    return x >= 90 ? 'Sức mạnh vượt trội' : x >= 80 ? 'Tiềm năng cao' : x >= 70 ? 'Tiềm năng khá' : x >= 50 ? 'Trung tính' : 'Yếu';
  }

  // Sức khỏe thị trường 0-100: VN-Index ở 3 khung (T+ 20, Trend 25, Dài hạn 25),
  // độ rộng trung bình 3 phiên (15), thanh khoản so với trung bình 20 phiên (10), khối ngoại (5).
  function health({ st, breadth3, liqRatio, foreign }) {
    const bots = (st.tp.zone > 0 ? 20 : 0) + (st.tr.zone > 0 ? 25 : 0) + (st.dh.zone > 0 ? 25 : 0);
    const b = Math.max(0, Math.min(1, breadth3 || 0)) * 15;
    const l = Math.max(0, Math.min(1, (liqRatio || 0) / 1.2)) * 10;
    const f = foreign > 0 ? 5 : foreign > -300 ? 2 : 0;
    const score = Math.round(bots + b + l + f);
    const lab = score >= 80 ? ['Rất mạnh', '80 - 100%'] : score >= 60 ? ['Mạnh', '60 - 80%'] : score >= 40 ? ['Trung bình', '40 - 60%'] : score >= 20 ? ['Yếu', '20 - 40%'] : ['Rất yếu', '0 - 20%'];
    return { score, label: lab[0], alloc: lab[1], parts: { bots, breadth: +b.toFixed(1), liq: +l.toFixed(1), foreign: f } };
  }

  const api = { H, P, ema, sma, rsi, zones, analyze, states, rank, strength, strengthLabel, health };
  if (typeof module !== 'undefined') module.exports = api; else root.Signals = api;
})(this);
