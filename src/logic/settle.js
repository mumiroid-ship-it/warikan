// 割り勘の計算処理。画面には依存しない。金額はすべて整数（円）で扱う。

/** 1回の支払いを対象者で分ける。余りの円は、支払いごとに開始位置をずらして1円ずつ配る。 */
export function splitPayment(payment, memberIds) {
  const targets = memberIds.filter((id) => payment.targetIds.includes(id));
  const shares = new Map();
  const n = targets.length;
  if (n === 0) return shares;
  const base = Math.floor(payment.amount / n);
  const rest = payment.amount % n;
  const start = payment.seq % n;
  targets.forEach((id, i) => {
    const order = (i - start + n) % n;
    shares.set(id, base + (order < rest ? 1 : 0));
  });
  return shares;
}

/** メンバーごとの支払額(paid)、負担額(owed)、過不足(diff = paid - owed)を返す。 */
export function summarize(members, payments) {
  const ids = members.map((m) => m.id);
  const rows = new Map(ids.map((id) => [id, { id, paid: 0, owed: 0, diff: 0 }]));
  for (const p of payments) {
    const payer = rows.get(p.payerId);
    const shares = splitPayment(p, ids);
    if (!payer || shares.size === 0) continue;
    payer.paid += p.amount;
    for (const [id, share] of shares) rows.get(id).owed += share;
  }
  const list = [...rows.values()];
  list.forEach((r) => (r.diff = r.paid - r.owed));
  return list;
}

/** 送金の組み合わせを作る。金額がちょうど合う組を先に決め、残りは大きい順に組む。 */
export function planTransfers(rows) {
  const give = rows.filter((r) => r.diff < 0).map((r) => ({ id: r.id, left: -r.diff }));
  const get = rows.filter((r) => r.diff > 0).map((r) => ({ id: r.id, left: r.diff }));
  const result = [];
  const move = (from, to, amount) => {
    result.push({ from: from.id, to: to.id, amount });
    from.left -= amount;
    to.left -= amount;
  };
  for (const d of give) {
    const c = get.find((x) => x.left === d.left);
    if (c) move(d, c, d.left);
  }
  const largest = (list) => list.filter((x) => x.left > 0).sort((a, b) => b.left - a.left)[0];
  for (let d = largest(give), c = largest(get); d && c; d = largest(give), c = largest(get)) {
    move(d, c, Math.min(d.left, c.left));
  }
  return result;
}

/**
 * 精算結果を作る。round は false（そのまま）/ 'up'（unit円に切り上げ）/ 'down'（unit円に切り下げ）。true は 'up' と同じ。
 * 切り上げで増えた分は受け取る側が受け取り、切り下げで減った分は受け取る側が受け取らない。
 * rows[].roundDiff は端数による増減（受け取る側は +、支払う側は -。切り下げでは逆の向きになる）。
 * 切り下げで0円になった送金は、transfers から外す。
 */
export function buildSettlement(members, payments, { round = false, unit = 100 } = {}) {
  const mode = round === true ? 'up' : round || null;
  const rows = summarize(members, payments);
  const all = planTransfers(rows).map((t) => {
    const amount = !mode ? t.amount : mode === 'down' ? Math.floor(t.amount / unit) * unit : Math.ceil(t.amount / unit) * unit;
    return { ...t, original: t.amount, amount, extra: amount - t.amount };
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  rows.forEach((r) => (r.roundDiff = 0));
  for (const t of all) {
    byId.get(t.from).roundDiff -= t.extra;
    byId.get(t.to).roundDiff += t.extra;
  }
  rows.forEach((r) => (r.adjusted = r.diff + r.roundDiff));
  const extraTotal = all.reduce((sum, t) => sum + t.extra, 0);
  return { rows, transfers: all.filter((t) => t.amount > 0), extraTotal, round: Boolean(mode), mode };
}

export const yen = (n) => `${n.toLocaleString('ja-JP')}円`;

/** LINEなどに送る文章を作る。 */
export function formatShareText(settlement, nameOf) {
  const lines = ['割り勘の精算結果'];
  if (settlement.transfers.length === 0) {
    lines.push('精算の必要はありません。');
    return lines.join('\n');
  }
  for (const t of settlement.transfers) {
    const extra = t.extra > 0 ? `（端数 ${yen(t.extra)}を含む）` : t.extra < 0 ? `（端数 ${yen(-t.extra)}を除く）` : '';
    lines.push(`${nameOf(t.from)} → ${nameOf(t.to)}：${yen(t.amount)}${extra}`);
  }
  if (settlement.round) lines.push(`送金額は100円単位に切り${settlement.mode === 'down' ? '下げ' : '上げ'}ています。`);
  return lines.join('\n');
}
