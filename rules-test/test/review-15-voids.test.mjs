/* دفعة ٧: الشيل في voids — رقم السطر والكمية بس، والسعر من items */
import assert from 'assert';
import { readFileSync } from 'fs';
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

function extractFn(name) {
  const start = html.indexOf('function ' + name + '(');
  assert(start >= 0, 'مش لاقي ' + name);
  let depth = 0;
  for (let j = html.indexOf('{', start); j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}') { depth--; if (!depth) return html.slice(start, j + 1); }
  }
  throw new Error('قوسين مش مقفولين في ' + name);
}
function loadFns(names, db, cloud) {
  return new Function('db', 'cloud', names.map(extractFn).join('\n') + '\nreturn {' + names.join(',') + '};')(db, cloud || {apr:{}});
}

describe('حساب voids في الكود', () => {
  const db = { settings: { service: 0 }, tables: [], menu: [] };
  const { orderTotal, voidQtyFor, voidAmountOf } = loadFns(['orderType', 'aprOf', 'discOf', 'voidsOf', 'voidQtyFor', 'voidAmountOf', 'orderTotal'], db);

  it('صنف بكمية ٣ اتمسح منه واحد → المطلوب قيمة ٢', () => {
    const o = { type: 'takeaway', items: [{ id: 'm1', name: 'برجر', price: 100, qty: 3 }],
                voids: [{ lineIndex: 0, qty: 1, by: 'كاشير' }] };
    assert.strictEqual(orderTotal(o).total, 200);
    assert.strictEqual(voidAmountOf(o), 100);
  });

  it('السعر بيتقري من items مش من السجل', () => {
    const o = { type: 'takeaway', items: [{ id: 'm1', name: 'برجر', price: 100, qty: 3 }],
                voids: [{ lineIndex: 0, qty: 1, price: 1, amount: 1 }] };
    assert.strictEqual(voidAmountOf(o), 100);
    assert.strictEqual(orderTotal(o).total, 200);
  });

  it('المخصوم مايزيدش عن كمية السطر', () => {
    const o = { type: 'takeaway', items: [{ id: 'm1', name: 'برجر', price: 100, qty: 3 }],
                voids: [{ lineIndex: 0, qty: 9 }] };
    assert.strictEqual(voidQtyFor(o, 0), 3);
    assert.strictEqual(orderTotal(o).total, 0);
  });

  it('voids متكررة على نفس السطر بتتجمع', () => {
    const o = { type: 'takeaway', items: [{ id: 'm1', name: 'برجر', price: 100, qty: 3 }],
                voids: [{ lineIndex: 0, qty: 1 }, { lineIndex: 0, qty: 1 }] };
    assert.strictEqual(voidQtyFor(o, 0), 2);
    assert.strictEqual(orderTotal(o).total, 100);
  });

  it('removed القديم مابيتخصمش (مفيش خصم مزدوج)', () => {
    const o = { type: 'takeaway', items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2 }],
                removed: [{ name: 'برجر', price: 100, qty: 1, amount: 100 }] };
    assert.strictEqual(orderTotal(o).total, 200);
  });

  it('خدمة الترابيزة بتتحسب على الصافي', () => {
    const db2 = { settings: { service: 10 }, tables: [{ id: 't1', name: '1' }], menu: [] };
    const f = loadFns(['orderType', 'aprOf', 'discOf', 'voidsOf', 'voidQtyFor', 'voidAmountOf', 'orderTotal'], db2);
    const o = { type: 'dine', tableId: 't1', items: [{ id: 'm1', name: 'برجر', price: 100, qty: 3 }],
                voids: [{ lineIndex: 0, qty: 1 }] };
    assert.strictEqual(f.orderTotal(o).sub, 200);
    assert.strictEqual(f.orderTotal(o).svc, 20);
    assert.strictEqual(f.orderTotal(o).total, 220);
  });

  it('الفاتورة والمطبخ والتقرير بيستخدموا voidQtyFor', () => {
    assert.ok(/const vq = voidQtyFor\(o,ix\); const q = Math\.max\(0,\(Number\(i\.qty\)\|\|0\)-vq\)/.test(html), 'الفاتورة');
    assert.ok(/const vq = voidQtyFor\(o,ix\); const q = Math\.max\(0,\(Number\(i\.qty\)\|\|0\)-vq\)/.test(html), 'المطبخ');
    assert.ok(/const q = Math\.max\(0, \(Number\(i\.qty\)\|\|0\) - voidQtyFor\(o, ix\)\)/.test(html), 'التقرير');
    assert.ok(!/pushLog\(o, 'removed'/.test(html), 'لسه بيكتب في removed');
  });
});

describe('قواعد voids', () => {
  let h;
  before(async () => { h = await boot(); });
  beforeEach(async () => { await h.reset(); });
  after(async () => { await h.env.cleanup(); });

  const base = (over = {}) => ({
    id: 'o-v', code: 4001, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
    items: [{ id: 'm1', name: 'برجر', price: 100, qty: 3 }], ...over
  });

  it('المدير بيضيف شيل في voids، والكاشير ممنوع', async () => {
    await h.seed(`restaurants/${RID}/orders/o-v`, base());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-v`), {
      voids: [{ lineIndex: 0, qty: 1, by: 'كاشير', at: Date.now(), reason: 'واحد رجع' }]
    }));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-v`), {
      voids: [{ lineIndex: 0, qty: 1, by: 'مدير', at: Date.now(), reason: 'واحد رجع' }]
    }));
  });

  it('تعديل سطر قديم في voids مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-v`, base({ voids: [{ lineIndex: 0, qty: 1, by: 'كاشير', at: 1 }] }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-v`), {
      voids: [{ lineIndex: 0, qty: 2, by: 'كاشير', at: 1 }]
    }));
  });

  it('مسح سطر من voids مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-v`, base({ voids: [{ lineIndex: 0, qty: 1, at: 1 }, { lineIndex: 0, qty: 1, at: 2 }] }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-v`), {
      voids: [{ lineIndex: 0, qty: 1, at: 1 }]
    }));
  });

  it('أي تغيير في سعر سطر مرفوض في كل الحالات', async () => {
    await h.seed(`restaurants/${RID}/orders/o-v`, base());
    const db = h.as('cash-1');
    for (const patch of [
      { items: [{ id: 'm1', name: 'برجر', price: 1, qty: 3 }] },
      { items: [{ id: 'm1', name: 'برجر', price: 1, qty: 3 }], voids: [{ lineIndex: 0, qty: 1 }] },
      { items: [{ id: 'm1', name: 'برجر', price: 1, qty: 3 }], removed: [{ name: 'برجر', qty: 1, amount: 100 }] },
      { items: [{ id: 'm1', name: 'برجر', price: 1, qty: 3 }], discountLog: [{ act: 'set', amount: 1 }] }
    ]) {
      await assertFails(updateDoc(doc(db, `restaurants/${RID}/orders/o-v`), patch));
    }
  });

  it('أوردر ٣ قطع، اتمسح واحد بموافقة المدير، والكاشير قبض قيمة ٢', async () => {
    const c = h.as('cash-1');
    await assertSucceeds(setDoc(doc(c, `restaurants/${RID}/orders/o-pay`), base({ id: 'o-pay', code: 4002 })));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-pay`), {
      voids: [{ lineIndex: 0, qty: 1, by: 'مدير', at: Date.now(), reason: 'واحد رجع' }]
    }));
    await assertSucceeds(updateDoc(doc(c, `restaurants/${RID}/orders/o-pay`), {
      status: 'paid', paid: 200, paidAt: Date.now(), paidBy: 'كاشير',
      payments: [{ id: 'p1', amount: 200, method: 'cash', at: Date.now(), by: 'كاشير' }]
    }));
  });

  it('الويتر مايلمسش voids', async () => {
    await h.seed(`restaurants/${RID}/orders/o-v`, base());
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-v`), {
      voids: [{ lineIndex: 0, qty: 1, by: 'ويتر', at: Date.now() }]
    }));
  });
});
