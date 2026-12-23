{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const f2 = x => x == null || !isFinite(x) ? '-' : (Math.abs(x) >= 1000 ? x.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) : (+x.toFixed(2)).toLocaleString('vi-VN'));
const pc = x => (x > 0 ? '+' : '') + (+x.toFixed(2)).toLocaleString('vi-VN') + '%';
const dstr = n => { const s = String(n); return `${s.slice(6)}/${s.slice(4, 6)}/${s.slice(0, 4)}`; };
const cls = x => x > 0 ? 'up' : x < 0 ? 'dn' : '';
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

let D, list = [], cur = null, range = 125, filt = 'Tất cả', grp = '', hz = 'tr', HL = null, tab = 'ma', nf = 'tp', nmax = 30;
const MY = 'Mã đang nắm giữ';
const LIQ = 50; // tỷ đồng/phiên, ngưỡng thanh khoản cao
const ORDER = { 'MUA': 0, 'SẮP XANH': 1, 'NẮM GIỮ': 2, 'BÁN': 3, 'ĐỨNG NGOÀI': 4 };
const NAMES = { VNINDEX: 'VN-Index', VN30: 'VN30', HNX: 'HNX-Index', UPCOM: 'UPCoM-Index' };

async function load() {
  const r = await fetch('data.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('Không tải được dữ liệu');
  const rd = r.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; $('load').textContent = `Đang tải dữ liệu giá... ${(got / 1048576).toFixed(1)} MB`; }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(buf));
}

function init(d) {
  setData(d);
  hz = Signals.H[store.get('sx-hz')] ? store.get('sx-hz') : 'tr';
  reanalyze();
  HL = marketHealth();
  $('load').remove();
  if (d.check) { $('doi-chieu').hidden = false; check(d.check); }
  show(/^#ma-/.test(location.hash) || !['loc', 'tin', 'tt'].includes(store.get('sx-tab')) ? 'ma' : store.get('sx-tab'), false);
  hzUI(); summary(); sectors(); bars(); filterUI(); canh(); greens(); strong(); newsTab();
  $('syms').innerHTML = [...list].sort((p, q) => (q.g === 'Chỉ số') - (p.g === 'Chỉ số') || q.big - p.big || q.liq - p.liq).map(i => `<option value="${esc(i.s)}">${esc(NAMES[i.s] || i.g)}</option>`).join('');
  const start = (location.hash.match(/^#ma-([A-Z0-9]+)$/) || [])[1] || store.get('sx-sym') || 'VNINDEX';
  pick(list.find(i => i.s === start) ? start : 'VNINDEX', false);
}

function setData(d) {
  D = d;
  const V = new Set(d.vn100 || []);
  list = Object.entries(d.stocks).map(([s, x]) => {
    const k = Math.min(20, x.c.length), liq = x.c.slice(-k).reduce((t, c, j) => t + c * x.v[x.v.length - k + j], 0) / k / 1e6;
    const n = x.c.length, val = j => x.c[j] * x.v[j], m20 = n > 21 ? x.c.slice(-21, -1).reduce((t, c, j) => t + c * x.v[n - 21 + j], 0) / 20 : 0;
    return { s, x, g: x.g, a: null, st: Signals.states(x), v100: V.has(s), liq, big: V.has(s) || liq >= LIQ, flow: m20 ? (val(n - 1) / m20 - 1) * 100 : 0 };
  });
}

// Nhận giá mới: tính lại tín hiệu và vẽ lại, giữ nguyên tab, mã, bộ lọc và vị trí đang xem
function refresh(d) {
  const open = $('info').querySelector('details')?.open, y = scrollY;
  setData(d); reanalyze(); HL = marketHealth();
  summary(); sectors(); bars(); renderFilter(); canh(); greens(); strong();
  cur = get(cur.s) || get('VNINDEX');
  info(); if (open) $('info').querySelector('details').open = true;
  draw(); renderFilter();
  if (scrollY !== y) scrollTo(0, y);
}

const stocks = () => list.filter(i => i.g !== 'Chỉ số');
const a0 = () => (list[0] || {}).a || { h: Signals.H[hz] };
const get = s => list.find(i => i.s === s);

function reanalyze() {
  for (const i of list) i.a = Signals.analyze(i.x, hz);
  Signals.rank(stocks());
  for (const i of stocks()) i.score = Signals.strength(i.st, i.a, i.flow);
}
function marketHealth() {
  const vn = get('VNINDEX'); if (!vn) return null;
  const st = stocks(), b = [];
  for (let k = 1; k <= 3; k++) {
    let u = 0, d = 0;
    for (const i of st) { const c = i.x.c, n = c.length; if (n <= k) continue; const ch = c[n - k] - c[n - k - 1]; if (ch > 0) u++; else if (ch < 0) d++; }
    if (u + d) b.push(u / (u + d));
  }
  let tv = 0, av = 0;
  for (const i of st) { const n = i.x.c.length; if (n < 22) continue; tv += i.x.c[n - 1] * i.x.v[n - 1]; for (let j = n - 21; j < n - 1; j++) av += i.x.c[j] * i.x.v[j] / 20; }
  const breadth3 = b.reduce((t, x) => t + x, 0) / Math.max(1, b.length);
  return { ...Signals.health({ st: vn.st, breadth3, liqRatio: av ? tv / av : 0, foreign: D.foreignNetHOSE }), breadth3, breadth1: b[0], liqRatio: av ? tv / av : 0 };
}
function zoneTags(st) {
  return Object.entries(Signals.H).map(([k, h]) => `<span class="ztag ${st[k].zone > 0 ? 'g' : 'r'}" title="${h.name}: ${st[k].zone > 0 ? 'Xanh' : 'Đỏ'} ${st[k].sessions} phiên">${h.short}</span>`).join('');
}
function hzUI() {
  $('hz').innerHTML = Object.values(Signals.H).map(h => `<button data-h="${h.key}" class="${h.key === hz ? 'on' : ''}" title="${h.name}, đường nền SMA${h.base}">${h.key === 'tr' ? 'Trend' : h.key === 'dh' ? 'Dài hạn' : 'T+'}</button>`).join('');
}

function summary() {
  const vn = get('VNINDEX'), st = stocks(), g = st.filter(i => i.a.zone > 0).length;
  if (!vn) return;
  const a = vn.a, gz = a.zone > 0, el = $('status');
  el.hidden = false; el.className = 'status' + (gz ? ' g' : '') + (tab === 'tt' ? ' off' : '');
  el.innerHTML = `<span class="big">VN-Index <b>${f2(a.price)}</b> <b class="${cls(a.pct)}">${pc(a.pct)}</b></span>
    <span>Vùng <b class="${gz ? 'up' : 'dn'}">${gz ? 'Xanh' : 'Đỏ'}</b> ${a.sessions} phiên</span>
    ${HL ? `<span>Sức khỏe <b>${HL.score}/100</b> ${HL.label}<span class="al"> · tỷ trọng gợi ý <b>${HL.alloc}</b></span></span>` : ''}<span class="go">Chi tiết ›</span>`;
  const k = [];
  for (const s of ['VNINDEX', 'VN30', 'HNX']) { const i = get(s); if (i) k.push([f2(i.a.price), `${NAMES[s]} <span class="${cls(i.a.pct)}">${pc(i.a.pct)}</span>`, i.a.zone > 0 ? 'up' : 'dn']); }
  k.push([`${g} / ${st.length - g}`, `Mã Xanh / Đỏ (${a0().h.short})`, '']);
  k.push([st.filter(i => i.a.signal === 'MUA' && i.big).length, 'MUA mới (VN100, thanh khoản cao)', 'up']);
  k.push([f2(D.foreignNetHOSE) + ' tỷ', 'Khối ngoại ròng HOSE', cls(D.foreignNetHOSE)]);
  const adv = gz ? `Đường giữ xu hướng ${f2(a.stopNow)}. Tín hiệu MUA thuận lợi hơn khi thị trường đồng thuận.`
    : `Cần đóng cửa trên ${f2(a.stopNow)} để chuyển Xanh. Hạn chế giải ngân, không mua đuổi, ưu tiên mã T+0, T+1 thuộc nhóm ngành mạnh và cắt lỗ đúng giá.`;
  $('health').innerHTML = `<div class="health">${HL ? `<div class="score ${HL.score >= 40 ? 'up' : 'dn'}">${HL.score}<small>/100</small></div>` : '<div></div>'}
    <ul><li><b>Sức khỏe thị trường${HL ? ': ' + HL.label : ''}</b>${HL ? ` · tỷ trọng vốn gợi ý <b>${HL.alloc}</b>` : ''}</li>
    <li>VN-Index ${zoneTags(vn.st)} vùng <b class="${gz ? 'up' : 'dn'}">${gz ? 'Xanh' : 'Đỏ'}</b> (${a.h.name}) ${a.sessions} phiên</li>
    ${HL ? `<li>Độ rộng TB 3 phiên ${Math.round(HL.breadth3 * 100)}% mã tăng · thanh khoản ${Math.round(HL.liqRatio * 100)}% TB 20 phiên</li>` : ''}</ul></div>
    <p class="sub" style="margin:10px 0 0">${adv}</p>
    <div class="mk">${k.map(([v, l, c]) => `<div><b class="${c}">${v}</b><span>${l}</span></div>`).join('')}</div>`;
}

function show(t, top = true) {
  tab = t; store.set('sx-tab', t);
  for (const x of ['ma', 'loc', 'tin', 'tt']) $('t-' + x).hidden = x !== t;
  document.querySelectorAll('#tabs [data-t]').forEach(b => { b.classList.toggle('on', b.dataset.t === t); b.setAttribute('aria-current', b.dataset.t === t ? 'page' : 'false'); });
  $('status').classList.toggle('off', t === 'tt');
  placeFilter();
  if (t === 'ma') draw();
  if (top) scrollTo({ top: 0 });
}
const wide = matchMedia('(min-width: 981px)');
// màn hình lớn: bộ lọc nằm cạnh biểu đồ, mở tab Lọc mã thì chuyển sang đó
function placeFilter() { (wide.matches && tab !== 'loc' ? $('ma-grid') : $('loc-slot')).appendChild($('filter')); }

function filterUI() {
  const opts = ['Tất cả', 'MUA', 'SẮP XANH', 'NẮM GIỮ', 'BÁN', 'ĐỨNG NGOÀI'];
  $('chips').innerHTML = `<button data-f="${MY}" class="my${filt === MY ? ' on' : ''}">${MY}</button>` + opts.map(o => `<button data-f="${o}" class="${o === filt ? 'on' : ''}">${o}</button>`).join('');
  $('grp').innerHTML = `<option value="">Tất cả nhóm ngành</option>` + D.sectors.map(s => `<option ${s === grp ? 'selected' : ''}>${esc(s)}</option>`).join('');
  renderFilter();
}
function renderFilter() {
  const my = filt === MY;
  $('hold').hidden = !my; $('grp').hidden = $('flist').hidden = my;
  if (my) { holdings(); return; }
  const rows = stocks().filter(i => (filt === 'Tất cả' || i.a.signal === filt) && (!grp || i.g === grp))
    .sort((p, q) => q.big - p.big || ORDER[p.a.signal] - ORDER[q.a.signal] || p.a.sessions - q.a.sessions || q.liq - p.liq);
  const firstSmall = rows.findIndex(i => !i.big);
  $('flt').innerHTML = rows.map((i, n) => (n === firstSmall ? `<tr class="div"><td colspan="5">Mã nhỏ, thanh khoản dưới ${LIQ} tỷ/phiên</td></tr>` : '') + `<tr class="row${i.big ? '' : ' sm'}${cur && cur.s === i.s ? ' sel' : ''}" data-s="${esc(i.s)}" title="Giá báo (giá chuyển màu) ${f2(i.a.flipPrice)} ngày ${dstr(i.a.flipDate)} · GTGD TB 20 phiên ${f2(i.liq)} tỷ"><td>${i.big ? `<b>${esc(i.s)}</b>` : esc(i.s)}${i.v100 ? '<sup class="v1">100</sup>' : ''}</td><td><span class="tag t-${i.a.signal.split(' ')[0]}">${i.a.signal}</span></td><td class="n">${f2(i.a.price)}</td><td class="n ${cls(i.a.pct)}">${f2(i.a.pct)}</td><td class="n">T+${i.a.sessions}</td></tr>`).join('')
    || `<tr><td colspan="5" style="color:var(--mute)">Không có mã nào khớp bộ lọc.</td></tr>`;
}

// ---------- Mã đang nắm giữ ----------
const lots = () => Portfolio.parse(store.get('sx-dm'));
const ACT = { 'BÁN': 0, 'MUA THÊM': 1, 'GIỮ': 2 }, ATAG = { 'BÁN': 't-BÁN', 'MUA THÊM': 't-MUA', 'GIỮ': 't-NẮM' };
const vnNow = () => new Date(Date.now() + 7 * 3600e3); // đọc bằng các hàm UTC
const money = k => { const a = Math.abs(k); return (k < 0 ? '-' : '') + (a >= 1e3 ? f2(a / 1e3) + ' triệu' : f2(Math.round(a)) + ' nghìn'); }; // k: nghìn đồng
function holdings() {
  const now = vnNow(), today = +now.toISOString().slice(0, 10).replace(/-/g, ''), min = now.getUTCHours() * 60 + now.getUTCMinutes();
  const vn = get('VNINDEX'), ss = vn ? vn.x.t : [];
  const rows = Portfolio.group(lots(), d => Portfolio.settled(d, ss, today, min)).map(g => {
    const i = get(g.s); if (!i) return g;
    const a = Signals.analyze(i.x, 'tp'), highs = [20, 60].map(k => Math.max(...i.x.h.slice(-k))).filter(h => h > a.price * 1.002);
    const ad = Portfolio.advise({ a, avg: g.avg, q: g.q, liq: i.liq, high: highs.length ? Math.min(...highs) : null, marketUp: !!vn && vn.st.tp.zone > 0 });
    return { ...g, a, ad, pct: (a.price / g.avg - 1) * 100, pl: a.price * g.q - g.cost };
  }).sort((p, q) => (p.ad ? ACT[p.ad.act] : 9) - (q.ad ? ACT[q.ad.act] : 9) || q.cost - p.cost);
  const ok = rows.filter(r => r.a), cost = ok.reduce((t, r) => t + r.cost, 0), pl = ok.reduce((t, r) => t + r.pl, 0);
  $('hsum').innerHTML = ok.length > 1 ? `<span>Giá trị <b>${money(cost + pl)}</b></span><span>Lãi/lỗ <b class="${cls(pl)}">${money(pl)} (${pc(pl / cost * 100)})</b></span>` : '';
  $('hlist').innerHTML = rows.map(r => {
    const lotBtns = `<div class="lots">${r.lots.map(l => `<button type="button" data-lot="${esc(l.id)}">Sửa: ${f2(l.q)} cp, giá ${f2(l.p)}, ${dstr(l.d).slice(0, 5)}</button>`).join('')}</div>`;
    if (!r.a) return `<div class="hc"><b>${esc(r.s)}</b><p class="mut">Web hiện không có dữ liệu giá của mã này.</p>${lotBtns}</div>`;
    const { a, ad } = r, wait = r.q - r.free, sell = ad.act === 'BÁN';
    const ship = !wait ? '' : sell ? (r.free ? `Bán được ngay ${f2(r.free)} cp, còn ${f2(wait)} cp chờ hàng về.` : 'Hàng chưa về nên chưa bán được. Khi về, nếu giá vẫn dưới mức này thì bán.')
      : `${f2(wait)} cp chưa về, bán được từ 13:00 phiên thứ 2 sau ngày mua.`;
    const ex = upcoming().find(e => e.s === r.s && ['DIVIDEND', 'STOCKDIV', 'KINDDIV'].includes(e.k) && r.lots.some(l => l.d < e.d));
    return `<div class="hc"><div class="top"><button type="button" data-s="${esc(r.s)}" aria-label="Xem biểu đồ ${esc(r.s)}">${esc(r.s)}</button><span class="tag ${ATAG[ad.act]}">${sell && !r.free ? 'BÁN KHI HÀNG VỀ' : ad.act}</span><span class="pl ${cls(r.pl)}">${pc(r.pct)}<br><small>${money(r.pl)}</small></span></div>
      <dl><div><dt>Giá mua</dt><dd>${f2(r.avg)}</dd></div><div><dt>Khối lượng</dt><dd>${f2(r.q)}</dd></div><div><dt>Hiện tại</dt><dd class="${cls(a.pct)}">${f2(a.price)}</dd></div></dl>
      <p>${ad.why}</p>${sell ? '' : `<p class="mut">Cắt lỗ ${f2(a.stopNow)} (${pc((a.stopNow / a.price - 1) * 100)})</p>`}${ship ? `<p class="mut">${ship}</p>` : ''}${ex ? `<p class="mut">${esc(EV[ex.k])} ${dstr(ex.d).slice(0, 5)}: giá sẽ bị điều chỉnh giảm, nhớ sửa lại giá mua sau ngày này.</p>` : ''}${lotBtns}</div>`;
  }).join('') || '<p class="sub">Chưa có mã nào. Nhập mã, giá mua và khối lượng để nhận gợi ý.</p>';
}
let editing = null; // id của lô đang sửa
function holdForm(l) {
  editing = l ? l.id : null;
  $('h-s').value = l ? l.s : cur && cur.g !== 'Chỉ số' && !lots().some(x => x.s === cur.s) ? cur.s : '';
  $('h-p').value = l ? String(l.p).replace('.', ',') : ''; $('h-q').value = l ? l.q : '';
  const today = vnNow().toISOString().slice(0, 10);
  $('h-d').max = today; $('h-d').value = l ? String(l.d).replace(/(....)(..)(..)/, '$1-$2-$3') : today;
  $('herr').textContent = ''; $('hdel').hidden = !l; $('hform').hidden = false; $('hadd').hidden = true;
  $('hform').scrollIntoView({ block: 'nearest' }); $(l ? 'h-p' : 'h-s').focus();
}
function closeForm() { editing = null; $('hform').hidden = true; $('hadd').hidden = false; }
function saveLots(xs) {
  const t = JSON.stringify(xs); store.set('sx-dm', t);
  if (store.get('sx-dm') !== t) { for (const x of ['herr', 'hmsg']) $(x).textContent = 'Trình duyệt không cho lưu dữ liệu, hãy tắt chế độ ẩn danh rồi thử lại.'; return false; }
  navigator.storage?.persist?.().catch(() => {}); // xin trình duyệt đừng tự dọn
  closeForm(); holdings(); return true;
}

function sectors() {
  const rows = D.sectors.map(g => {
    const m = stocks().filter(i => i.g === g); if (!m.length) return null;
    const gr = m.filter(i => i.a.zone > 0).length;
    const pct = m.reduce((a, i) => a + i.a.pct, 0) / m.length;
    const val = m.reduce((a, i) => a + ((D.today[i.s] || [])[1] || 0), 0);
    const buy = m.filter(i => i.a.signal === 'MUA' && i.big).map(i => i.s);
    return { g, n: m.length, gr, pct, val, buy };
  }).filter(Boolean).sort((a, b) => b.gr / b.n - a.gr / a.n || b.pct - a.pct);
  const best = rows[0], worst = rows[rows.length - 1];
  $('sec-title').textContent = `Mạnh nhất ${best.g} (${best.gr}/${best.n} mã Xanh), yếu nhất ${worst.g}. `;
  $('sectors').innerHTML = rows.map(r => `<div class="sec" data-g="${esc(r.g)}" tabindex="0"><span><b>${esc(r.g)}</b><br><small>${r.gr}/${r.n} mã Xanh${r.buy.length ? ' · MUA mới: ' + esc(r.buy.join(', ')) : ''}</small></span>
    <div class="track" title="${Math.round(r.gr / r.n * 100)}% mã Xanh"><i style="width:${r.gr / r.n * 100}%"></i></div>
    <span class="${cls(r.pct)}" style="text-align:right;font-weight:700">${pc(r.pct)}</span><span style="text-align:right">${f2(Math.round(r.val))}</span></div>`).join('');
}

function pctBars(p, mx) {
  const w = Math.min(75, Math.abs(p) / mx * 75);
  return p < 0 ? `<div class="neg"><span class="dn">${pc(p)}</span><i style="width:${w}%"></i></div><div></div>`
    : `<div></div><div class="pos"><i style="width:${Math.max(w, 2)}%"></i><span class="up">${pc(p)}</span></div>`;
}
function barTable(el, rows, key, label) {
  const mx = Math.max(...rows.map(r => Math.abs(r[key])), 1), pm = Math.max(3, ...rows.map(r => Math.abs(r.p)));
  el.innerHTML = `<div class="r hd"><span>Mã</span><span>${label}</span><span style="text-align:right">Giá</span><span style="text-align:right">Giảm</span><span>Tăng</span></div>` +
    rows.map(r => `<div class="r" data-s="${esc(r.s)}"><b>${esc(r.s)}</b><div class="hb"><i style="width:${Math.abs(r[key]) / mx * 78}%"></i>${f2(Math.abs(r[key]))}</div><span style="text-align:right;color:var(--gold);font-weight:700">${f2(r.c)}</span>${pctBars(r.p, pm)}</div>`).join('');
}
function bars() {
  barTable($('topv'), D.topValue, 'val', 'Giá trị khớp (tỷ)');
  barTable($('fbuy'), D.foreignBuy, 'net', 'Top mua ròng (tỷ)');
  barTable($('fsell'), D.foreignSell, 'net', 'Top bán ròng (tỷ)');
  const b = D.foreignBuy[0], s = D.foreignSell[0];
  if (b && s) $('fo-title').textContent = `Khối ngoại ${D.foreignNetHOSE >= 0 ? 'mua' : 'bán'} ròng ${f2(Math.abs(D.foreignNetHOSE))} tỷ trên HOSE, gom mạnh nhất ${b.s}, xả mạnh nhất ${s.s}`;
}

function check(c) {
  const m = c.mismatch || [], src = c.sources || {}, exp = c.expected || {}, names = Object.keys(src);
  const down = names.filter(k => src[k] < 0.5 * (exp[k] || c.checked));
  $('ck-title').textContent = m.length ? `Đối chiếu dữ liệu: ${m.length}/${c.checked} mã lệch giá giữa các nguồn` : `Đối chiếu dữ liệu: ${c.checked} mã khớp giá giữa ${names.length + 1} nguồn`;
  const head = `<p style="margin:0 0 8px">Số mã mỗi nguồn trả về: ${names.map(k => `${esc(k)} ${src[k]}/${exp[k] || c.checked}`).join(' · ')}.${down.length ? ` <b class="dn">Không lấy được dữ liệu từ ${esc(down.join(', '))}, có thể nguồn đang chặn.</b>` : ''}</p>`;
  $('ck').innerHTML = head + (m.length ? `<table><thead><tr><th>Mã</th><th class="n">VNDirect</th>${names.map(k => `<th class="n">${esc(k)}</th>`).join('')}<th>Ghi chú</th></tr></thead><tbody>` +
    m.map(r => `<tr class="row" data-s="${esc(r.s)}"><td><b>${esc(r.s)}</b></td><td class="n">${f2(r.vnd)}</td>${names.map(k => `<td class="n">${f2(r[k] ?? r[k.toLowerCase()])}</td>`).join('')}<td>${esc(r.note)}</td></tr>`).join('') + '</tbody></table>' : '');
}

function pick(s, scroll = true) {
  const i = get(s); if (!i) return;
  cur = i; $('sym').value = s; store.set('sx-sym', s);
  if (history.replaceState) try { history.replaceState(null, '', '#ma-' + s); } catch {}
  if (tab !== 'ma' && scroll) show('ma');
  info(); stockNews(); draw(); renderFilter();
  if (scroll) scrollTo({ top: 0 });
}

function info() {
  const { s, a } = cur, g = a.zone > 0, z = g ? 'Xanh' : 'Đỏ', zc = g ? 'up' : 'dn';
  const chgL = g ? (a.chg >= 0 ? 'đã tăng' : 'đang giảm') : (a.chg <= 0 ? 'tránh giảm' : 'từ lúc Đỏ');
  const kv = [['Ngày hiện tại', dstr(cur.x.t[cur.x.t.length - 1])], ['RSI(14)', a.rsi.toFixed(0)],
    ['Kháng cự', a.res.length ? a.res.map(f2).join(' · ') : '-'], ['Hỗ trợ', a.sup.length ? a.sup.map(f2).join(' · ') : '-']];
  if (cur.g !== 'Chỉ số') kv.push(['GTGD TB 20 phiên', f2(cur.liq) + ' tỷ'], ['Dòng tiền so TB 20 phiên', `<b class="${cls(cur.flow)}">${pc(cur.flow)}</b>`]);
  if (cur.score != null) kv.push(['Điểm sức mạnh', `<b>${f2(cur.score)}/100</b> ${Signals.strengthLabel(cur.score)}`]);
  kv.push(...fundKV(s));
  $('info').innerHTML = `
  <div class="head"><span class="nm">${esc(NAMES[s] || s)}</span><span class="px">${f2(a.price)}<span class="${cls(a.pct)}">${pc(a.pct)}</span></span>
    <span class="tg"><span class="tag t-${a.signal.split(' ')[0]}">${a.signal}</span>${zoneTags(cur.st)}<small>${esc(cur.g)}${cur.v100 ? ' · VN100' : ''}</small></span></div>
  <div class="facts">
    <div><small>${g ? 'Chốt lãi / cắt lỗ' : 'Cân nhắc ở ngoài'}</small><strong style="color:var(--gold)">${f2(a.stopNow)}</strong><em>SMA${a.h.base}</em></div>
    <div><small>Giá chuyển ${z}</small><strong class="${zc}">${f2(a.flipPrice)}</strong><em>${dstr(a.flipDate)}</em></div>
    <div><small>${g ? 'Nắm giữ' : 'Đứng ngoài'}</small><strong class="${zc}">${a.sessions} phiên</strong><em>${chgL} <b class="${cls(a.chg)}">${pc(a.chg)}</b></em></div>
    <div><small>${g ? 'Mục tiêu' : 'Vùng có thể tạo đáy'}</small><strong style="color:var(--claret);font-size:15px">${a.levels.map(f2).join(' · ')}</strong></div>
  </div>
  <details class="more"><summary>Thêm chỉ số</summary><div class="kvs">${kv.map(([k, v]) => `<div><span>${k}</span><span style="color:var(--ink);text-align:right">${v}</span></div>`).join('')}</div></details>`;
}

function fundKV(s) {
  const f = (D.fund || {})[s]; if (!f) return [];
  return [['Vốn hóa', f.mc != null ? f2(f.mc) + ' nghìn tỷ' : null], ['P/E', f.pe], ['P/B', f.pb], ['ROE', f.roe != null ? f2(f.roe) + '%' : null], ['Cổ tức', f.dy != null ? f2(f.dy) + '%' : null], ['Sở hữu NN', f.nn != null ? f2(f.nn) + '%' : null]]
    .filter(([, v]) => v != null).map(([k, v]) => [k, typeof v === 'number' ? f2(v) : esc(v)]);
}

// ---------- Canh chuyển Xanh hôm nay ----------
let cwAll = false;
function canh() {
  const last = +D.date.replace(/-/g, ''), live = D.live ? D.inSession : Live.lastFinal(D) !== last, day = live ? last : 0;
  const lim = s => (D.limits || {})[s] || {}, vn = get('VNINDEX');
  const xs = stocks().map(i => ({ i, w: Watch.check(i.x, 'tp', day, lim(i.s).floor) })).filter(r => r.w);
  const green = live ? xs.filter(r => r.w.state === 'xanh').sort((p, q) => q.i.big - p.i.big || p.w.left - q.w.left) : [];
  const near = xs.filter(r => r.w.state === 'cho' && r.w.left <= Watch.NEAR && !(live && lim(r.i.s).ceil && r.w.need > lim(r.i.s).ceil))
    .sort((p, q) => q.i.big - p.i.big || p.w.left - q.w.left);
  const big = near.filter(r => r.i.big), first = big.slice(0, 10), rest = near.length - first.length;
  const row = ({ i, w }) => { const g = w.state === 'xanh';
    return `<button type="button" class="cw${g ? ' g' : ''}" data-s="${esc(i.s)}"><span><b>${esc(i.s)}</b><small>Tiền ${Math.round(Math.max(0, i.flow + 100))}% TB${i.big ? '' : ' · mã nhỏ'}</small></span><span>${f2(w.price)}<small class="${cls(i.a.pct)}">${pc(i.a.pct)}</small></span><b>${f2(w.need)}</b><span class="${g ? 'up' : ''}"><b>${g ? (w.left > 0 ? 'sát mức' : f2(-w.left) + '%') : f2(Math.max(0, w.left)) + '%'}</b></span></button>`; };
  const head = (a, b) => `<div class="cw hd"><span>Mã</span><span>Giá</span><span>${a}</span><span>${b}</span></div>`;
  const m = vnNow().getUTCHours() * 60 + vnNow().getUTCMinutes();
  $('canh-t').textContent = live ? 'Canh chuyển Xanh hôm nay' : 'Canh chuyển Xanh phiên tới';
  $('canh-sub').innerHTML = (live ? (!D.live ? `Giá lưu lúc ${esc(D.built)}, đang chờ giá mới.` : m < 855 ? 'Còn sớm, mã Xanh lúc này có thể đảo lại. Nên quyết định từ 14:15.' : m < 885 ? '<b>Đang là giờ canh.</b> Ưu tiên mã còn giữ trên mức cần vượt.' : 'Phiên khớp lệnh đã xong, chờ giá chốt.') : `Tính từ giá đóng cửa ${dstr(last).slice(0, 5)}. Trong phiên, giá tự cập nhật mỗi phút.`)
    + (vn ? ` VN-Index đang <b class="${vn.st.tp.zone > 0 ? 'up">Xanh' : 'dn">Đỏ'}</b> khung T+.` : '') + ' Tiền: giá trị giao dịch so với trung bình 20 phiên.';
  $('canh').innerHTML = (live ? `<div><h3 class="cwh">Vừa chuyển Xanh (${green.length})</h3>` + (green.length ? head('Cần giữ từ', 'Còn dư') + green.map(row).join('') : '<p class="sub">Chưa có mã nào chuyển Xanh hôm nay.</p>') + '</div>' : '')
    + `<div><h3 class="cwh">Sắp Xanh (${near.length})</h3>` + (near.length ? head('Đóng cửa từ', 'Còn cách') + (cwAll ? near : first).map(row).join('') : '<p class="sub">Không có mã nào cách mức chuyển Xanh dưới 3%.</p>')
    + (rest > 0 ? `<button type="button" id="cwmore">${cwAll ? 'Thu gọn' : `Xem thêm ${rest} mã`}</button>` : '') + '</div>';
}

function greens() {
  const last = D.date.replace(/-/g, '');
  const cols = Object.values(Signals.H).map(h => {
    const xs = stocks().filter(i => i.st[h.key].fresh && i.st[h.key].zone > 0 && String(i.x.t[i.x.t.length - 1]) === last).sort((p, q) => q.big - p.big || q.liq - p.liq);
    return `<div class="gcol g-${h.key}"><h3>${h.name} <small>SMA${h.base} · ${xs.length} mã</small></h3><div>${xs.map(i => `<span class="chip${i.big ? '' : ' sm'}" data-s="${esc(i.s)}" title="Giá báo ${f2(i.st[h.key].flipPrice)}">${esc(i.s)}${i.flow > 100 ? ' <i>$</i>' : ''}</span>`).join('') || '<small>Chưa có mã nào chuyển Xanh phiên này.</small>'}</div></div>`;
  });
  $('greens').innerHTML = cols.join('');
}
function strong() {
  const xs = stocks().filter(i => i.big).sort((p, q) => q.score - p.score).slice(0, 10);
  $('strong').innerHTML = xs.map((i, n) => `<div class="srow" data-s="${esc(i.s)}" tabindex="0"><span class="rk">#${n + 1}</span>
    <span><b>${esc(i.s)}</b><small class="${cls(i.a.pct)}">${pc(i.a.pct)}</small></span>
    <span>${zoneTags(i.st)}<span class="meta2">${esc(i.g)} · dòng tiền <b class="${cls(i.flow)}">${pc(i.flow)}</b></span><div class="sbar"><i style="width:${i.score}%"></i></div></span>
    <span class="sc">${f2(i.score)}<small>/100</small><small style="display:block;font-weight:600">${Signals.strengthLabel(i.score)}</small></span></div>`).join('');
}

// ---------- Tin tức ----------
const isTP = i => i.g !== 'Chỉ số' && i.st.tp.zone > 0;
const EV = { DIVIDEND: 'GDKHQ cổ tức tiền', STOCKDIV: 'GDKHQ cổ tức cổ phiếu', KINDDIV: 'GDKHQ cổ phiếu thưởng', LISTED: 'Cổ phiếu bổ sung giao dịch', MEETING: 'Họp ĐHCĐ', meetingRight: 'Chốt quyền dự ĐHCĐ' };
function upcoming() {
  const t = new Date(), today = t.getFullYear() * 10000 + (t.getMonth() + 1) * 100 + t.getDate();
  return (D.events || []).filter(e => e.d >= today && get(e.s));
}
function newsWhen(n) { const s = String(n), h = s.slice(8); return `${s.slice(6, 8)}/${s.slice(4, 6)}${h === '0000' ? '' : ` ${h.slice(0, 2)}:${h.slice(2)}`}`; }
function newsRow([w, t, u, src, kind], s) {
  const title = /^https:\/\//.test(u) ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : esc(t);
  return `<div class="nr">${s ? `<button class="nc${isTP(get(s)) ? ' g' : ''}" data-s="${esc(s)}" aria-label="Xem biểu đồ ${esc(s)}">${esc(s)}</button>` : ''}<div>${title}<small>${newsWhen(w)} · ${esc(src)}${kind ? ` · <b>${esc(kind)}</b>` : ''}</small></div></div>`;
}
function evRow(e, s) {
  return `<div class="nr">${s ? `<button class="nc${isTP(get(s)) ? ' g' : ''}" data-s="${esc(s)}" aria-label="Xem biểu đồ ${esc(s)}">${esc(s)}</button>` : ''}<div><b>${dstr(e.d).slice(0, 5)}</b> ${esc(EV[e.k] || e.t)}<small>${esc(e.n)}${e.pay ? ` · trả ngày ${dstr(e.pay)}` : ''}</small></div></div>`;
}
function newsTab() {
  const ok = { tp: isTP, v100: i => i.v100, all: () => true }[nf];
  const opts = { tp: 'Đang Xanh T+', v100: 'VN100', all: 'Tất cả' };
  $('nchips').innerHTML = Object.entries(opts).map(([k, v]) => `<button data-n="${k}" class="${k === nf ? 'on' : ''}">${v}</button>`).join('');
  const ev = upcoming().filter(e => ok(get(e.s)));
  $('events').innerHTML = ev.length ? `<details class="more"${nf === 'tp' ? ' open' : ''}><summary>Sự kiện sắp tới (${ev.length})</summary>${ev.map(e => evRow(e, e.s)).join('')}</details>` : '';
  const rows = Object.entries(D.news || {}).filter(([s]) => get(s) && ok(get(s))).flatMap(([s, xs]) => xs.map(r => [r, s])).sort((p, q) => q[0][0] - p[0][0]);
  $('news').innerHTML = rows.slice(0, nmax).map(([r, s]) => newsRow(r, s)).join('') + (rows.length > nmax ? `<button id="nmore">Xem thêm (${rows.length - nmax})</button>` : '')
    || '<p class="sub" style="margin:0">Chưa có tin nào cho nhóm mã này.</p>';
}
function stockNews() {
  const s = cur.s, xs = (D.news || {})[s] || [], ev = upcoming().filter(e => e.s === s), el = $('snews');
  el.hidden = cur.g === 'Chỉ số' || !D.news;
  if (el.hidden) { el.innerHTML = ''; return; }
  el.innerHTML = `<h3>Tin tức ${esc(s)}</h3>${ev.map(e => evRow(e)).join('')}${xs.slice(0, 3).map(r => newsRow(r)).join('')}${xs.length > 3 ? `<details class="more"><summary>Thêm ${xs.length - 3} tin</summary>${xs.slice(3).map(r => newsRow(r)).join('')}</details>` : ''}${xs.length || ev.length ? '' : '<p class="sub" style="margin:0">Không có tin trong 45 ngày qua.</p>'}`;
}

// ---------- Biểu đồ ----------
const cv = $('cv'), ctx = cv.getContext('2d'), tip = $('tip');
let C = {}, geo = null, hover = -1;
function colors() {
  const p = document.createElement('i'); document.body.appendChild(p);
  const rd = v => { p.style.color = `var(${v})`; return getComputedStyle(p).color; };
  C = { up: rd('--up'), dn: rd('--dn'), upbg: rd('--upbg'), dnbg: rd('--dnbg'), ink: rd('--ink'), mute: rd('--mute'), line: rd('--line'), gold: rd('--gold'), card: rd('--card') };
  p.remove();
}
function draw() {
  if (!cur) return;
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = W < 600 ? 420 : 540;
  if (!W) return;
  cv.style.height = H + 'px'; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const { x, a } = cur, n = x.c.length, s0 = Math.max(0, n - range), N = n - s0;
  const R = 60, pw = W - R, gap = pw / (N + 2), bw = Math.max(1, gap * 0.65);
  const pT = 8, pB = H * 0.66, vT = pB + 14, vB = H * 0.80, rT = vB + 10, rB = H - 22;
  let lo = Infinity, hi = -Infinity;
  for (let i = s0; i < n; i++) { lo = Math.min(lo, x.l[i], a.lo[i]); hi = Math.max(hi, x.h[i], a.up[i]); }
  const pad = (hi - lo) * 0.06; lo -= pad; hi += pad;
  const X = i => (i - s0 + 1) * gap, Y = p => pT + (hi - p) / (hi - lo) * (pB - pT);
  geo = { s0, n, gap, X, R, W };
  ctx.font = '11px "Libre Franklin",sans-serif'; ctx.textBaseline = 'middle';
  // lưới giá
  const step = nice((hi - lo) / 6);
  ctx.strokeStyle = C.line; ctx.fillStyle = C.mute; ctx.lineWidth = 1;
  for (let p = Math.ceil(lo / step) * step; p < hi; p += step) { const y = Math.round(Y(p)) + .5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(pw, y); ctx.stroke(); ctx.fillText(f2(p), pw + 6, y); }
  // vùng Xanh / Đỏ (dải quanh EMA20)
  let i = s0;
  while (i < n) {
    let j = i; while (j + 1 < n && a.dir[j + 1] === a.dir[i]) j++;
    const b = Math.max(s0, i - 1);
    ctx.beginPath();
    for (let k = b; k <= j; k++) ctx.lineTo(X(k), Y(a.up[k]));
    for (let k = j; k >= b; k--) ctx.lineTo(X(k), Y(a.lo[k]));
    ctx.closePath(); ctx.fillStyle = a.dir[i] > 0 ? C.upbg : C.dnbg; ctx.globalAlpha = .85; ctx.fill(); ctx.globalAlpha = 1;
    // đường chốt lãi / cắt lỗ
    ctx.beginPath(); for (let k = i; k <= j; k++) ctx.lineTo(X(k), Y(a.stop[k]));
    ctx.strokeStyle = C.gold; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
    i = j + 1;
  }
  // EMA
  for (const [arr, col] of [[a.e5, '#e5484d'], [a.h.base === 20 ? a.s10 : a.s20, '#3e63dd']]) { ctx.beginPath(); for (let k = s0; k < n; k++) ctx.lineTo(X(k), Y(arr[k])); ctx.strokeStyle = col; ctx.lineWidth = 1.3; ctx.stroke(); }
  // nến
  for (let k = s0; k < n; k++) {
    const u = x.c[k] >= x.o[k], col = u ? C.up : C.dn, cx = Math.round(X(k)) + .5;
    ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(cx, Y(x.h[k])); ctx.lineTo(cx, Y(x.l[k])); ctx.stroke();
    const yo = Y(x.o[k]), yc = Y(x.c[k]); ctx.fillRect(cx - bw / 2, Math.min(yo, yc), bw, Math.max(1, Math.abs(yc - yo)));
  }
  // nhãn chuyển màu
  ctx.font = 'bold 11px "Libre Franklin",sans-serif'; ctx.textAlign = 'center';
  for (const k of a.flips) {
    if (k < s0) continue;
    const g = a.dir[k] > 0, t = `${g ? 'XANH' : 'ĐỎ'} ${f2(x.o[k])}`, tw = ctx.measureText(t).width + 10;
    let y = g ? Y(x.l[k]) + 16 : Y(x.h[k]) - 16; y = Math.min(Math.max(y, pT + 9), pB - 9);
    const cx = Math.min(Math.max(X(k), tw / 2), pw - tw / 2);
    ctx.fillStyle = g ? '#1d4ed8' : '#d1213a'; ctx.fillRect(cx - tw / 2, y - 9, tw, 18);
    ctx.fillStyle = '#fff'; ctx.fillText(t, cx, y + .5);
  }
  ctx.textAlign = 'left'; ctx.font = '11px "Libre Franklin",sans-serif';
  // giá hiện tại
  const yc = Y(x.c[n - 1]), last = a.zone > 0 ? C.up : C.dn;
  ctx.setLineDash([3, 3]); ctx.strokeStyle = last; ctx.beginPath(); ctx.moveTo(0, yc); ctx.lineTo(pw, yc); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = last; ctx.fillRect(pw + 1, yc - 9, R - 2, 18); ctx.fillStyle = '#fff'; ctx.font = 'bold 11px "Libre Franklin",sans-serif'; ctx.fillText(f2(x.c[n - 1]), pw + 5, yc + .5);
  const ys = Y(a.stopNow);
  if (Math.abs(ys - yc) > 18) { ctx.fillStyle = C.gold; ctx.fillRect(pw + 1, ys - 9, R - 2, 18); ctx.fillStyle = '#fff'; ctx.fillText(f2(a.stopNow), pw + 5, ys + .5); }
  ctx.font = '11px "Libre Franklin",sans-serif';
  // khối lượng
  let vm = 0; for (let k = s0; k < n; k++) vm = Math.max(vm, x.v[k]);
  for (let k = s0; k < n; k++) { const h = x.v[k] / vm * (vB - vT); ctx.fillStyle = x.c[k] >= (x.c[k - 1] ?? x.o[k]) ? C.up : C.dn; ctx.globalAlpha = .75; ctx.fillRect(X(k) - bw / 2, vB - h, bw, h); }
  ctx.globalAlpha = 1; ctx.fillStyle = C.mute; ctx.fillText('KL ' + vol(vm), pw + 6, vT + 6);
  // RSI
  ctx.strokeStyle = C.line;
  for (const lv of [30, 50, 70]) { const y = rB - lv / 100 * (rB - rT); ctx.setLineDash(lv === 50 ? [] : [3, 3]); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(pw, y); ctx.stroke(); ctx.fillStyle = C.mute; ctx.fillText(lv, pw + 6, y); }
  ctx.setLineDash([]); ctx.beginPath(); for (let k = s0; k < n; k++) ctx.lineTo(X(k), rB - a.R[k] / 100 * (rB - rT)); ctx.strokeStyle = '#8e4ec6'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.fillStyle = '#8e4ec6'; ctx.fillText('RSI ' + a.R[n - 1].toFixed(0), 4, rT + 6);
  // trục thời gian
  ctx.fillStyle = C.mute; ctx.textAlign = 'center'; let pm = '', lx = -99;
  for (let k = s0; k < n; k++) { const m = String(x.t[k]).slice(0, 6); if (m !== pm && k > s0 + 2 && X(k) - lx > 56) { lx = X(k); const t = `${m.slice(4)}/${m.slice(0, 4)}`; ctx.fillText(t, X(k), H - 9); ctx.strokeStyle = C.line; ctx.beginPath(); ctx.moveTo(X(k), pB + 2); ctx.lineTo(X(k), H - 20); ctx.stroke(); } pm = m; }
  ctx.textAlign = 'left';
  if (hover >= s0) { ctx.strokeStyle = C.mute; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(X(hover), 0); ctx.lineTo(X(hover), H - 20); ctx.stroke(); ctx.setLineDash([]); }
}
function nice(v) { const p = 10 ** Math.floor(Math.log10(v)), m = v / p; return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p; }
function vol(v) { return v >= 1e6 ? (v / 1e6).toFixed(1) + 'tr' : v >= 1e3 ? (v / 1e3).toFixed(0) + 'k' : v; }

function onMove(e) {
  if (!geo) return;
  const r = cv.getBoundingClientRect(), mx = e.clientX - r.left;
  const k = Math.round(mx / geo.gap) - 1 + geo.s0;
  if (mx > geo.W - geo.R || k < geo.s0 || k >= geo.n) { hover = -1; tip.style.display = 'none'; draw(); return; }
  hover = k; draw();
  const x = cur.x, ch = k ? (x.c[k] / x.c[k - 1] - 1) * 100 : 0;
  tip.innerHTML = `${dstr(x.t[k])} · vùng ${cur.a.dir[k] > 0 ? 'Xanh' : 'Đỏ'}<br>Mở ${f2(x.o[k])} Cao ${f2(x.h[k])} Thấp ${f2(x.l[k])}<br>Đóng <b>${f2(x.c[k])}</b> (${pc(ch)}) · KL ${vol(x.v[k])}`;
  tip.style.display = 'block';
  const tx = geo.X(k) + 14, tw = tip.offsetWidth;
  tip.style.left = (tx + tw > geo.W ? geo.X(k) - tw - 14 : tx) + 'px'; tip.style.top = '10px';
}

// ---------- Sự kiện ----------
cv.addEventListener('pointermove', onMove);
cv.addEventListener('pointerleave', () => { hover = -1; tip.style.display = 'none'; draw(); });
const ro = new ResizeObserver(() => draw()); ro.observe(cv);
document.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => {
  range = +b.dataset.r; document.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', x === b)); draw();
}));
$('sym').addEventListener('change', e => { const v = e.target.value.trim().toUpperCase(); if (get(v)) pick(v, false); else e.target.value = cur ? cur.s : ''; });
$('sym').addEventListener('keydown', e => { if (e.key === 'Enter') e.target.dispatchEvent(new Event('change')); });
function setHz(h) { hz = h; store.set('sx-hz', hz); reanalyze(); hzUI(); summary(); sectors(); filterUI(); canh(); greens(); strong(); }
$('hz').addEventListener('click', e => { const b = e.target.closest('[data-h]'); if (!b || b.dataset.h === hz) return; setHz(b.dataset.h); if (cur) pick(cur.s, false); });
$('chips').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; filt = b.dataset.f; filterUI(); });
$('canh').addEventListener('click', e => {
  if (e.target.id === 'cwmore') { cwAll = !cwAll; canh(); return; }
  const r = e.target.closest('[data-s]'); if (!r) return;
  if (hz !== 'tp') setHz('tp'); // mục này tính theo T+, nên mở biểu đồ cũng ở khung T+
  pick(r.dataset.s);
});
$('hadd').addEventListener('click', () => holdForm());
$('hcancel').addEventListener('click', closeForm);
$('hdel').addEventListener('click', () => saveLots(lots().filter(l => l.id !== editing)));
$('hlist').addEventListener('click', e => {
  const b = e.target.closest('[data-lot]'), r = e.target.closest('[data-s]');
  if (b) { const l = lots().find(x => x.id === b.dataset.lot); if (l) holdForm(l); } else if (r) pick(r.dataset.s, !wide.matches || tab !== 'ma');
});
const moveMsg = (t, bad) => { $('hmsg').textContent = t; $('hmsg').className = bad ? 'dn' : 'up'; };
const resetImport = () => { $('himport').textContent = 'Nhập danh mục'; delete $('himport').dataset.sure; };
$('hcopy').addEventListener('click', async () => {
  const xs = lots(); resetImport();
  if (!xs.length) { moveMsg('Máy này chưa có mã nào để sao chép.', true); return; }
  const code = Portfolio.encode(xs);
  try { await navigator.clipboard.writeText(code); moveMsg(`Đã sao chép ${xs.length} lần mua. Gửi đoạn mã sang máy kia rồi dán vào ô ở trên.`); }
  catch { $('hcode').value = code; $('hcode').select(); moveMsg('Trình duyệt chặn sao chép tự động. Hãy tự sao chép đoạn mã trong ô trên.', true); }
});
$('hcode').addEventListener('input', () => { resetImport(); $('hmsg').textContent = ''; });
$('himport').addEventListener('click', () => {
  const xs = Portfolio.decode($('hcode').value), old = lots(), b = $('himport');
  if (!xs) { resetImport(); moveMsg('Đoạn mã chưa đúng hoặc bị thiếu, hãy sao chép lại từ máy kia.', true); return; }
  if (old.length && Portfolio.encode(old) !== Portfolio.encode(xs) && !b.dataset.sure) {
    b.dataset.sure = '1'; b.textContent = 'Thay danh mục trên máy này';
    moveMsg(`Máy này đang có ${old.length} lần mua, sẽ bị thay bằng ${xs.length} lần mua trong đoạn mã. Bấm lần nữa để đồng ý.`, true); return;
  }
  resetImport();
  if (saveLots(xs)) { $('hcode').value = ''; moveMsg(`Đã nhập ${xs.length} lần mua vào máy này.`); }
});
$('hform').addEventListener('submit', e => {
  e.preventDefault();
  const s = $('h-s').value.trim().toUpperCase(), p = Portfolio.parsePrice($('h-p').value), q = Portfolio.parseQty($('h-q').value), day = $('h-d').value, d = +day.replace(/-/g, ''), i = get(s);
  const wd = new Date(day + 'T00:00:00Z').getUTCDay();
  const err = !i || i.g === 'Chỉ số' ? `Web chưa có dữ liệu mã ${s}.` : !p ? 'Giá mua chưa đúng, ví dụ 25,35.' : !q ? 'Khối lượng chưa đúng, ví dụ 500.'
    : !d || day > vnNow().toISOString().slice(0, 10) ? 'Ngày mua chưa đúng.' : wd === 0 || wd === 6 ? 'Ngày mua rơi vào cuối tuần, sàn không giao dịch.' : '';
  if (err) { $('herr').textContent = err; return; }
  const xs = lots(), k = xs.findIndex(l => l.id === editing), lot = { id: k < 0 ? Date.now().toString(36) : editing, s, p, q, d };
  if (k < 0) xs.push(lot); else xs[k] = lot;
  saveLots(xs);
});
$('grp').addEventListener('change', e => { grp = e.target.value; renderFilter(); });
$('flt').addEventListener('click', e => { const r = e.target.closest('[data-s]'); if (r) pick(r.dataset.s, !wide.matches || tab !== 'ma'); });
for (const id of ['topv', 'fbuy', 'fsell', 'ck', 'greens', 'strong']) $(id).addEventListener('click', e => { const r = e.target.closest('[data-s]'); if (r && get(r.dataset.s)) pick(r.dataset.s); });
const secPick = e => { const r = e.target.closest('[data-g]'); if (!r) return; grp = r.dataset.g; filt = 'Tất cả'; filterUI(); if (wide.matches) { const m = stocks().filter(i => i.g === grp).sort((p, q) => ORDER[p.a.signal] - ORDER[q.a.signal])[0]; if (m) pick(m.s); } else show('loc'); };
$('tabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) show(b.dataset.t); });
$('status').addEventListener('click', () => show('tt'));
$('status').addEventListener('keydown', e => { if (e.key === 'Enter') show('tt'); });
$('nchips').addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (!b) return; nf = b.dataset.n; nmax = 30; newsTab(); });
$('t-tin').addEventListener('click', e => { if (e.target.id === 'nmore') { nmax += 30; newsTab(); return; } const r = e.target.closest('[data-s]'); if (r) pick(r.dataset.s); });
$('flowtab').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; for (const x of ['topv', 'fbuy', 'fsell']) $(x).hidden = x !== b.dataset.v; document.querySelectorAll('#flowtab button').forEach(x => x.classList.toggle('on', x === b)); });
$('strong').addEventListener('keydown', e => { const r = e.target.closest('[data-s]'); if (e.key === 'Enter' && r) pick(r.dataset.s); });
wide.addEventListener('change', placeFilter);
$('sectors').addEventListener('click', secPick);
$('sectors').addEventListener('keydown', e => { if (e.key === 'Enter') secPick(e); });
const recolor = () => { colors(); draw(); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);
const mo = new MutationObserver(recolor); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

// ---------- Giá trực tiếp ----------
const EVERY = 60e3, RELOAD = 3 * 3600e3; // nhịp lấy giá trong phiên; sau 3 giờ tải lại dữ liệu nền (tin tức, chỉ số cơ bản)
let feed = null, busy = false, lastOk = 0, baseAt = 0, wasOpen = false, fails = 0;
const hms = ms => new Date(ms).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour12: false });
function badge(cls, html) { $('live').className = 'live ' + cls; $('live').innerHTML = html; }
function snapshotNote() { return `Đang xem dữ liệu lưu lúc ${esc(D.built)}`; }

async function tick() {
  if (busy || !D) return;
  busy = true; $('live').classList.add('busy');
  try {
    if (Date.now() - baseAt > RELOAD) {
      const r = await fetch('data.json', { cache: 'no-cache' }).catch(() => null);
      if (r?.ok) { const d = await r.json(); feed = Live.create(d); newsFrom(d); baseAt = Date.now(); }
    }
    const u = await feed.update();
    lastOk = u.at; fails = 0; wasOpen = u.inSession;
    refresh(u.data);
    const day = dstr(D.date.replace(/-/g, '')), ph = Live.phase();
    if (u.inSession && ph === 'open') badge('ok', `<i></i>Trực tiếp <b>${hms(u.at)}</b>`);
    else badge('', `<i></i>${u.inSession ? 'Nghỉ trưa' : 'Ngoài giờ'} <b>${hms(u.at)}</b>`);
    $('meta').innerHTML = `Phiên ${day}` + (u.inSession ? ` · <b style="color:var(--gold)">Tạm tính</b>, tín hiệu có thể đổi khi đóng cửa${u.delayed ? ' · giá chậm khoảng 2 phút' : ''}` : ' · đã đóng cửa');
  } catch (e) {
    console.warn('Lỗi lấy giá', e); fails++;
    badge('err', `<i></i>${lastOk ? `Mất kết nối, giá lúc <b>${hms(lastOk)}</b>` : 'Chưa lấy được giá mới'}`);
    if (!lastOk) $('meta').textContent = snapshotNote();
  } finally { busy = false; $('live').classList.remove('busy'); schedule(); }
}
function newsFrom(d) { D = { ...D, news: d.news, events: d.events, built: d.built }; newsTab(); if (cur) stockNews(); }
let timer = 0;
function schedule() {
  clearTimeout(timer);
  if (document.hidden) return;
  const ph = Live.phase();
  // ngoài giờ giá không đổi: chỉ thăm lại thưa để bắt đầu phiên mới; lỗi liên tiếp thì giãn dần
  const wait = fails ? Math.min(EVERY * 2 ** (fails - 1), 300e3) : ph === 'open' ? EVERY : ph === 'lunch' || wasOpen ? 120e3 : 300e3;
  timer = setTimeout(tick, wait);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else if (Date.now() - lastOk > 15e3) tick(); else schedule(); });
addEventListener('online', () => { fails = 0; tick(); });
$('live').addEventListener('click', tick);

colors();
load().then(d => { init(d); feed = Live.create(d); baseAt = Date.now(); $('meta').textContent = snapshotNote(); $('live').hidden = false; badge('', '<i></i>Đang lấy giá mới'); return tick(); })
  .catch(err => { ($('load') || $('meta')).textContent = 'Lỗi tải dữ liệu: ' + err.message; });
}
