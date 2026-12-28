/* بند ٢ (دفعة ٢): removed و discountLog و payments و refunds — إضافة بس */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const items = [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }];
const base = (over = {}) => ({
  id: 'o-l', code: 1001, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items, ...over
});
const entry = (n) => ({ name: 'برجر', price: 100, qty: 1, amount: 100, by: 'كاشير', at: 1000 + n, reason: 'سبب ' + n });

describe('٢) السجلات إضافة بس', () => {
  it('الكاشير مايعدلش سطر قديم في removed', async () => {
    await h.seed(`restaurants/${RID}/orders/o-l`, base({ removed: [entry(1)] }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-l`), {
      removed: [Object.assign({}, entry(1), { amount: 1 })]
    }));
  });

  it('الكاشير مايمسحش سطر من removed', async () => {
    await h.seed(`restaurants/${RID}/orders/o-l`, base({ removed: [entry(1), entry(2)] }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-l`), { removed: [entry(1)] }));
  });

  it('الكاشير بيضيف سطر جديد في removed', async () => {
    await h.seed(`restaurants/${RID}/orders/o-l`, base({ removed: [entry(1)] }));
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-l`), { removed: [entry(1), entry(2)] }));
  });

  it('الكاشير مايعدلش discountLog قديم', async () => {
    await h.seed(`restaurants/${RID}/orders/o-l`, base({ discountLog: [{ act: 'set', amount: 10, at: 1 }] }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-l`), {
      discountLog: [{ act: 'set', amount: 99, at: 1 }]
    }));
  });

  it('الكاشير بيضيف في discountLog', async () => {
    await h.seed(`restaurants/${RID}/orders/o-l`, base({ discountLog: [{ act: 'set', amount: 10, at: 1 }] }));
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-l`), {
      discountLog: [{ act: 'set', amount: 10, at: 1 }, { act: 'clear', amount: 10, at: 2 }]
    }));
  });

  it('الكاشير مايمسحش دفعة قديمة', async () => {
    await h.seed(`restaurants/${RID}/orders/o-l`, base({ payments: [{ id: 'p1', amount: 50, at: 1 }] }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-l`), { payments: [] }));
  });

  it('الكاشير بيضيف دفعة جديدة', async () => {
    await h.seed(`restaurants/${RID}/orders/o-l`, base({ payments: [{ id: 'p1', amount: 50, at: 1 }] }));
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-l`), {
      payments: [{ id: 'p1', amount: 50, at: 1 }, { id: 'p2', amount: 50, at: 2 }]
    }));
  });

  it('الكاشير مايمسحش استرداد قديم', async () => {
    await h.seed(`restaurants/${RID}/orders/o-l`, base({ refunds: [{ id: 'r1', amount: 10, at: 1 }] }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-l`), { refunds: [] }));
  });

  it('الويتر مايلمسش سجلات الخصم أصلاً', async () => {
    await h.seed(`restaurants/${RID}/orders/o-l`, base({ discountLog: [{ act: 'set', amount: 10, at: 1 }] }));
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-l`), {
      discountLog: [{ act: 'set', amount: 10, at: 1 }, { act: 'clear', amount: 10, at: 2 }]
    }));
  });

  it('تسعير طلب QR (نفس عدد السطور + pricedAt) بيعدي للكاشير', async () => {
    await h.seed(`restaurants/${RID}/orders/o-qr`, base({ id: 'o-qr', source: 'qr', code: '', items: [{ id: 'm1', qty: 1 }] }));
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-qr`), {
      code: 1005, items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1, notes: '' }], pricedAt: Date.now()
    }));
  });
});
