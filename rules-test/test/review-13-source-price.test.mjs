/* دفعة ٥: source مقفول لكل الأدوار، والكاشير مايغيّرش سعر سطر موجود */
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
  id: 'o-s', code: 1001, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items, ...over
});
const rmEntry = { name: 'بيبسي', price: 15, qty: 2, amount: 30, by: 'كاشير', at: Date.now(), reason: 'طلب غلط' };

describe('source مقفول بعد الإنشاء', () => {
  it('الويتر مايضيفش source: qr لأوردر عادي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-s`, order());
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-s`), { source: 'qr' }));
  });

  it('الكاشير مايضيفش source: qr لأوردر عادي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-s`, order());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-s`), { source: 'qr' }));
  });

  it('المالك كمان مايغيّرش source', async () => {
    await h.seed(`restaurants/${RID}/orders/o-s`, order());
    await assertFails(updateDoc(doc(h.as('owner-1'), `restaurants/${RID}/orders/o-s`), { source: 'qr' }));
  });

  it('طلب QR مايتحولش لأوردر عادي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-q`, order({ id: 'o-q', source: 'qr' }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-q`), { source: '' }));
  });
});

describe('الكاشير مايغيّرش سعر سطر موجود', () => {
  it('مع إضافة سطر جديد', async () => {
    await h.seed(`restaurants/${RID}/orders/o-s`, order());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-s`), {
      items: [{ id: 'm1', name: 'برجر', price: 1, qty: 1 }, items[1], { id: 'm3', name: 'شيبسي', price: 20, qty: 1 }]
    }));
  });

  it('مع الكتابة في removed (مسح سطر كامل + تغيير سعر سطر تاني)', async () => {
    await h.seed(`restaurants/${RID}/orders/o-s`, order());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-s`), {
      items: [{ id: 'm1', name: 'برجر', price: 1, qty: 1 }],
      removed: [rmEntry]
    }));
  });

  it('الإضافة العادية لسه شغالة', async () => {
    await h.seed(`restaurants/${RID}/orders/o-s`, order());
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-s`), {
      items: items.concat([{ id: 'm3', name: 'شيبسي', price: 20, qty: 1 }])
    }));
  });

  it('الشيل بقى في voids — الكاشير ممنوع، المدير مسموح', async () => {
    await h.seed(`restaurants/${RID}/orders/o-s`, order());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-s`), {
      voids: [{ lineIndex: 1, qty: 1, by: 'كاشير', at: Date.now(), reason: 'واحد رجع' }]
    }));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-s`), {
      voids: [{ lineIndex: 1, qty: 1, by: 'مدير', at: Date.now(), reason: 'واحد رجع' }]
    }));
  });

  it('مسح سطر من items مرفوض حتى مع voids', async () => {
    await h.seed(`restaurants/${RID}/orders/o-s`, order());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-s`), {
      items: [items[0]], voids: [{ lineIndex: 1, qty: 2, by: 'كاشير', at: Date.now(), reason: 'شيل' }]
    }));
  });

  it('تغيير أي سعر مع voids مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-s`, order());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-s`), {
      items: [{ id: 'm1', name: 'برجر', price: 1, qty: 1 }, items[1]],
      voids: [{ lineIndex: 1, qty: 1, by: 'كاشير', at: Date.now(), reason: 'شيل' }]
    }));
  });
});
