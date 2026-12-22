// Danh mục đang nắm giữ và gợi ý MUA THÊM / GIỮ / BÁN theo khung T+.
// Danh mục do người dùng tự nhập, chỉ nằm trong localStorage của trình duyệt, không gửi đi đâu.
// Mỗi lần mua là một lô {id, s: mã, p: giá mua (nghìn đồng), q: khối lượng, d: ngày mua yyyymmdd}.
(function (root) {
  const MAX_LOSS = -7;   // lỗ quá mức này (%) thì bán, dù đường nền chưa thủng
  const RSI_HOT = 72, LATE = 8, FAR = 5; // không mua thêm khi RSI nóng, đã Xanh từ 8 phiên, hoặc mức cắt lỗ xa hơn 5%
  const MIN_LIQ = 30;    // tỷ đồng/phiên, dưới mức này không gợi ý mua thêm
  const f = x => (+x.toFixed(2)).toLocaleString('vi-VN');

  // "25", "25,35", "25.350", "25350" đều hiểu là giá theo nghìn đồng
  function parsePrice(v) {
    const t = String(v).trim().replace(/\s/g, '').replace(/,/g, '.');
    if (!/^\d+(\.\d+)?$/.test(t)) return null;
    const x = +t >= 1000 ? +t / 1000 : +t;
    return x > 0 ? Math.round(x * 1000) / 1000 : null;
  }
  // "1.000", "1,000", "1000" đều là một nghìn cổ phiếu
  function parseQty(v) {
    const t = String(v).trim();
    if (!/^(\d+|\d{1,3}([., ]\d{3})+)$/.test(t)) return null;
    return +t.replace(/\D/g, '') || null;
  }
  const isLot = l => !!l && typeof l.s === 'string' && l.p > 0 && l.q > 0 && l.d > 20000000;
  function parse(json) { try { const a = JSON.parse(json); return Array.isArray(a) ? a.filter(isLot) : []; } catch { return []; } }

  // Mã chuyển danh mục sang máy khác: SX1:<số lô>:<mã>,<giá>,<khối lượng>,<ngày>;... Số lô giúp phát hiện mã bị dán thiếu.
  const encode = lots => `SX1:${lots.length}:` + lots.map(l => [l.s, l.p, l.q, l.d].join(',')).join(';');
  function decode(text) {
    const m = String(text).replace(/\s/g, '').match(/SX1:(\d+):([A-Z0-9.,;]+)/i);
    if (!m) return null;
    const xs = m[2].split(';').map((t, k) => {
      const r = t.match(/^([A-Z0-9]{1,10}),(\d+(?:\.\d+)?),(\d+),(20\d{6})$/i);
      return r && { id: Date.now().toString(36) + '-' + k, s: r[1].toUpperCase(), p: +r[2], q: +r[3], d: +r[4] };
    });
    return xs.length === +m[1] && xs.every(isLot) ? xs : null;
  }

  // Hàng mua phiên T bán được từ 13:00 phiên T+2. sessions = các phiên của VN-Index, minutes = phút trong ngày (giờ VN)
  function settled(d, sessions, today, minutes) {
    const after = sessions.filter(t => t > d);
    return after.length > 2 || (after.length === 2 && (after[1] < today || minutes >= 780));
  }

  // Gộp các lô theo mã, giá mua là bình quân theo khối lượng
  function group(lots, isSettled) {
    const m = new Map();
    for (const l of lots) {
      const g = m.get(l.s) || { s: l.s, q: 0, cost: 0, free: 0, lots: [] };
      g.q += l.q; g.cost += l.p * l.q; if (isSettled(l.d)) g.free += l.q; g.lots.push(l);
      m.set(l.s, g);
    }
    return [...m.values()].map(g => ({ ...g, avg: g.cost / g.q }));
  }

  // a = Signals.analyze(x, 'tp'), high = đỉnh gần nhất phía trên giá (null nếu không có), marketUp = VN-Index Xanh T+
  function advise({ a, avg, q, liq, high, marketUp }) {
    const pnl = (a.price / avg - 1) * 100, stop = a.stopNow, gap = (1 - stop / a.price) * 100;
    if (a.price < stop) return { act: 'BÁN', why: `Giá đã thủng mức cắt lỗ ${f(stop)} (SMA10)${a.zone < 0 ? ', khung T+ đang Đỏ' : ''}.` };
    if (pnl <= MAX_LOSS) return { act: 'BÁN', why: `Đang lỗ quá ${-MAX_LOSS}% so với giá mua, nên cắt để giữ vốn.` };
    if (a.zone < 0) return { act: 'GIỮ', why: `Giá vừa lấy lại SMA10 nhưng khung T+ chưa chuyển Xanh. Thủng ${f(stop)} thì bán.` };
    const no = !marketUp ? 'VN-Index đang Đỏ T+'
      : pnl <= 0 ? 'mã chưa có lãi, không bình quân giá xuống'
      : a.rsi > RSI_HOT ? `RSI ${Math.round(a.rsi)}, dễ rung lắc`
      : a.sessions >= LATE ? `đã Xanh ${a.sessions} phiên, dễ mua đuổi`
      : gap > FAR ? 'giá đã chạy xa mức cắt lỗ'
      : high && (high / a.price - 1) * 100 < gap ? `cản ${f(high)} quá gần`
      : liq < MIN_LIQ ? 'thanh khoản thấp' : '';
    if (no) return { act: 'GIỮ', why: `Khung T+ còn Xanh. Chưa mua thêm vì ${no}.` };
    const add = Math.max(100, Math.floor(q / 2 / 100) * 100); // tối đa nửa lượng đang giữ, tròn lô 100
    return { act: 'MUA THÊM', add, why: `T+ và VN-Index cùng Xanh, mã đang có lãi. Thêm tối đa ${add.toLocaleString('vi-VN')} cp.` };
  }

  const api = { parsePrice, parseQty, parse, encode, decode, settled, group, advise };
  if (typeof module !== 'undefined') module.exports = api; else root.Portfolio = api;
})(this);
