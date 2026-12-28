/* بند ٣: حقول الفلوس والخصم والإلغاء — مسموحة لمين وبإيه */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const order = (over = {}) => ({
  id: 'o-3', code: 1001, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }], ...over
});

describe('٣) فلوس وخصم وإلغاء', () => {
  it('الويتر مايلمسش سعر ولا دفع ولا خصم ولا إلغاء', async () => {
    await h.seed(`restaurants/${RID}/orders/o-3`, order());
    const db = h.as('wait-1');
    for (const patch of [{ paid: 50 }, { payments: [{ amount: 50 }] }, { discount: { amount: 10 } },
                         { price: 1 }, { canceledBy: 'حد' }, { cancelReason: 'سبب' }]) {
      await assertFails(updateDoc(doc(db, `restaurants/${RID}/orders/o-3`), patch));
    }
    /* الويتر بيضيف سطر جديد بس — مش بيعدّل سطر قديم */
    await assertSucceeds(updateDoc(doc(db, `restaurants/${RID}/orders/o-3`),
      { items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }, { id: 'm2', name: 'بيبسي', price: 15, qty: 1 }] }));
  });

  it('الكاشير بيسجل دفع وخصم عادي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-4`, order({ id: 'o-4' }));
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-4`), { paid: 100, payments: [{ amount: 100 }] }));
  });

  it('بعد الإلغاء السجل مقفول حتى للكاشير', async () => {
    await h.seed(`restaurants/${RID}/orders/o-5`, order({ id: 'o-5', status: 'canceled', canceledBy: 'المدير' }));
    const db = h.as('cash-1');
    await assertFails(updateDoc(doc(db, `restaurants/${RID}/orders/o-5`), { cancelReason: 'سبب تاني' }));
    await assertFails(updateDoc(doc(db, `restaurants/${RID}/orders/o-5`), { paid: 10 }));
    await assertFails(updateDoc(doc(db, `restaurants/${RID}/orders/o-5`), { status: 'new' }));
  });

  it('الكاشير مايغيّرش رقم الفاتورة بعد ما يتحدد', async () => {
    await h.seed(`restaurants/${RID}/orders/o-6`, order({ id: 'o-6' }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-6`), { code: 2002 }));
  });

  it('المالك والمدير ليهم كل الحقول', async () => {
    await h.seed(`restaurants/${RID}/orders/o-7`, order({ id: 'o-7' }));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-7`), { paid: 100, discount: { amount: 5 }, cancelReason: 'اختبار' }));
  });
});
