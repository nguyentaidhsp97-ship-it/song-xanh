const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), zlib = require('node:zlib');
const S = require('../site/signals.js'), W = require('../site/watch.js');
const seed = JSON.parse(zlib.gunzipSync(fs.readFileSync(__dirname + '/../tools/seed.json.gz')));

test('mức cần vượt khớp đúng tín hiệu Xanh: trên thì Xanh, thấp hơn một bước giá thì chưa', () => {
  let n = 0;
  for (const x of Object.values(seed.stocks).filter(x => x.g !== 'Chỉ số')) for (const hk of Object.keys(S.H)) {
    if (S.zones(x, S.H[hk]).dir.at(-1) > 0) continue;
    const zone = p => S.zones({ c: x.c.concat(p) }, S.H[hk]).dir.at(-1), w = W.check(x, hk, 0, 'HOSE');
    assert.equal(zone(w.need), 1); assert.equal(zone(w.need - W.tick(w.need, 'HOSE') - 1e-6), -1); n++;
  }
  assert.ok(n > 50);
});
test('bước giá', () => {
  assert.equal(W.above(9.871, 'HOSE'), 9.88); assert.equal(W.above(20, 'HOSE'), 20.05);
  assert.equal(W.above(61.23, 'HOSE'), 61.3); assert.equal(W.above(8.42, 'HNX'), 8.5);
});
test('trạng thái trong phiên và sau phiên', () => {
  const c = [...Array.from({ length: 30 }, (_, k) => 40 - k * 0.3)], t = c.map((_, k) => 20260101 + k);
  const x = (...more) => ({ t: t.concat(more.map((_, k) => 20260201 + k)), c: c.concat(more) });
  const w = W.check(x(), 'tp', 0, 'HOSE');
  assert.equal(w.state, 'cho');
  const up = W.check(x(w.need), 'tp', 20260201, 'HOSE');
  assert.equal(up.state, 'xanh'); assert.equal(up.need, w.need); assert.equal(up.left, 0);
  assert.equal(W.check(x(w.need - 0.1), 'tp', 20260201, 'HOSE').state, 'cho');
  assert.equal(W.check(x(w.need), 'tp', 0, 'HOSE'), null); // đã chốt phiên thì là mã Xanh, không còn phải canh
  assert.equal(W.check(x(), 'tp', 20260201, 'HOSE').need, w.need); // hôm nay chưa khớp lệnh
});
