// Stock logic. No DOM and no network here, so it can be tested with `npm test`.
//
// Every change is an "op". The saved state is what you get by applying ops in order.
// Quantities are never stored: stock = the sum of all log entries that were not undone.
// That lets two phones work at once: each one re-applies its unsent ops on the newest data.

export const empty = () => ({ v: 1, items: {}, models: {}, log: [] });

export const round = (n) => Math.round((n + Number.EPSILON) * 1000) / 1000 || 0;

export const newId = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// Accepts Arabic and Persian digits and the Arabic decimal mark. Returns NaN for anything else.
export function num(text) {
  const s = String(text ?? '')
    .trim()
    .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660)
    .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0)
    .replace(/[٫,،]/g, '.');
  return /^(\d+\.?\d*|\.\d+)$/.test(s) ? round(Number(s)) : NaN;
}

// Every op is safe to apply twice (a save can succeed while its reply is lost).
export function apply(state, op) {
  if (op.op === 'item') state.items[op.item.id] = op.item;
  else if (op.op === 'photo') {
    if (state.items[op.id]) state.items[op.id].photo = op.photo;
  } else if (op.op === 'model') state.models[op.model.id] = op.model;
  else if (op.op === 'delItem') delete state.items[op.id];
  else if (op.op === 'delModel') delete state.models[op.id];
  else if (op.op === 'move') {
    if (!state.log.some((e) => e.id === op.entry.id)) state.log.push({ ...op.entry });
  } else if (op.op === 'roll') state.roll = op.value;
  else if (op.op === 'undo') {
    const entry = state.log.find((e) => e.id === op.id);
    if (entry) entry.undone = true;
  }
  return state;
}

export const replay = (state, ops) => ops.reduce(apply, structuredClone(state));

// Length of one roll (ثوب) in metres: the fabric's own, else the shop default.
export const rollOf = (state, id) => state.items[id]?.roll || state.roll || 100;

// deltas: metres (or the item's unit) in or out. rolls: whole rolls bought, so editing a
// roll's length later corrects them. set: a hand count, which replaces everything before it.
export function stock(state) {
  const totals = {};
  const add = (id, d) => (totals[id] = round((totals[id] || 0) + d));
  for (const e of state.log.slice().sort((a, b) => a.t - b.t)) {
    if (e.undone) continue;
    for (const [id, q] of Object.entries(e.set || {})) totals[id] = q;
    for (const [id, d] of Object.entries(e.deltas)) add(id, d);
    for (const [id, r] of Object.entries(e.rolls || {})) add(id, r * rollOf(state, id));
  }
  return totals;
}

// lines: [{ item, qty }] for ONE set. Same material on two lines is added together.
export function preview(totals, lines, count) {
  const per = {};
  for (const l of lines) per[l.item] = round((per[l.item] || 0) + l.qty);
  const rows = Object.entries(per).map(([item, qty]) => {
    const before = totals[item] || 0;
    const use = round(qty * count);
    return { item, before, use, after: round(before - use) };
  });
  return { rows, ok: rows.length > 0 && count > 0 && rows.every((r) => r.after >= 0) };
}

// How many whole sets the current stock can make, and which material runs out first.
export function maxSets(totals, lines) {
  let max = Infinity;
  let limit = null;
  for (const { item, before, use } of preview(totals, lines, 1).rows) {
    if (use <= 0) continue;
    const n = Math.max(0, Math.floor(before / use + 1e-9));
    if (n < max) [max, limit] = [n, item];
  }
  return { max: limit ? max : 0, limit };
}
