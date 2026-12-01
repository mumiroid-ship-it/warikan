import { buildSettlement, formatShareText, yen } from './logic/settle.js';

const KEY = 'warikan:v1';
const NAME_MAX = 20, LABEL_MAX = 30, AMOUNT_MAX = 999999999;
const $ = (s) => document.querySelector(s);
const uid = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
const signed = (n) => (n > 0 ? `+${yen(n)}` : n < 0 ? `-${yen(-n)}` : '0円');

/** 要素を作る。文字は textContent で入れるので、入力値がHTMLとして動くことはない。 */
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (['value', 'checked', 'disabled', 'hidden'].includes(k)) el[k] = v;
    else if (v != null && v !== false) el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((x) => x != null));
  return el;
}

// ---- 保存データ ----
const fresh = () => ({ setup: false, seq: 0, members: Array.from({ length: 4 }, () => ({ id: uid(), name: '' })), payments: [] });

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    const members = d.members.map((m) => ({ id: String(m.id), name: String(m.name ?? '').slice(0, NAME_MAX) }));
    const ids = new Set(members.map((m) => m.id));
    const payments = d.payments
      .map((p) => ({ id: String(p.id), label: String(p.label ?? '').slice(0, LABEL_MAX), amount: Number(p.amount), payerId: String(p.payerId), seq: Number(p.seq) || 0, targetIds: p.targetIds.map(String).filter((i) => ids.has(i)) }))
      .filter((p) => Number.isSafeInteger(p.amount) && p.amount > 0 && ids.has(p.payerId) && p.targetIds.length > 0);
    return { setup: d.setup === true, seq: Number(d.seq) || 0, members, payments };
  } catch {
    return fresh();
  }
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 保存できなくても動かす */ } };

let state = load();
const view = { mode: null }; // 端数処理: 'up'（切り上げ）/ 'down'（切り下げ）/ null
const form = { editId: null, payerId: null, targets: new Set() };

const nameOf = (id) => {
  const i = state.members.findIndex((m) => m.id === id);
  return i < 0 ? '（削除済み）' : state.members[i].name.trim() || `メンバー${i + 1}`;
};

// ---- メンバー ----
function renderMembers() {
  const ul = $('#members');
  ul.replaceChildren(...state.members.map((m, i) => h('li', {},
    h('input', {
      class: 'grow', value: m.name, maxlength: NAME_MAX, placeholder: `メンバー${i + 1}`, 'aria-label': `メンバー${i + 1}の名前`, autocomplete: 'off',
      onfocus: (e) => e.target.select(),
      oninput: (e) => { m.name = e.target.value.slice(0, NAME_MAX); save(); refreshNames(); renderAll(false); },
    }),
    h('button', { type: 'button', class: 'danger', onclick: () => removeMember(m.id) }, '削除'))));
}

/** 最初のポップアップを閉じたら、メンバー欄を折りたたんで本体に戻す。 */
function finishSetup() {
  state.setup = true;
  save();
  $('#membersSlot').append($('#membersPanel'));
  $('#membersBox').open = false;
}

function addMember() {
  const m = { id: uid(), name: '' };
  state.members.push(m);
  form.targets.add(m.id);
  if (!form.payerId) form.payerId = m.id;
  save(); renderMembers(); renderForm(); renderAll(false);
  $('#members').lastElementChild.querySelector('input').focus();
}

/** 確認画面を出す。アプリ内の画面ではconfirm()が使えないことがあるため、自前の画面を使う。 */
function ask(message, okLabel = '削除する') {
  const dlg = $('#confirm');
  if (typeof dlg.showModal !== 'function') return Promise.resolve(confirm(message));
  $('#confirmMsg').textContent = message;
  $('#confirmOk').textContent = okLabel;
  return new Promise((resolve) => {
    $('#confirmOk').onclick = () => { dlg.close(); resolve(true); };
    $('#confirmNo').onclick = () => { dlg.close(); resolve(false); };
    dlg.oncancel = () => resolve(false);
    dlg.showModal();
  });
}

async function removeMember(id) {
  const related = state.payments.filter((p) => p.payerId === id || p.targetIds.includes(id));
  const msg = related.length
    ? `「${nameOf(id)}」を削除します。関係する支払い記録${related.length}件も、一緒に変更または削除されます。削除しますか？`
    : `「${nameOf(id)}」を削除しますか？`;
  if (!(await ask(msg))) return;
  state.members = state.members.filter((m) => m.id !== id);
  state.payments = state.payments
    .filter((p) => p.payerId !== id)
    .map((p) => ({ ...p, targetIds: p.targetIds.filter((t) => t !== id) }))
    .filter((p) => p.targetIds.length > 0);
  form.targets.delete(id);
  if (form.payerId === id) form.payerId = state.members[0]?.id ?? null;
  if (form.editId && !state.payments.some((p) => p.id === form.editId)) resetForm();
  save(); renderMembers(); renderForm(); renderAll(false);
}

/** 名前の変更を、フォームなど入力中の画面を壊さずに反映する。 */
function refreshNames() {
  document.querySelectorAll('[data-member]').forEach((el) => { el.textContent = nameOf(el.dataset.member); });
}

// ---- 支払いフォーム ----
function resetForm() {
  form.editId = null;
  form.payerId = state.members[0]?.id ?? null;
  form.targets = new Set(state.members.map((m) => m.id));
  $('#label').value = '';
  $('#amount').value = '';
  $('#error').textContent = '';
  renderForm();
}

function renderForm() {
  const editing = form.editId != null;
  $('#formTitle').textContent = editing ? '支払いを編集' : '支払いを追加';
  $('#save').textContent = editing ? '変更を保存' : '追加する';
  $('#cancel').hidden = !editing;
  const payer = $('#payer');
  payer.replaceChildren(...state.members.map((m) => h('option', { value: m.id, 'data-member': m.id }, nameOf(m.id))));
  payer.value = form.payerId ?? '';
  $('#targets').replaceChildren(...state.members.map((m) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: form.targets.has(m.id), onchange: (e) => (e.target.checked ? form.targets.add(m.id) : form.targets.delete(m.id)) }),
    h('span', { 'data-member': m.id }, nameOf(m.id)))));
  $('#payForm button[type=submit]').disabled = state.members.length === 0;
}

function parseAmount(text) {
  const s = text.normalize('NFKC').replace(/[,\s円¥]/g, '');
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= AMOUNT_MAX ? n : null;
}

function submitPayment(e) {
  e.preventDefault();
  const label = $('#label').value.trim().slice(0, LABEL_MAX);
  const amount = parseAmount($('#amount').value);
  const targetIds = state.members.map((m) => m.id).filter((id) => form.targets.has(id));
  const payerId = $('#payer').value;
  const error = !label ? '用途を入力してください。'
    : amount == null ? `金額は、1円以上${AMOUNT_MAX.toLocaleString('ja-JP')}円以下の整数で入力してください。`
    : !state.members.some((m) => m.id === payerId) ? '支払った人を選んでください。'
    : targetIds.length === 0 ? '割り勘の対象を、1人以上選んでください。' : '';
  $('#error').textContent = error;
  if (error) return;
  const existing = state.payments.find((p) => p.id === form.editId);
  if (existing) Object.assign(existing, { label, amount, payerId, targetIds });
  else state.payments.push({ id: uid(), seq: state.seq++, label, amount, payerId, targetIds });
  save(); resetForm(); renderAll(false);
}

function startEdit(p) {
  form.editId = p.id;
  form.payerId = p.payerId;
  form.targets = new Set(p.targetIds);
  $('#label').value = p.label;
  $('#amount').value = String(p.amount);
  $('#error').textContent = '';
  renderForm();
  $('#formTitle').scrollIntoView({ block: 'start' });
}

// ---- 一覧・状況・精算 ----
function renderPayments() {
  const ul = $('#payments');
  if (state.payments.length === 0) { ul.replaceChildren(h('li', { class: 'sub' }, 'まだ支払いがありません。上のフォームから追加してください。')); return; }
  ul.replaceChildren(...state.payments.map((p) => h('li', {},
    h('div', { class: 'grow' },
      h('div', {}, `${p.label}　`, h('strong', {}, yen(p.amount))),
      h('div', { class: 'sub' }, h('span', { 'data-member': p.payerId }, nameOf(p.payerId)), 'が支払い。対象：', p.targetIds.length === state.members.length ? '全員' : p.targetIds.map(nameOf).join('、'))),
    h('button', { type: 'button', onclick: () => startEdit(p) }, '編集'),
    h('button', { type: 'button', class: 'danger', onclick: async () => { if (await ask(`「${p.label}」を削除しますか？`)) { state.payments = state.payments.filter((x) => x.id !== p.id); if (form.editId === p.id) resetForm(); save(); renderAll(false); } } }, '削除'))));
}

const table = (head, rows) => h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))), h('tbody', {}, rows.map((r) => h('tr', {}, r))));
const diffCell = (n, text = signed(n)) => h('td', { class: n > 0 ? 'plus' : n < 0 ? 'minus' : '' }, text);

/** 支払い状況。端数処理（100円単位）の列は、チェックの有無に関係なく常に出す。 */
function renderStatus() {
  const s = buildSettlement(state.members, state.payments, { round: view.mode ?? 'up' });
  const rows = s.rows.map((r) => [
    h('td', {}, nameOf(r.id)), h('td', {}, yen(r.owed)), h('td', {}, yen(r.paid)),
    diffCell(r.diff, `${signed(r.diff)}（${signed(r.adjusted)}）`), diffCell(r.roundDiff)]);
  $('#status').replaceChildren(state.members.length === 0 ? h('p', { class: 'sub' }, 'メンバーがいません。') :
    h('div', { class: 'scroll' }, table(['名前', '負担額', '支払額', '過不足（端数）', '端数増減'], rows)));
}

/** よく使われる共有アイコン（四角から上向きの矢印）。 */
function shareIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const attrs = { viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
  for (const [k, v] of Object.entries(attrs)) svg.setAttribute(k, v);
  for (const d of ['M12 15V3', 'M8 7l4-4 4 4', 'M8 10H7a2 2 0 00-2 2v7a2 2 0 002 2h10a2 2 0 002-2v-7a2 2 0 00-2-2h-1']) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

const extraLabel = (t, prefix) => `${prefix} ${yen(t.original)} ${t.extra > 0 ? '＋' : '−'} 端数 ${yen(Math.abs(t.extra))}`;

/** 送金の一覧（誰が誰にいくら）。支払いを変えると自動で更新する。 */
function renderResult() {
  const box = $('#result');
  if (state.payments.length === 0) { box.replaceChildren(h('p', { class: 'sub' }, '支払いを追加すると、ここに送金が表示されます。')); return; }
  const s = buildSettlement(state.members, state.payments, { round: view.mode });
  const out = h('div', { role: 'status' });
  box.replaceChildren(...[
    ...[['up', '送金額を100円単位に切り上げる'], ['down', '送金額を100円単位に切り下げる']].map(([m, text]) => h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: view.mode === m, onchange: (e) => { view.mode = e.target.checked ? m : null; renderStatus(); renderResult(); } }), text)),
    ...(s.transfers.length === 0 ? [h('p', {}, '送金は必要ありません。')] : s.transfers.map((t) => h('div', { class: 'transfer' },
      h('div', {}, `${nameOf(t.from)} → ${nameOf(t.to)}　`, h('span', { class: 'amount' }, yen(t.amount))),
      t.extra !== 0 ? h('div', { class: 'sub' }, extraLabel(t, '本来の額')) : null))),
    s.transfers.length ? h('div', { class: 'row' },
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': '送金を画像で共有する', title: '送金を画像で共有する', onclick: () => shareImage(s, out) }, shareIcon()),
      h('a', { class: 'btn line', href: `https://line.me/R/msg/text/?${encodeURIComponent(formatShareText(s, nameOf))}`, target: '_blank', rel: 'noopener' }, 'LINEで送る')) : null,
    out].filter(Boolean));
}

/** 送金の一覧を画像にする。 */
function drawTransferImage(s) {
  const W = 540, pad = 28, inner = W - pad * 2, rowH = 78, extraH = 24;
  const font = (px, w = 400) => `${w} ${px}px system-ui, "Hiragino Sans", "Noto Sans JP", sans-serif`;
  const H = pad + 44 + s.transfers.reduce((a, t) => a + rowH + (t.extra !== 0 ? extraH : 0), 0) + (s.round ? 36 : 0) + pad;
  const c = document.createElement('canvas');
  c.width = W * 2; c.height = H * 2;
  const g = c.getContext('2d');
  g.scale(2, 2);
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'top';
  const fit = (text, f, max) => {
    g.font = f;
    if (g.measureText(text).width <= max) return text;
    let t = text;
    while (t.length > 1 && g.measureText(`${t}…`).width > max) t = t.slice(0, -1);
    return `${t}…`;
  };
  let y = pad;
  g.fillStyle = '#1b2428'; g.font = font(24, 700); g.fillText('送金', pad, y); y += 44;
  for (const t of s.transfers) {
    g.fillStyle = '#1b2428';
    g.font = font(22); g.fillText(fit(`${nameOf(t.from)} → ${nameOf(t.to)}`, font(22), inner), pad, y);
    g.font = font(30, 700); g.fillText(yen(t.amount), pad, y + 30);
    y += rowH;
    if (t.extra !== 0) {
      g.fillStyle = '#5b6a70'; g.font = font(16);
      g.fillText(extraLabel(t, '本来'), pad, y - 12);
      y += extraH;
    }
    g.fillStyle = '#d5dde0'; g.fillRect(pad, y - 4, inner, 1);
  }
  if (s.round) { g.fillStyle = '#5b6a70'; g.font = font(16); g.fillText(`送金額は100円単位に切り${s.mode === 'down' ? '下げ' : '上げ'}ています。`, pad, y + 8); }
  return c;
}

/** 画像を共有する。共有画面を開けない環境では、画像を表示して保存してもらう。 */
async function shareImage(s, out) {
  const canvas = drawTransferImage(s);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  try {
    const file = blob && new File([blob], 'warikan.png', { type: 'image/png' });
    if (file && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  } catch (err) {
    if (err?.name === 'AbortError') return; // 共有画面を閉じただけ
  }
  const url = canvas.toDataURL('image/png');
  out.replaceChildren(
    h('p', { class: 'sub' }, '共有画面を開けないため、画像を表示しました。画像を長押しして保存してください。'),
    h('img', { class: 'shot', src: url, alt: '送金の一覧' }),
    h('a', { href: url, download: 'warikan.png' }, '画像を保存'));
}

function renderAll(withMembers = true) {
  if (withMembers) renderMembers();
  renderPayments(); renderStatus(); renderResult();
}

// ---- 起動 ----
$('#addMember').addEventListener('click', addMember);
$('#payForm').addEventListener('submit', submitPayment);
$('#payer').addEventListener('change', (e) => { form.payerId = e.target.value; });
$('#cancel').addEventListener('click', resetForm);
$('#reset').addEventListener('click', resetAll);
resetForm();
renderAll();

const setup = $('#setup');
setup.addEventListener('close', finishSetup);
$('#setupDone').addEventListener('click', () => setup.close());
function openSetup() {
  if (typeof setup.showModal !== 'function') return;
  $('#setupSlot').append($('#membersPanel'));
  setup.showModal();
}
if (!state.setup) openSetup();

/** 「新規」: 警告を出し、OKならメンバーも支払いもすべて消して最初の状態に戻す。 */
async function resetAll() {
  if (!(await ask('メンバーと支払いの記録を、すべて消して最初の状態に戻します。元には戻せません。よろしいですか？', '初期化する'))) return;
  state = fresh();
  view.mode = null;
  save();
  resetForm();
  renderAll();
  window.scrollTo(0, 0);
  openSetup();
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
