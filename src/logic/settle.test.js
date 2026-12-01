import test from 'node:test';
import assert from 'node:assert/strict';
import { splitPayment, summarize, planTransfers, buildSettlement } from './settle.js';

const members = ['A', 'B', 'C', 'D'].map((id) => ({ id, name: id }));
const pay = (seq, amount, payerId, targetIds) => ({ id: `p${seq}`, seq, amount, payerId, targetIds });

test('割り切れない金額も合計が変わらない', () => {
  const s = splitPayment(pay(0, 1000, 'A', ['A', 'B', 'C']), ['A', 'B', 'C', 'D']);
  assert.equal([...s.values()].reduce((a, b) => a + b, 0), 1000);
  assert.deepEqual([...s.values()].sort(), [333, 333, 334]);
});

test('余りの1円は支払いごとに配る相手がずれる', () => {
  const first = (seq) => [...splitPayment(pay(seq, 100, 'A', ['A', 'B', 'C']), ['A', 'B', 'C'])].find(([, v]) => v === 34)[0];
  assert.notEqual(first(0), first(1));
});

test('仕様書の計算例', () => {
  const payments = [pay(0, 4000, 'A', ['A', 'B', 'C', 'D']), pay(1, 3000, 'B', ['A', 'B', 'C'])];
  const rows = summarize(members, payments);
  assert.deepEqual(rows.map((r) => r.owed), [2000, 2000, 2000, 1000]);
  assert.deepEqual(rows.map((r) => r.diff), [2000, 1000, -2000, -1000]);
  assert.deepEqual(planTransfers(rows), [{ from: 'C', to: 'A', amount: 2000 }, { from: 'D', to: 'B', amount: 1000 }]);
});

test('対象者がいない支払いは計算に入れない', () => {
  const rows = summarize(members, [pay(0, 500, 'A', [])]);
  assert.ok(rows.every((r) => r.paid === 0 && r.owed === 0));
});

test('端数処理は送金額を100円単位に切り上げる', () => {
  const three = members.slice(0, 3);
  const plain = buildSettlement(three, [pay(0, 3150, 'A', ['A', 'B', 'C'])]);
  assert.deepEqual(plain.transfers.map((t) => t.amount), [1050, 1050]);
  const r = buildSettlement(three, [pay(0, 3150, 'A', ['A', 'B', 'C'])], { round: true });
  assert.deepEqual(r.transfers.map((t) => [t.original, t.amount, t.extra]), [[1050, 1100, 50], [1050, 1100, 50]]);
  assert.equal(r.extraTotal, 100);
  assert.equal(r.rows[0].adjusted, 2200);
});

test('切り下げは送金額を100円単位に切り下げ、受け取る側が減る', () => {
  const three = members.slice(0, 3);
  const r = buildSettlement(three, [pay(0, 3150, 'A', ['A', 'B', 'C'])], { round: 'down' });
  assert.deepEqual(r.transfers.map((t) => [t.original, t.amount, t.extra]), [[1050, 1000, -50], [1050, 1000, -50]]);
  assert.equal(r.extraTotal, -100);
  assert.equal(r.rows[0].adjusted, 2000);
  const small = buildSettlement(three, [pay(0, 250, 'A', ['A', 'B', 'C'])], { round: 'down' });
  assert.deepEqual(small.transfers, []);
});

test('ランダムな入力でも収支が合う', () => {
  let seed = 7;
  const rnd = (n) => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed % n);
  for (let k = 0; k < 200; k++) {
    const payments = Array.from({ length: 1 + rnd(6) }, (_, i) =>
      pay(i, 1 + rnd(20000), members[rnd(4)].id, members.filter(() => rnd(2)).map((m) => m.id)));
    for (const round of [false, true, 'down']) {
      const s = buildSettlement(members, payments, { round });
      assert.equal(s.rows.reduce((a, r) => a + r.diff, 0), 0);
      assert.equal(s.rows.reduce((a, r) => a + r.adjusted, 0), 0);
      for (const r of s.rows) {
        const net = s.transfers.reduce((a, t) => a + (t.to === r.id ? t.amount : 0) - (t.from === r.id ? t.amount : 0), 0);
        assert.equal(net, r.adjusted);
      }
      if (!round) assert.equal(s.extraTotal, 0);
      assert.ok(s.transfers.length <= members.length - 1);
    }
  }
});
