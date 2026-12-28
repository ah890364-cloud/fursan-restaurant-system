/* بند (دفعة ٤): firstPricing لطلبات QR بس — أوردر عادي مايتسعّرش */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

/* أوردر عادي (مش QR) فيه pricedAt — المحاولة: تغيير سعر + pricedAt جديد */
const normal = {
  id: 'o-n', code: 1003, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }],
  pricedAt: 500
};

describe('firstPricing لطلبات QR بس', () => {
  it('الويتر مايغيّرش سعر أوردر عادي حتى لو معاه pricedAt', async () => {
    await h.seed(`restaurants/${RID}/orders/o-n`, normal);
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-n`), {
      items: [{ id: 'm1', name: 'برجر', price: 1, qty: 1 }],
      pricedAt: 900
    }));
  });

  it('الكاشير مايغيّرش سعر أوردر عادي حتى لو معاه pricedAt', async () => {
    await h.seed(`restaurants/${RID}/orders/o-n`, normal);
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-n`), {
      items: [{ id: 'm1', name: 'برجر', price: 1, qty: 1 }],
      pricedAt: 900
    }));
  });

  it('أوردر عادي من غير pricedAt مايتسعّرش كأنه QR', async () => {
    await h.seed(`restaurants/${RID}/orders/o-n2`, {
      id: 'o-n2', code: 1004, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', qty: 1 }]
    });
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-n2`), {
      items: [{ id: 'm1', name: 'برجر', price: 1, qty: 1 }],
      pricedAt: Date.now()
    }));
  });

  it('طلب QR متسعّر قبل كده مايتسعّرش تاني', async () => {
    await h.seed(`restaurants/${RID}/orders/o-q2`, {
      id: 'o-q2', source: 'qr', code: 1005, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }], pricedAt: 111
    });
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-q2`), {
      items: [{ id: 'm1', name: 'برجر', price: 1, qty: 1 }],
      pricedAt: 222
    }));
  });

  it('طلب QR جديد لسه ما اتسعّرش: الويتر بيسعّره عادي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-q3`, {
      id: 'o-q3', source: 'qr', code: '', status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', qty: 2 }]
    });
    await assertSucceeds(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-q3`), {
      code: 1006,
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2, notes: '' }],
      pricedAt: Date.now()
    }));
  });
});
