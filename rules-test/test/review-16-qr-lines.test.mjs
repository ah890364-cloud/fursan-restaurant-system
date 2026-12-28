/* دفعة ٨: سطور طلب QR = id و qty بس، والفحص لحد ٤٠ سطر */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const order = (items) => ({
  tableId: 't1', type: 'dine', status: 'new', createdAt: Date.now(), sentAt: Date.now(),
  items, note: '', customer: { name: 'أحمد', phone: '01000000000', address: '' },
  source: 'qr', rid: RID
});

describe('سطور طلب QR', () => {
  it('٢٠ سطر سليمين بيعدوا (السقف العملي)', async () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ id: 'm' + (i + 1), qty: 1 }));
    await assertSucceeds(setDoc(doc(h.anon(), `restaurants/${RID}/orders/qr20`), order(items)));
  });

  it('سطر أخير فيه price بيترفض', async () => {
    const items = Array.from({ length: 20 }, (_, i) => ({ id: 'm' + (i + 1), qty: 1 }));
    items[19] = { id: 'm20', qty: 1, price: 1 };
    await assertFails(setDoc(doc(h.anon(), `restaurants/${RID}/orders/qr20p`), order(items)));
  });

  it('سطر فيه name بيترفض', async () => {
    await assertFails(setDoc(doc(h.anon(), `restaurants/${RID}/orders/qrname`),
      order([{ id: 'm1', qty: 1, name: 'برجر' }])));
  });

  it('٢١ سطر بيترفض', async () => {
    const items = Array.from({ length: 21 }, (_, i) => ({ id: 'm' + (i + 1), qty: 1 }));
    await assertFails(setDoc(doc(h.anon(), `restaurants/${RID}/orders/qr21`), order(items)));
  });

  it('سطر مش كائن بيترفض', async () => {
    for (const bad of [null, 'x', true, 5]) {
      await assertFails(setDoc(doc(h.anon(), `restaurants/${RID}/orders/qrbad`), order([bad])));
    }
  });
});

describe('ترتيب سطور الأوردر (prefix)', () => {
  const items = [
    { id: 'm1', name: 'برجر', price: 100, qty: 1 },
    { id: 'm2', name: 'بيبسي', price: 15, qty: 2 }
  ];
  const base = {
    id: 'o-pref', code: 5001, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(), items
  };

  it('الكاشير بيضيف سطر في الآخر → بيعدي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-pref`, base);
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-pref`), {
      items: items.concat([{ id: 'm3', name: 'شيبسي', price: 20, qty: 1 }])
    }));
  });

  it('إعادة ترتيب السطور مرفوضة', async () => {
    await h.seed(`restaurants/${RID}/orders/o-pref`, base);
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-pref`), {
      items: [items[1], items[0], { id: 'm3', name: 'شيبسي', price: 20, qty: 1 }]
    }));
  });

  it('الويتر كمان مايعيدش الترتيب', async () => {
    await h.seed(`restaurants/${RID}/orders/o-pref`, base);
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-pref`), {
      items: [items[1], items[0]]
    }));
  });

  it('حذف سطر كامل مرفوض للكاشير (الشيل في voids)', async () => {
    await h.seed(`restaurants/${RID}/orders/o-pref`, base);
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-pref`), {
      items: [items[0]]
    }));
  });
});
