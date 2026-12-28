/* بند ٢ (دفعة ٣): تسعير طلب QR من موبايل الويتر لازم يعدي */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const fresh = {
  id: 'o-qr', source: 'qr', code: '', status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items: [{ id: 'm1', qty: 2 }, { id: 'm2', qty: 1 }]
};

describe('٢) تسعير QR من موبايل الويتر', () => {
  it('الويتر بيسعّر طلب QR جديد (code + أسعار من المنيو + pricedAt)', async () => {
    await h.seed(`restaurants/${RID}/orders/o-qr`, fresh);
    await assertSucceeds(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-qr`), {
      code: 1009,
      items: [
        { id: 'm1', name: 'برجر', price: 100, qty: 2, notes: '' },
        { id: 'm2', name: 'بيبسي', price: 15, qty: 1, notes: '' }
      ],
      pricedAt: Date.now()
    }));
  });

  it('الويتر مايستغلهاش لتغيير الأسعار بعد التسعير', async () => {
    await h.seed(`restaurants/${RID}/orders/o-qr`, Object.assign({}, fresh, {
      code: 1009, pricedAt: 500,
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2 }, { id: 'm2', name: 'بيبسي', price: 15, qty: 1 }]
    }));
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-qr`), {
      items: [{ id: 'm1', name: 'برجر', price: 1, qty: 2 }, { id: 'm2', name: 'بيبسي', price: 15, qty: 1 }],
      pricedAt: 501
    }));
  });

  it('الويتر مايستغلهاش لمسح سطر (عدد السطور لازم يفضل زي ما هو)', async () => {
    await h.seed(`restaurants/${RID}/orders/o-qr`, fresh);
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-qr`), {
      code: 1010,
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2, notes: '' }],
      pricedAt: Date.now()
    }));
  });

  it('الويتر مايسعّرش مرتين', async () => {
    await h.seed(`restaurants/${RID}/orders/o-qr`, fresh);
    const db = h.as('wait-1');
    await assertSucceeds(updateDoc(doc(db, `restaurants/${RID}/orders/o-qr`), {
      code: 1011,
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2, notes: '' }, { id: 'm2', name: 'بيبسي', price: 15, qty: 1, notes: '' }],
      pricedAt: 777
    }));
    await assertFails(updateDoc(doc(db, `restaurants/${RID}/orders/o-qr`), {
      items: [{ id: 'm1', name: 'برجر', price: 1, qty: 2, notes: '' }, { id: 'm2', name: 'بيبسي', price: 15, qty: 1, notes: '' }],
      pricedAt: 778
    }));
  });
});
