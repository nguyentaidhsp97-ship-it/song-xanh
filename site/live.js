// Lấy giá trực tiếp trên trình duyệt và ghép vào dữ liệu nền (data.json).
//   Chỉ số                         : VNDirect dchart
//   Phiên thiếu, khối ngoại, GTGD  : VNDirect finfo (chậm khoảng 2 phút)
//   Giá từng mã trong giờ giao dịch: bảng giá VPS; nguồn này lỗi thì dùng giá finfo
// Dữ liệu nền không bao giờ bị sửa: mỗi lần chỉ dựng lại nến của phiên hiện tại.
(function (root) {
  const INDEXES = ['VNINDEX', 'VN30', 'HNX', 'UPCOM'];
  const KEYS = ['t', 'o', 'h', 'l', 'c', 'v'];
  const DCHART = 'https://dchart-api.vndirect.com.vn/dchart/history';
  const FINFO = 'https://api-finfo.vndirect.com.vn/v4/';
  const VPS = 'https://bgapidatafeed.vps.com.vn/getliststockdata/';
  const MARKET = { STO: 'HOSE', STX: 'HNX', UPX: 'UPCOM' }; // mã thị trường trên bảng giá VPS
  const SLOW = 120e3; // finfo chỉ đổi khoảng 2 phút một lần
  const r2 = x => Math.round(x * 100) / 100;
  const iso = n => { const s = String(n); return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}`; };
  const vnDate = ms => new Date(ms + 7 * 3600e3); // đọc bằng các hàm getUTC*
  const ymd = ms => +vnDate(ms).toISOString().slice(0, 10).replace(/-/g, '');

  async function getJSON(url) {
    const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  // 'open' đang giao dịch, 'lunch' nghỉ trưa, 'closed' ngoài giờ
  function phase(ms = Date.now()) {
    const d = vnDate(ms), m = d.getUTCHours() * 60 + d.getUTCMinutes(), w = d.getUTCDay();
    if (w === 0 || w === 6 || m < 540 || m >= 905) return 'closed';
    return m >= 691 && m < 780 ? 'lunch' : 'open';
  }

  async function index(sym, from) {
    const now = Math.floor(Date.now() / 1000);
    const d = await getJSON(`${DCHART}?resolution=D&symbol=${sym}&from=${from}&to=${now + 86400}`);
    if (d.s !== 'ok' || !d.t?.length) throw new Error('Không có dữ liệu ' + sym);
    return { t: d.t.map(t => ymd(t * 1000)), o: d.o.map(r2), h: d.h.map(r2), l: d.l.map(r2), c: d.c.map(r2), v: d.v.map(Number) };
  }
  const prices = async day => (await getJSON(`${FINFO}stock_prices?q=date:${iso(day)}~type:STOCK&sort=nmValue:desc&size=3000&fields=code,floor,adOpen,adHigh,adLow,adClose,close,pctChange,nmValue,nmVolume,time`)).data || [];
  const foreigns = async day => (await getJSON(`${FINFO}foreigns?q=tradingDate:${iso(day)}~type:STOCK&sort=netVal:desc&size=3000&fields=code,floor,netVal`)).data || [];
  const board = codes => getJSON(VPS + codes.join(','));

  const barF = r => r && r.nmVolume > 0 && r.adClose > 0
    ? { o: r2(r.adOpen || r.adClose), h: r2(r.adHigh || r.adClose), l: r2(r.adLow || r.adClose), c: r2(r.adClose), v: r.nmVolume } : null;
  function barV(r) {
    const c = +r?.lastPrice, v = +r?.lot * 10; // VPS tính khối lượng theo lô 10
    if (!(c > 0 && v > 0)) return null;
    return { o: +r.openPrice || c, h: Math.max(+r.highPrice || c, c), l: Math.min(+r.lowPrice || c, c), c, v };
  }

  // Phiên cuối cùng đã chốt trong dữ liệu nền (bỏ qua nến dựng giữa phiên)
  function lastFinal(base) {
    const t = base.stocks.VNINDEX.t, day = +base.date.replace(/-/g, ''), [hm, d] = base.built.split(' ');
    const provisional = d === iso(day).split('-').reverse().join('/') && hm < '15:05';
    return provisional ? t.filter(x => x < day).pop() : day;
  }

  // Các nến trước phiên `day`. byDay = {phiên: {mã: dòng finfo}} cho mọi phiên từ `last` đến trước `day`.
  // Giá phiên `last` lệch so với dữ liệu nền nghĩa là vừa có điều chỉnh (cổ tức, chia tách): nhân lại toàn bộ quá khứ.
  function history(x, last, day, byDay) {
    let n = 0; while (n < x.t.length && x.t[n] <= last && x.t[n] < day) n++;
    const out = {}; for (const k of KEYS) out[k] = x[k].slice(0, n);
    const ref = barF(byDay[last]?.[x.s]);
    if (ref && out.t[n - 1] === last) {
      const k = ref.c / out.c[n - 1];
      if (Math.abs(k - 1) > 0.004) for (const f of ['o', 'h', 'l', 'c']) out[f] = out[f].map(p => r2(p * k));
    }
    for (const d of Object.keys(byDay).map(Number).filter(d => d > last && d < day).sort((a, b) => a - b)) push(out, d, barF(byDay[d][x.s]));
    return out;
  }
  function push(x, t, b) { if (b) { x.t.push(t); for (const k of ['o', 'h', 'l', 'c', 'v']) x[k].push(b[k]); } }
  const withBar = (x, t, b) => { const y = {}; for (const k of KEYS) y[k] = x[k].slice(); push(y, t, b); return y; };
  const byCode = rows => Object.fromEntries(rows.map(r => [r.code, r]));

  function create(base) {
    const codes = Object.keys(base.stocks).filter(s => !INDEXES.includes(s));
    const last = lastFinal(base);
    const from = Date.parse(iso(last) + 'T00:00:00Z') / 1000 - 12 * 86400;
    let day = 0, hist = null, px = null, fo = null, slowAt = 0;

    async function prepare(d, sessions) {
      const need = d > last ? sessions.filter(t => t >= last && t < d) : [];
      const rows = await Promise.all(need.map(prices));
      need.forEach((t, i) => { if (!rows[i].length) throw new Error('Thiếu dữ liệu phiên ' + t); });
      const byDay = Object.fromEntries(need.map((t, i) => [t, byCode(rows[i])]));
      hist = Object.fromEntries(codes.map(s => [s, history({ ...base.stocks[s], s }, last, d, byDay)]));
      day = d; px = fo = null; slowAt = 0;
    }

    // Trả về {data, at, source, warn}: data cùng cấu trúc với data.json
    async function update() {
      const now = Date.now(), ph = phase(now);
      const idx = Object.fromEntries(await Promise.all(INDEXES.map(async s => [s, await index(s, from).catch(e => { if (s === 'VNINDEX') throw e; return null; })])));
      const sessions = idx.VNINDEX.t, d = sessions[sessions.length - 1];
      if (d !== day) await prepare(d, sessions);

      const inSession = ph !== 'closed' && d === ymd(now);
      const slow = now - slowAt >= SLOW;
      const [p, f, b] = await Promise.all([
        slow ? prices(d).catch(() => null) : null,
        slow ? foreigns(d).catch(() => null) : null,
        inSession ? board(codes).catch(() => null) : null]);
      if (p?.length) { px = p; slowAt = now; }
      if (f?.length) fo = f;
      if (!px && !b?.length) throw new Error('Không lấy được giá');

      const P = byCode(px || []), V = Object.fromEntries((b || []).map(r => [r.sym, r]));
      const stocks = {}, today = {};
      let fromVps = 0;
      for (const [s, x] of Object.entries(base.stocks)) {
        if (INDEXES.includes(s)) { stocks[s] = { ...mergeIndex(x, idx[s]), g: x.g }; continue; }
        const a = barF(P[s]), v = barV(V[s]);
        // bảng giá VPS không ghi ngày, nên chỉ tin khi khối lượng không thấp hơn finfo
        const useV = v && (!a || v.v >= a.v * 0.98);
        if (useV) fromVps++;
        stocks[s] = { ...withBar(hist[s], d, useV ? v : a), g: x.g };
      }
      for (const r of px || []) today[r.code] = [r2(r.pctChange || 0), Math.round((r.nmValue || 0) / 1e8) / 10];
      for (const s of codes) {
        const r = V[s], v = barV(r); if (!v || stocks[s].c.at(-1) !== v.c) continue;
        today[s] = [+r.r ? r2((v.c / r.r - 1) * 100) : 0, Math.round((+r.avePrice || v.c) * v.v / 1e5) / 10];
      }
      const out = { ...base, date: iso(d), stocks, today, live: true, inSession, limits: {} };
      // sàn và giá trần hôm nay của từng mã, dùng để tính bước giá và mức còn với tới được trong phiên
      for (const s of codes) out.limits[s] = { floor: MARKET[V[s]?.marketId] || P[s]?.floor, ceil: +V[s]?.c || null };
      if (px) out.topValue = px.filter(r => r.floor === 'HOSE').slice(0, 20).map(r => { const t = today[r.code]; return { s: r.code, x: r.floor, c: stocks[r.code]?.c.at(-1) ?? r.close, p: t[0], val: t[1] }; }).sort((q, w) => w.val - q.val);
      if (fo) {
        const net = fo.filter(r => r.netVal != null), row = r => ({ s: r.code, net: Math.round(r.netVal / 1e8) / 10, c: stocks[r.code]?.c.at(-1) ?? P[r.code]?.close, p: today[r.code]?.[0] ?? 0 });
        out.foreignBuy = net.filter(r => r.netVal > 0).slice(0, 20).map(row);
        out.foreignSell = net.filter(r => r.netVal < 0).sort((q, w) => q.netVal - w.netVal).slice(0, 20).map(row);
        out.foreignNetHOSE = Math.round(net.filter(r => r.floor === 'HOSE').reduce((t, r) => t + r.netVal, 0) / 1e8) / 10;
      }
      return { data: out, at: now, inSession, source: fromVps ? 'VPS' : 'VNDirect', delayed: inSession && !fromVps };
    }
    return { update };
  }
  function mergeIndex(x, y) {
    if (!y) return x;
    const out = {}, n = x.t.filter(t => t < y.t[0]).length;
    for (const k of KEYS) out[k] = x[k].slice(0, n).concat(y[k]);
    return out;
  }

  const api = { create, phase, history, lastFinal, INDEXES };
  if (typeof module !== 'undefined') module.exports = api; else root.Live = api;
})(this);
