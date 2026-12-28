/* بند ١ (دفعة ٢): الويتر ممنوع يقفل مدفوع أو يلغي، وممنوع يغيّر سعر أو يمسح سطر */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const items = [
  { id: 'm1', name: 'برجر', price: 100, qty: 1 },
  { id: 'm2', name: 'بيبسي', price: 15, qty: 2 }
];
const order = (over = {}) => ({
  id: 'o-w', code: 1001, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items, ...over
});

describe('١) حدود الويتر', () => {
  it('مايقفلش الفاتورة مدفوعة', async () => {
    await h.seed(`restaurants/${RID}/orders/o-w`, order());
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-w`), { status: 'paid' }));
  });

  it('مايلغيش الأوردر', async () => {
    await h.seed(`restaurants/${RID}/orders/o-w`, order());
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-w`), { status: 'canceled' }));
  });

  it('لسه بيعلّم «تم التسليم» عادي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-w`, order());
    await assertSucceeds(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-w`), { status: 'served', servedAt: Date.now() }));
  });

  it('مايغيّرش سعر صنف موجود', async () => {
    await h.seed(`restaurants/${RID}/orders/o-w`, order());
    const changed = [{ id: 'm1', name: 'برجر', price: 1, qty: 1 }, items[1]];
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-w`), { items: changed }));
  });

  it('مايغيّرش كمية سطر موجود', async () => {
    await h.seed(`restaurants/${RID}/orders/o-w`, order());
    const changed = [items[0], { id: 'm2', name: 'بيبسي', price: 15, qty: 9 }];
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-w`), { items: changed }));
  });

  it('مايمسحش سطر', async () => {
    await h.seed(`restaurants/${RID}/orders/o-w`, order());
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-w`), { items: [items[0]] }));
  });

  it('بيضيف سطر جديد عادي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-w`, order());
    const added = items.concat([{ id: 'm3', name: 'شيبسي', price: 20, qty: 1 }]);
    await assertSucceeds(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-w`), { items: added }));
  });

  it('المدير بيشيل عن طريق voids بس — السطور مابتتلمسش', async () => {
    await h.seed(`restaurants/${RID}/orders/o-w`, order());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-w`), { items: [items[0]] }));
    /* الكاشير مايلمسش voids — بيبعت طلب موافقة للمدير */
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-w`), {
      voids: [{ lineIndex: 1, qty: 2, by: 'كاشير', at: Date.now(), reason: 'طلب غلط' }]
    }));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-w`), {
      voids: [{ lineIndex: 1, qty: 2, by: 'مدير', at: Date.now(), reason: 'طلب غلط' }]
    }));
  });
});
