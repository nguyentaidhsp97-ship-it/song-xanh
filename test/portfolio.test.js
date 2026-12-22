const test = require('node:test'), assert = require('node:assert');
const P = require('../site/portfolio.js');

test('đọc giá và khối lượng người dùng gõ', () => {
  for (const [v, x] of [['25', 25], ['25,35', 25.35], ['25.350', 25.35], ['25350', 25.35], ['', null], ['abc', null], ['-5', null], ['0', null]]) assert.equal(P.parsePrice(v), x, v);
  for (const [v, x] of [['100', 100], ['1.000', 1000], ['1,000', 1000], ['12.500', 12500], ['1.5', null], ['0', null], ['', null]]) assert.equal(P.parseQty(v), x, v);
});
test('dữ liệu lưu bị hỏng thì bỏ qua', () => {
  assert.deepEqual(P.parse('{'), []); assert.deepEqual(P.parse(null), []);
  assert.equal(P.parse('[null,{"s":"AAA","p":30,"q":500,"d":20261201},{"s":"X"}]').length, 1);
});
test('hàng về chiều T+2', () => {
  const ss = [20261221, 20261222, 20261223, 20261224];
  assert.equal(P.settled(20261222, ss, 20261224, 600), false);
  assert.equal(P.settled(20261222, ss, 20261224, 780), true);
  assert.equal(P.settled(20261222, ss, 20261225, 500), true);
  assert.equal(P.settled(20261223, ss, 20261224, 800), false);
  assert.equal(P.settled(20261221, ss, 20261224, 600), true);
});
test('gộp lô: giá bình quân và lượng đã về', () => {
  const [g] = P.group([{ s: 'AAA', p: 30, q: 100, d: 1 }, { s: 'AAA', p: 34, q: 300, d: 2 }], d => d === 1);
  assert.equal(g.avg, 33); assert.equal(g.q, 400); assert.equal(g.free, 100);
});
test('gợi ý', () => {
  const a = { price: 20, stopNow: 19.5, zone: 1, rsi: 60, sessions: 3 };
  const go = (o = {}, x = {}) => P.advise({ a: { ...a, ...o }, avg: 19, q: 1000, liq: 100, high: 22, marketUp: true, ...x });
  assert.equal(go().act, 'MUA THÊM'); assert.equal(go().add, 500);
  assert.equal(go({}, { q: 100 }).add, 100);
  assert.equal(go({ stopNow: 20.1 }).act, 'BÁN');
  assert.equal(go({}, { avg: 22 }).act, 'BÁN');
  assert.equal(go({ zone: -1 }).act, 'GIỮ');
  for (const [o, x] of [[{}, { marketUp: false }], [{}, { avg: 20.5 }], [{ rsi: 80 }], [{ sessions: 8 }], [{ stopNow: 18 }], [{}, { high: 20.1 }], [{}, { liq: 5 }]]) assert.equal(go(o, x).act, 'GIỮ');
});
test('mã chuyển danh mục giữa hai máy', () => {
  const xs = [{ id: 'a', s: 'AAA', p: 25.35, q: 500, d: 20261201 }, { id: 'b', s: 'BBB', p: 30, q: 100, d: 20261202 }], code = P.encode(xs);
  const bare = l => l.map(({ id, ...r }) => r);
  assert.deepEqual(bare(P.decode(code)), bare(xs));
  assert.deepEqual(bare(P.decode(`Mã của tôi:\n${code.slice(0, 20)}\n${code.slice(20)}\n`)), bare(xs));
  assert.equal(new Set(P.decode(code).map(l => l.id)).size, 2);
  for (const bad of ['', 'abc', code.slice(0, -1), code.slice(0, code.indexOf(';')), 'SX1:1:AAA,0,100,20261201', 'SX1:1:<b>,1,100,20261201']) assert.equal(P.decode(bad), null, bad);
});
