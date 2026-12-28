/* بند ١ (دفعة ٣): pricedAt مقفول بعد أول تسعير، والمسح من غير removed مرفوض تمامًا */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const priced = (over = {}) => ({
  id: 'o-p', code: 1002, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }],
  pricedAt: 111, ...over
});

describe('١) pricedAt مقفول', () => {
  it('الكاشير مايغيّرش pricedAt بعد ما اتحدد', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, priced());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), { pricedAt: 999 }));
  });

  it('الكاشير مايمسحش سطر برفع pricedAt', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, priced({
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }, { id: 'm2', name: 'بيبسي', price: 15, qty: 1 }]
    }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), {
      pricedAt: 999,
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }]
    }));
  });

  it('الكاشير مايمسحش سطر خالص من غير removed', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, priced({
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }, { id: 'm2', name: 'بيبسي', price: 15, qty: 1 }]
    }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), {
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }]
    }));
  });

  it('الكاشير مايغيّرش سعر سطر بعد التسعير من غير أي تسجيل', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, priced());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), {
      items: [{ id: 'm1', name: 'برجر', price: 50, qty: 1 }]
    }));
  });

  it('حتى لو ضاف سطر في removed، تغيير السعر مرفوض (الثغرة اتقفلت بـvoids)', async () => {
    /* قبل voids كان الحد ده مفتوح: سطر removed كان بيسمح بتغيير سعر سطر موجود.
       دلوقتي items لازم تفضل زي ما هي (prefix)، والشيل بيتسجل في voids بس. */
    await h.seed(`restaurants/${RID}/orders/o-p`, priced());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), {
      items: [{ id: 'm1', name: 'برجر', price: 50, qty: 1 }],
      removed: [{ name: 'برجر', price: 100, qty: 1, amount: 100, by: 'كاشير', at: Date.now(), reason: 'تعديل' }]
    }));
  });

  it('الويتر مايغيّرش pricedAt', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, priced());
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-p`), { pricedAt: 999 }));
  });

  it('أول تسعير لطلب QR بيعدي (نفس عدد السطور)', async () => {
    await h.seed(`restaurants/${RID}/orders/o-fresh`, {
      id: 'o-fresh', source: 'qr', code: '', status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', qty: 2 }]
    });
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-fresh`), {
      code: 1007,
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2, notes: '' }],
      pricedAt: Date.now()
    }));
  });
});
