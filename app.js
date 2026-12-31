import { newId, num, round, stock, preview, maxSets, rollOf } from './store.js';
import { openAccount, sealKey, readKey } from './access.js';
import { setSvg, DESIGNS } from './set.js';
import * as db from './sync.js';

const $ = (sel, el = document) => el.querySelector(sel);
const view = $('#view');
const dlg = $('#dlg');
const KINDS = { fabric: 'الأقمشة', trim: 'الكلف' };
const UNITS = ['متر', 'ياردة', 'حبة', 'لفة', 'كغم'];
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const color = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#d9a5a0');
const n = (v) => `<bdi class="n">${round(v)}</bdi>`;
const byName = (a, b) => a.name.localeCompare(b.name, 'ar');
const items = () => Object.values(db.state.items).sort((a, b) => (a.kind === b.kind ? byName(a, b) : a.kind === 'fabric' ? -1 : 1));
const models = () => Object.values(db.state.models).sort(byName);
const itemName = (id) => db.state.items[id]?.name ?? 'مادة محذوفة';
const photo = (i, alt = '') => (i.photo ? `<img data-photo="${esc(i.photo)}" alt="${esc(alt)}" hidden>` : '');
const swatch = (i) =>
  `<span class="swatch ${i.kind === 'trim' && !i.photo ? 'lace' : ''}" style="--c:${color(i.color)}">${photo(i)}</span>`;
const CAMERA =
  '<svg class="cam" viewBox="0 0 24 24" role="img" aria-label="بدون صورة"><path d="M9 5l-1.5 2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2.5L15 5z"/><circle cx="12" cy="13" r="3.2"/></svg>';
function loadPhotos(root) {
  for (const img of root.querySelectorAll('img[data-photo]'))
    db.photoUrl(img.dataset.photo).then((url) => {
      if (!url) return;
      img.src = url;
      img.hidden = false;
    });
}
// Phone photos are several MB; 1000 px is plenty here and loads fast.
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('blob'))), 'image/jpeg', 0.8));
}
// Returns the saved photo's path, or null after showing what went wrong.
async function savePhoto(file, id) {
  let blob;
  try {
    blob = await shrink(file);
  } catch {
    fail('ما قدرنا نفتح هذه الصورة. جرّب صورة JPG أو صوّرها من جديد.');
    return null;
  }
  try {
    return await db.uploadPhoto(blob, `${id}-${newId()}`);
  } catch {
    fail('ما قدرنا نرفع الصورة. تأكد من الإنترنت وحاول مرة ثانية.');
    return null;
  }
}
// No log entry at all means nobody measured it yet, which is not the same as zero.
const isLow = (i, qty) => qty !== undefined && qty <= (i.min || 0);
const hasRolls = (i) => i.kind === 'fabric' && i.unit === 'متر';
const amount = (i, qty) =>
  qty === undefined
    ? '<small>غير مقاس</small>'
    : `${n(qty)} <small>${esc(i.unit)}</small>${
        hasRolls(i) && qty > 0 ? `<small class="muted block"><bdi>${Math.round((qty / rollOf(db.state, i.id)) * 100) / 100}</bdi> ثوب</small>` : ''
      }`;
// Fabric can be entered in metres or in whole rolls.
const unitPick = (i) =>
  hasRolls(i) ? '<label>بـ<select id="f-in"><option value="m">متر</option><option value="roll">ثوب</option></select></label>' : '';
const inRolls = () => $('#f-in', dlg)?.value === 'roll';

let use = { model: null, count: 1, lines: [] };
let designTrim; // trim shown on the design screen; undefined = first one, null = none
let submit = null; // handler of the open dialog's form

/* ---------- drawings ---------- */

const trimLook = (i) => i && { color: color(i.color), design: i.design };
// The set these materials make: a second fabric is the skirt, a second trim the cuffs.
function drawSet(ids, label) {
  const list = ids.map((id) => db.state.items[id]).filter(Boolean);
  const [fabric, skirt] = list.filter((i) => i.kind === 'fabric');
  const [trim, cuff] = list.filter((i) => i.kind === 'trim');
  if (!fabric) return '';
  return setSvg({
    fabric: color(fabric.color),
    skirt: color((skirt ?? fabric).color),
    trim: trimLook(trim) ?? null,
    cuff: trimLook(cuff ?? trim) ?? null,
    label: esc(label ?? `رسم طقم ${list.map((i) => i.name).join('، ')}`),
  });
}
const lineIds = (lines) => lines.map((l) => l.item);

/* ---------- screens ---------- */

function designView() {
  const fabrics = items().filter((i) => i.kind === 'fabric');
  const trims = items().filter((i) => i.kind === 'trim');
  if (!fabrics.length)
    return `<section class="blank"><h2>أضف قماش أولاً</h2><p>هنا تشوف طقم الصلاة بكل ألوان الأقمشة عندك.</p>
      <a class="btn primary" href="#stock">افتح المخزون</a></section>`;
  if (designTrim === undefined || (designTrim && !db.state.items[designTrim])) designTrim = trims[0]?.id ?? null;
  const totals = stock(db.state);
  return `<section class="design"><h2>اختر الكلفة وشوفها على كل لون</h2>
    <div class="picks" role="group" aria-label="الكلفة">${[...trims, null]
      .map((t) => `<button data-act="pick-trim" data-id="${esc(t?.id)}" aria-pressed="${(t?.id ?? null) === designTrim}">${t ? `${swatch(t)}${esc(t.name)}` : 'بدون كلفة'}</button>`)
      .join('')}</div>
    <div class="sets">${fabrics
      .map((f) => `<button data-act="open-set" data-id="${esc(f.id)}">${drawSet([f.id, designTrim])}<strong>${esc(f.name)}</strong>
        <small class="muted">${totals[f.id] === undefined ? 'غير مقاس' : `${n(totals[f.id])} ${esc(f.unit)}`}</small></button>`)
      .join('')}</div></section>`;
}

function openSet(id) {
  const f = db.state.items[id];
  const t = db.state.items[designTrim];
  open(
    `${esc(f.name)}${t ? `، كلفة ${esc(t.name)}` : ''}`,
    `<div class="photo big">${drawSet([id, designTrim])}</div>
     <p class="muted">الرسم تقريبي. اللون من «لون العرض» الخاص بالقماش.</p>
     <button type="button" class="primary" data-act="set-model" data-id="${esc(id)}">أضفه كموديل</button>`,
    null,
  );
}

function stockView() {
  const all = items();
  if (!all.length)
    return `<section class="blank"><h2>ابدأ بأول قماش</h2>
      <p>سجّل كل قماش وكلفة مع الكمية الموجودة عندك الآن. بعدها أضف موديل وحدّد كم يحتاج، والباقي ينحسب لحاله.</p>
      <button class="primary" data-act="item" data-kind="fabric">أضف قماش</button>
      <button data-act="item" data-kind="trim">أضف كلفة</button></section>`;
  const totals = stock(db.state);
  const low = all.filter((i) => isLow(i, totals[i.id]));
  return (
    (low.length ? `<p class="alert">قارب على النفاد: ${low.map((i) => esc(i.name)).join('، ')}</p>` : '') +
    Object.entries(KINDS)
      .map(([kind, title]) => {
        const list = all.filter((i) => i.kind === kind);
        return `<section><div class="head"><h2>${title}</h2>
          <button data-act="item" data-kind="${kind}">${kind === 'fabric' ? 'أضف قماش' : 'أضف كلفة'}</button></div>
          ${list.length ? '' : '<p class="muted">لا يوجد شيء هنا بعد.</p>'}
          <ul class="list">${list
            .map((i) => {
              const q = totals[i.id];
              return `<li><button class="row" data-act="open" data-id="${esc(i.id)}"><span class="thumb">${swatch(i)}${i.photo ? '' : CAMERA}</span>
                <span class="grow">${esc(i.name)}</span>
                <span class="qty ${isLow(i, q) ? 'low' : ''}">${amount(i, q)}</span></button></li>`;
            })
            .join('')}</ul></section>`;
      })
      .join('')
  );
}

function modelsView() {
  const list = models();
  if (!items().length)
    return `<section class="blank"><h2>أضف المواد أولاً</h2><p>الموديل يتكوّن من أقمشة وكلف، فسجّلها في المخزون قبل ما تضيف موديل.</p>
      <a class="btn primary" href="#stock">افتح المخزون</a></section>`;
  if (!list.length)
    return `<section class="blank"><h2>أضف أول موديل</h2><p>اكتب كم متر قماش وكم كلفة يحتاج الطقم الواحد.</p>
      <button class="primary" data-act="model">أضف موديل</button></section>`;
  const totals = stock(db.state);
  return `<section><div class="head"><h2>الموديلات</h2><button data-act="model">أضف موديل</button></div>
    <ul class="list">${list
      .map((m) => {
        const { max, limit } = maxSets(totals, m.lines);
        return `<li><button class="row" data-act="model" data-id="${esc(m.id)}"><span class="mini">${drawSet(lineIds(m.lines))}</span>
          <span class="grow">${esc(m.name)}<small class="muted block">${m.lines
            .map((l) => `${esc(itemName(l.item))} ${n(l.qty)}`)
            .join('، ')}</small></span>
          <span class="qty ${max ? '' : 'low'}">${n(max)} <small>طقم</small>
          ${limit ? `<small class="muted block">يحدّه ${esc(itemName(limit))}</small>` : ''}</span></button></li>`;
      })
      .join('')}</ul></section>`;
}

function pick(id) {
  const m = db.state.models[id];
  use = { model: id, count: 1, lines: m ? m.lines.map((l) => ({ ...l })) : [] };
}

function useView() {
  const list = models();
  if (!list.length)
    return `<section class="blank"><h2>لا يوجد موديل بعد</h2><p>أضف موديل واحد على الأقل حتى نحسب كم يبقى بعد كل طقم.</p>
      <a class="btn primary" href="#models">افتح الموديلات</a></section>`;
  if (!db.state.models[use.model]) pick(list[0].id);
  return `<section class="use">
    <h2>كم يبقى بعد الطقم؟</h2>
    <div class="pair">
      <label>الموديل<select id="u-model">${list
        .map((m) => `<option value="${esc(m.id)}" ${m.id === use.model ? 'selected' : ''}>${esc(m.name)}</option>`)
        .join('')}</select></label>
      <div class="field"><span id="count-l">عدد الأطقم</span><div class="step">
        <button data-act="step" data-by="1" aria-label="زيادة">+</button>
        <input id="u-count" inputmode="numeric" aria-labelledby="count-l" value="${use.count || ''}">
        <button data-act="step" data-by="-1" aria-label="إنقاص">−</button></div></div>
    </div>
    <div id="result"></div>
    <details><summary>تغيير المواد لهذه المرة فقط</summary>
      <p class="muted">لو استخدمت لون ثاني أو كمية مختلفة. الموديل نفسه ما يتغيّر.</p>
      <div class="lines" data-lines="use">${linesHtml(use.lines)}</div></details>
  </section>`;
}

function resultHtml() {
  const totals = stock(db.state);
  const clean = use.lines.every((l) => db.state.items[l.item] && l.qty > 0);
  const { rows, ok } = preview(totals, clean ? use.lines : [], use.count);
  if (!clean) return '<p class="alert">في مادة ناقصة أو كميتها غير صحيحة. صحّحها من «تغيير المواد».</p>';
  const { max } = maxSets(totals, use.lines);
  const short = rows.filter((r) => r.after < 0);
  return `<div class="preview">${drawSet(lineIds(use.lines))}</div><ul class="cuts">${rows
    .map((r) => {
      const i = db.state.items[r.item];
      const cut = r.before > 0 ? Math.min(100, (r.use / r.before) * 100) : 100;
      return `<li class="${r.after < 0 ? 'short' : ''}">
        <div class="cut-top"><strong>${esc(i.name)}</strong>
          <span>${r.after < 0 ? `ينقصك ${n(-r.after)}` : `يبقى <b>${n(r.after)}</b>`} ${esc(i.unit)}</span></div>
        <div class="strip ${i.kind === 'trim' ? 'lace' : ''}" style="--c:${color(i.color)};--cut:${cut}%"><i></i></div>
        <div class="cut-sub"><span>الموجود ${n(r.before)}</span><span>يُستخدم ${n(r.use)}</span></div></li>`;
    })
    .join('')}</ul>
    <p class="muted">${
      short.length ? 'الكمية ما تكفي. ' : ''
    }المخزون الحالي يكفي لـ ${n(max)} طقم من هذه المواد.</p>
    <button class="primary wide" data-act="confirm-use" ${ok ? '' : 'disabled'}>اخصم من المخزون</button>`;
}

const drawResult = () => $('#result') && ($('#result').innerHTML = resultHtml());

function logView() {
  const list = db.state.log.slice().sort((a, b) => b.t - a.t).slice(0, 200);
  if (!list.length)
    return '<section class="blank"><h2>السجل فاضي</h2><p>كل إضافة وكل طقم تستخدمه يظهر هنا، وتقدر تتراجع عنه.</p></section>';
  const label = (e) =>
    e.type === 'use' ? `استخدام ${n(e.count)} طقم: ${esc(e.model)}` : e.type === 'count' ? 'تصحيح جرد' : 'إضافة كمية';
  return `<section><h2>السجل</h2><ul class="list log">${list
    .map(
      (e) => `<li class="${e.undone ? 'undone' : ''}"><div class="row"><span class="grow">${label(e)}
        <small class="muted block">${Object.entries(e.deltas)
          .map(([id, d]) => `${esc(itemName(id))} <bdi class="n" dir="ltr">${d > 0 ? '+' : '−'}${Math.abs(d)}</bdi>`)
          .concat(Object.entries(e.rolls || {}).map(([id, r]) => `${esc(itemName(id))} ${n(r)} ثوب`))
          .concat(Object.entries(e.set || {}).map(([id, q]) => `${esc(itemName(id))} صار ${n(q)}`))
          .join('، ')}</small>
        <small class="muted block">${e.by ? `${esc(e.by)}، ` : ''}${new Date(e.t).toLocaleString('ar-JO-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
        ${e.undone ? '<small class="muted">تم التراجع</small>' : `<button data-act="undo" data-id="${esc(e.id)}">تراجع</button>`}</div></li>`,
    )
    .join('')}</ul></section>`;
}

/* ---------- material lines (used by the model form and the use screen) ---------- */

function linesHtml(lines) {
  return (
    lines
      .map(
        (l, k) => `<div class="line" data-k="${k}"><select aria-label="المادة">
          ${db.state.items[l.item] ? '' : '<option value="">اختر مادة</option>'}
          ${Object.entries(KINDS)
            .map(
              ([kind, title]) =>
                `<optgroup label="${title}">${items()
                  .filter((i) => i.kind === kind)
                  .map((i) => `<option value="${esc(i.id)}" ${i.id === l.item ? 'selected' : ''}>${esc(i.name)} (${esc(i.unit)})</option>`)
                  .join('')}</optgroup>`,
            )
            .join('')}</select>
        <input inputmode="decimal" aria-label="الكمية للطقم الواحد" placeholder="الكمية" value="${l.qty > 0 ? l.qty : ''}">
        <button type="button" data-act="line-del" aria-label="حذف المادة">×</button></div>`,
      )
      .join('') + '<button type="button" data-act="line-add">أضف مادة</button>'
  );
}

const readLines = (box) =>
  [...box.querySelectorAll('.line')].map((el) => ({ item: $('select', el).value, qty: num($('input', el).value) }));

function changeLines(box, fn) {
  const lines = readLines(box);
  fn(lines);
  box.innerHTML = linesHtml(lines);
  if (box.dataset.lines === 'use') {
    use.lines = lines;
    drawResult();
  }
}

/* ---------- dialogs ---------- */

function open(title, body, onSubmit, { save = 'حفظ', danger = '' } = {}) {
  dlg.innerHTML = `<form method="dialog" novalidate><h2>${title}</h2>${body}<p class="error" role="alert"></p>
    <div class="actions">${onSubmit ? `<button class="primary" value="save">${save}</button>` : ''}
    <button type="button" data-act="close">إغلاق</button>${danger}</div></form>`;
  submit = onSubmit;
  loadPhotos(dlg);
  if (!dlg.open) dlg.showModal();
}

const fail = (text) => (($('.error', dlg).textContent = text), false);
const val = (id) => $(`#${id}`, dlg).value.trim();

function itemForm(id, kind) {
  const i = db.state.items[id] ?? { kind, name: '', color: kind === 'trim' ? '#f3e6dc' : '#d98f97', unit: 'متر', min: 0 };
  const what = i.kind === 'fabric' ? 'قماش' : 'كلفة';
  open(
    id ? `تعديل ${esc(i.name)}` : `${what} جديد${i.kind === 'trim' ? 'ة' : ''}`,
    `<label>الاسم واللون<input id="f-name" value="${esc(i.name)}" placeholder="${i.kind === 'fabric' ? 'ساتان زهري' : 'دانتيل أبيض عريض'}"></label>
     ${id ? '' : '<label>الصورة<input id="f-photo" type="file" accept="image/*"></label>'}
     <div class="pair"><label>الوحدة<select id="f-unit">${UNITS.map((u) => `<option ${u === i.unit ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
     <label>لون العرض<input id="f-color" type="color" value="${color(i.color)}"></label></div>
     ${i.kind === 'fabric' ? `<label>طول الثوب الواحد بالمتر<input id="f-roll" inputmode="decimal" value="${i.roll || ''}" placeholder="${db.state.roll || 100}"></label>` : ''}
     ${i.kind === 'trim' ? `<label>شكل التطريز في الرسم<select id="f-design">${Object.entries(DESIGNS).map(([k, v]) => `<option value="${k}" ${k === (i.design ?? 'flower') ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` : ''}
     <div class="pair">${id ? '' : '<label>الكمية الموجودة الآن<input id="f-qty" inputmode="decimal" placeholder="اتركها فارغة إذا لم تُقَس"></label>' + unitPick(i)}
     <label>نبّهني لما يوصل إلى<input id="f-min" inputmode="decimal" value="${i.min || ''}" placeholder="0"></label></div>`,
    async () => {
      const name = val('f-name');
      const min = num(val('f-min') || 0);
      const qty = id ? 0 : num(val('f-qty') || 0);
      if (!name) return fail('اكتب الاسم.');
      if (items().some((x) => x.id !== id && x.name === name)) return fail('الاسم مستخدم لمادة ثانية. اكتب اسم مختلف.');
      if (Number.isNaN(min) || Number.isNaN(qty)) return fail('اكتب الكمية كرقم، مثل 12.5');
      const roll = i.kind === 'fabric' && val('f-roll') ? num(val('f-roll')) : 0;
      if (Number.isNaN(roll)) return fail('اكتب طول الثوب كرقم، مثل 100');
      const item = { ...i, id: id ?? newId(), kind: i.kind, name, unit: val('f-unit'), color: val('f-color'), min, roll };
      if (item.kind === 'trim') item.design = val('f-design');
      const file = $('#f-photo', dlg)?.files[0];
      if (file && !(item.photo = await savePhoto(file, item.id))) return false;
      const ops = [{ op: 'item', item }];
      if (!id && val('f-qty')) ops.push(received(item.id, qty, inRolls() && hasRolls(item)));
      db.commit(...ops);
      toast('تم الحفظ');
    },
    { danger: id ? `<button type="button" class="danger" data-act="del-item" data-id="${esc(id)}">حذف</button>` : '' },
  );
}

function openItem(id) {
  const i = db.state.items[id];
  if (!i) return;
  const now = stock(db.state)[id];
  open(
    `${esc(i.name)}`,
    `${i.photo ? `<div class="photo">${photo(i, i.name)}</div>` : ''}
     <div class="actions"><label class="btn file">${i.photo ? 'غيّر الصورة' : 'أضف صورة'}<input type="file" accept="image/*" data-photo-for="${esc(id)}"></label>
     ${i.photo ? `<button type="button" class="danger" data-act="del-photo" data-id="${esc(id)}">حذف الصورة</button>` : ''}</div>
     <p>الموجود الآن: <b>${amount(i, now)}</b></p>
     <fieldset><legend>ماذا تريد أن تسجّل؟</legend>
     <label class="radio"><input type="radio" name="mode" value="in" checked> اشتريت كمية جديدة</label>
     <label class="radio"><input type="radio" name="mode" value="count"> عدّيت المخزون وأريد تصحيحه</label></fieldset>
     <div class="pair"><label>الكمية${hasRolls(i) ? '' : ` (${esc(i.unit)})`}<input id="f-qty" inputmode="decimal" placeholder="0"></label>${unitPick(i)}</div>
     <button type="button" data-act="edit-item" data-id="${esc(id)}">تعديل الاسم وطول الثوب والتنبيه</button>`,
    () => {
      const mode = $('[name=mode]:checked', dlg).value;
      const qty = num(val('f-qty'));
      if (Number.isNaN(qty) || (mode === 'in' && !qty)) return fail('اكتب الكمية كرقم، مثل 12.5');
      db.commit(
        mode === 'in'
          ? received(id, qty, inRolls())
          : entry('count', {}, { set: { [id]: round(qty * (inRolls() ? rollOf(db.state, id) : 1)) } }),
      );
      toast('تم تحديث الكمية');
    },
  );
}

function modelForm(id, draft) {
  const m = db.state.models[id] ?? draft ?? { name: '', lines: [{ item: '', qty: NaN }] };
  open(
    id ? 'تعديل الموديل' : 'موديل جديد',
    `<label>اسم الموديل<input id="f-name" value="${esc(m.name)}" placeholder="طقم ساتان مع دانتيل"></label>
     <p class="label">المواد للطقم الواحد</p><div class="lines" data-lines="model">${linesHtml(m.lines)}</div>`,
    () => {
      const name = val('f-name');
      const lines = readLines($('.lines', dlg));
      if (!name) return fail('اكتب اسم الموديل.');
      if (models().some((x) => x.id !== id && x.name === name)) return fail('الاسم مستخدم لموديل ثاني. اكتب اسم مختلف.');
      if (!lines.length) return fail('أضف مادة واحدة على الأقل.');
      if (lines.some((l) => !l.item || !(l.qty > 0))) return fail('اختر المادة واكتب كميتها في كل سطر.');
      const model = { id: id ?? newId(), name, lines };
      db.commit({ op: 'model', model });
      if (use.model === model.id) pick(model.id);
      render();
      toast('تم الحفظ');
    },
    { danger: id ? `<button type="button" class="danger" data-act="del-model" data-id="${esc(id)}">حذف</button>` : '' },
  );
}

function settings() {
  open(
    'الإعدادات',
    `<p>${STATUS[db.status][1]}</p>
     <p>الحساب: <b>${esc(db.userName())}</b></p>
     <label>طول الثوب بالمتر، لكل قماش ليس له طول خاص<input id="f-roll" inputmode="decimal" value="${db.state.roll || 100}"></label>
     <button type="button" data-act="sync-now">زامن الآن</button>
     ${db.isOwner() ? '<button type="button" data-act="owner-key">تجديد مفتاح GitHub</button>' : ''}`,
    () => {
      const roll = num(val('f-roll'));
      if (!(roll > 0)) return fail('اكتب طول الثوب كرقم، مثل 100');
      if (roll !== (db.state.roll || 100)) db.commit({ op: 'roll', value: roll });
      toast('تم الحفظ');
    },
    { danger: '<button type="button" class="danger" data-act="disconnect">تسجيل خروج</button>' },
  );
}

// The owner's one-time step: connect the shop's GitHub key and publish it, sealed for every account.
function ownerKey(name) {
  const page =
    'https://github.com/settings/personal-access-tokens/new?name=Salaty&description=Salaty+inventory&target_name=abdbata&expires_in=366&contents=write';
  open(
    'مفتاح GitHub',
    `<p>خطوة واحدة لتشغيل كل الحسابات. تحتاج حساب GitHub الخاص بالمحل (<bdi>abdbata</bdi>).</p>
     <ol><li>افتح <a href="${page}" target="_blank" rel="noopener">صفحة المفتاح</a>.</li>
     <li>في Repository access اختر Only select repositories ثم <bdi>salaty-data</bdi> فقط.</li>
     <li>تأكد أن Contents مكتوب عليها Read and write. إذا لم تجدها، أضفها من Add permissions.</li>
     <li>اضغط Generate token، وانسخ المفتاح والصقه هنا. لا ترسله لأحد.</li></ol>
     <label>المفتاح<input id="f-token" type="password" autocomplete="off" dir="ltr"></label>`,
    async () => {
      const token = val('f-token');
      if (!token) return fail('الصق المفتاح أولاً.');
      try {
        const accounts = await getJson('accounts.json');
        if (!(await db.connect(token, true))) return fail('المفتاح لا يفتح salaty-data. تأكد من اختيار المستودع وصلاحية Contents.');
        db.setName(name);
        render();
        publishKey(JSON.stringify(await sealKey(accounts, token)), !!(await getJson('key.json')));
        return false; // the next step is already showing
      } catch {
        return fail('ما قدرنا نتصل. تأكد من الإنترنت وحاول مرة ثانية.');
      }
    },
    { save: 'التالي' },
  );
}

function publishKey(file, exists) {
  const repo = 'https://github.com/abdbata/salaty';
  const link = exists ? `${repo}/edit/main/key.json` : `${repo}/new/main?filename=key.json&value=${encodeURIComponent(file)}`;
  open(
    'آخر خطوة',
    `<p>المفتاح يعمل على هذا الجهاز. لتشغيل باقي الحسابات:</p>
     <p>${exists ? 'انسخ الملف، افتح GitHub، والصقه مكان النص القديم' : 'افتح GitHub'}، ثم اضغط Commit changes وانتظر دقيقتين.</p>
     <a class="btn" href="${esc(link)}" target="_blank" rel="noopener">افتح GitHub</a>
     <button type="button" data-act="copy" data-from="c-file">انسخ الملف</button>
     <p class="muted">الملف مقفل بأكواد الحسابات، فلا مشكلة أن يكون ظاهراً.</p>
     <pre id="c-file" hidden>${esc(file)}</pre>`,
    null,
  );
}

/* ---------- actions ---------- */

const entry = (type, deltas, extra = {}) => ({ op: 'move', entry: { id: newId(), t: Date.now(), type, deltas, by: db.userName(), ...extra } });
const received = (id, qty, rolls) => (rolls ? entry('in', {}, { rolls: { [id]: qty } }) : entry('in', { [id]: qty }));

const actions = {
  close: () => dlg.close(),
  item: (d) => itemForm(undefined, d.kind),
  open: (d) => openItem(d.id),
  'edit-item': (d) => itemForm(d.id),
  model: (d) => modelForm(d.id),
  settings,
  'pick-trim': (d) => {
    designTrim = d.id || null;
    render();
  },
  'open-set': (d) => openSet(d.id),
  'set-model': (d) => {
    const t = db.state.items[designTrim];
    modelForm(undefined, {
      name: `طقم ${itemName(d.id)}${t ? ` كلفة ${t.name}` : ''}`,
      lines: [d.id, t?.id].filter(Boolean).map((item) => ({ item, qty: NaN })),
    });
  },
  'del-item': (d) => {
    const used = models().filter((m) => m.lines.some((l) => l.item === d.id));
    if (used.length) return fail(`المادة مستخدمة في: ${used.map((m) => m.name).join('، ')}. عدّل الموديل أولاً.`);
    const item = db.state.items[d.id];
    db.commit({ op: 'delItem', id: d.id });
    dlg.close();
    toast('تم الحذف', () => db.commit({ op: 'item', item }));
  },
  'del-photo': (d) => {
    const old = db.state.items[d.id].photo;
    db.commit({ op: 'photo', id: d.id, photo: null });
    dlg.close();
    toast('تم حذف الصورة', () => db.commit({ op: 'photo', id: d.id, photo: old }));
  },
  'del-model': (d) => {
    const model = db.state.models[d.id];
    db.commit({ op: 'delModel', id: d.id });
    dlg.close();
    toast('تم الحذف', () => db.commit({ op: 'model', model }));
  },
  step: (d) => {
    use.count = Math.max(1, (use.count || 0) + Number(d.by));
    $('#u-count').value = use.count;
    drawResult();
  },
  'line-add': (d, el) => changeLines(el.closest('.lines'), (l) => l.push({ item: '', qty: NaN })),
  'line-del': (d, el) => changeLines(el.closest('.lines'), (l) => l.splice(Number(el.closest('.line').dataset.k), 1)),
  'confirm-use': () => {
    const { rows, ok } = preview(stock(db.state), use.lines, use.count);
    if (!ok) return drawResult();
    const op = entry('use', Object.fromEntries(rows.map((r) => [r.item, -r.use])), {
      model: db.state.models[use.model].name,
      count: use.count,
    });
    pick(use.model);
    db.commit(op);
    toast('تم الخصم من المخزون', () => db.commit({ op: 'undo', id: op.entry.id }));
  },
  undo: (d) => {
    db.commit({ op: 'undo', id: d.id });
    toast('تم التراجع');
  },
  'sync-now': async () => {
    await db.sync();
    settings();
  },
  disconnect: () => {
    db.disconnect();
    dlg.close();
    render();
  },
  'owner-key': () => ownerKey(db.userName()),
  copy: async (d) => {
    await navigator.clipboard.writeText($(`#${d.from}`).textContent);
    toast('تم النسخ');
  },
  'toast-undo': () => {
    toastUndo?.();
    toast('تم التراجع');
  },
};

let toastUndo = null;
let toastTimer;
function toast(text, undo = null) {
  toastUndo = undo;
  $('#toast').innerHTML = esc(text) + (undo ? '<button data-act="toast-undo">تراجع</button>' : '');
  $('#toast').classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('on'), undo ? 7000 : 2500);
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el) actions[el.dataset.act]?.(el.dataset, el);
});

dlg.addEventListener('change', async (e) => {
  const id = e.target.dataset.photoFor;
  const file = e.target.files?.[0];
  if (!id || !file) return;
  const label = e.target.parentElement;
  label.classList.add('busy');
  label.firstChild.textContent = 'جاري رفع الصورة';
  const path = await savePhoto(file, id);
  if (path) {
    db.commit({ op: 'photo', id, photo: path });
    toast('تم حفظ الصورة');
  } else {
    label.classList.remove('busy');
    label.firstChild.textContent = 'جرّب مرة ثانية';
    e.target.value = '';
  }
  if (path && label.isConnected) openItem(id);
});

dlg.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!submit) return;
  const btn = $('.primary', dlg);
  if (btn.disabled) return;
  btn.disabled = true;
  const result = await submit();
  btn.disabled = false;
  if (result !== false) dlg.close();
});

view.addEventListener('input', (e) => {
  if (e.target.id === 'u-count') {
    const c = num(e.target.value);
    use.count = Number.isInteger(c) ? c : 0;
    drawResult();
  } else if (e.target.id === 'u-model') {
    pick(e.target.value);
    render();
  } else if (e.target.closest('[data-lines=use]')) {
    use.lines = readLines($('[data-lines=use]'));
    drawResult();
  }
});

/* ---------- drawing ---------- */

const STATUS = {
  local: ['هذا الجهاز فقط', 'البيانات محفوظة على هذا الجهاز فقط.'],
  saving: ['جاري الحفظ', 'جاري الحفظ على GitHub.'],
  saved: ['محفوظ ✓', 'كل شيء محفوظ على GitHub.'],
  offline: ['بانتظار الإنترنت', 'التغييرات محفوظة هنا، وتُرسل عند رجوع الاتصال.'],
  auth: ['المفتاح لا يعمل', 'المفتاح انتهى أو صلاحيته ناقصة. صاحبة المحل تجدّده من الإعدادات، ثم سجّل خروج وادخل بكودك.'],
};

/* ---------- signing in ---------- */

// null when the file is not published yet.
async function getJson(name) {
  const res = await fetch(name, { cache: 'no-store' });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${name} ${res.status}`);
  return res.json();
}

function loginView() {
  return `<form id="login" class="login" novalidate><h2>تسجيل الدخول</h2>
    <label>كودك الشخصي<input id="l-code" autocomplete="off" autocapitalize="characters" spellcheck="false" dir="ltr" placeholder="XXXX-XXXX-XXXX-XXXX"></label>
    <p class="error" role="alert"></p>
    <button class="primary wide">دخول</button>
    <p class="muted">تدخله مرة واحدة على كل جهاز. لا تعطِ كودك لأحد، لأن اسمك يظهر على كل حركة.</p></form>`;
}

view.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('.primary', view);
  const say = (text) => (($('.error', view).textContent = text), (btn.disabled = false));
  const code = $('#l-code').value;
  if (btn.disabled) return;
  if (!code.trim()) return say('اكتب كودك.');
  btn.disabled = true;
  try {
    const account = await openAccount(await getJson('accounts.json'), code);
    if (!account) return say('الكود غير صحيح. تأكد منه وحاول مرة ثانية.');
    const owner = account.role === 'owner';
    const token = await readKey(account, await getJson('key.json'));
    if (token && (await db.connect(token, owner))) {
      db.setName(account.name);
      return render();
    }
    if (!owner) return say('كودك صحيح، لكن النظام غير مفعّل الآن. خبّر صاحبة المحل.');
    say('');
    ownerKey(account.name);
  } catch {
    say('ما قدرنا نتصل. تأكد من الإنترنت وحاول مرة ثانية.');
  }
});

const VIEWS = { stock: stockView, use: useView, design: designView, models: modelsView, log: logView };

function render() {
  document.body.classList.toggle('out', !db.hasToken());
  if (!db.hasToken()) return void (view.innerHTML = loginView());
  const tab = VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'stock';
  view.innerHTML = VIEWS[tab]();
  loadPhotos(view);
  drawResult();
  for (const a of document.querySelectorAll('nav a'))
    a.hash === `#${tab}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
}

function drawStatus() {
  $('#sync').textContent = STATUS[db.status][0];
  $('#sync').dataset.s = db.status;
}

db.listen((changed, mine) => {
  drawStatus();
  if (!changed) return;
  // Another device's change must not wipe what is being typed on the use screen.
  if (!mine && view.contains(document.activeElement) && document.activeElement.matches('input, select')) drawResult();
  else render();
});
addEventListener('hashchange', () => {
  render();
  scrollTo(0, 0);
});

render();
drawStatus();
db.sync();

// Pages stay open for days on phones, so pick up a new version of the site by itself,
// but never while someone is in the middle of something.
let version;
async function checkVersion() {
  if (document.hidden) return;
  const res = await fetch('app.js', { cache: 'no-cache' }).catch(() => null);
  const now = res?.ok && res.headers.get('last-modified');
  if (!now) return;
  version ??= now;
  const busy = dlg.open || location.hash === '#use' || document.activeElement?.matches('input, select');
  if (now !== version && !busy) location.reload();
}
checkVersion();
setInterval(checkVersion, 60000);
document.addEventListener('visibilitychange', checkVersion);
navigator.storage?.persist?.();
navigator.serviceWorker?.register('sw.js');
