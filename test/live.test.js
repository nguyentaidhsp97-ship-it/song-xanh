const test = require('node:test'), assert = require('node:assert');
const Live = require('../site/live.js');
const vn = s => Date.parse(s + '+07:00');
const bar = (c, v = 100) => ({ adOpen: c, adHigh: c, adLow: c, adClose: c, nmVolume: v });
const x = { s: 'AAA', t: [20261217, 20261218, 20261221], o: [10, 11, 12], h: [10, 11, 12], l: [10, 11, 12], c: [10, 11, 12], v: [1, 1, 1] };

test('giờ giao dịch', () => {
  assert.equal(Live.phase(vn('2026-12-22T08:59:00')), 'closed');
  assert.equal(Live.phase(vn('2026-12-22T09:00:00')), 'open');
  assert.equal(Live.phase(vn('2026-12-22T12:00:00')), 'lunch');
  assert.equal(Live.phase(vn('2026-12-22T13:00:00')), 'open');
  assert.equal(Live.phase(vn('2026-12-22T15:05:00')), 'closed');
  assert.equal(Live.phase(vn('2026-12-20T10:00:00')), 'closed');
});
test('dữ liệu dựng giữa phiên thì phiên đó chưa chốt', () => {
  const b = built => Live.lastFinal({ date: '2026-12-21', built, stocks: { VNINDEX: x } });
  assert.equal(b('11:42 21/12/2026'), 20261218);
  assert.equal(b('15:42 21/12/2026'), 20261221);
  assert.equal(b('08:00 22/12/2026'), 20261221);
});
test('bù phiên thiếu, bỏ nến tạm', () => {
  const h = Live.history(x, 20261218, 20261222, { 20261218: { AAA: bar(11) }, 20261221: { AAA: bar(12.5) } });
  assert.deepEqual(h.t, [20261217, 20261218, 20261221]);
  assert.deepEqual(h.c, [10, 11, 12.5]);
  assert.deepEqual(x.c, [10, 11, 12]);
});
test('ngày GDKHQ: chỉnh lại giá quá khứ', () => {
  const h = Live.history(x, 20261221, 20261222, { 20261221: { AAA: bar(6) } });
  assert.deepEqual(h.c, [5, 5.5, 6]);
  assert.deepEqual(h.v, [1, 1, 1]);
});
test('mã không giao dịch thì không thêm nến', () => {
  const h = Live.history(x, 20261218, 20261222, { 20261218: { AAA: bar(11) }, 20261221: { AAA: bar(12, 0) } });
  assert.deepEqual(h.t, [20261217, 20261218]);
});
