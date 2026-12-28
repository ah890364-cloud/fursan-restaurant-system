/* سيناريو متكامل بالقواعد الجديدة: كاشير وويتر بيعملوا أوردر، يضيفوا ويمسحوا،
   الكاشير يقبض، وتسعير طلب QR يشتغل. */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc, getDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { h.reset && await h.reset(); });
after(async () => { await h.env.cleanup(); });

const line = (id, name, price, qty) => ({ id, name, price, qty, notes: '' });

describe('سيناريو الشيفت الكامل', () => {
  it('ويتر: يعمل أوردر، يضيف صنف، ومايمسحش', async () => {
    const w = h.as('wait-1');
    await assertSucceeds(setDoc(doc(w, `restaurants/${RID}/orders/e2e-w`), {
      id: 'e2e-w', code: 2001, status: 'new', type: 'dine', tableId: 't1', rid: RID,
      createdAt: Date.now(), sentAt: Date.now(), items: [line('m1', 'برجر', 100, 1)]
    }));
    await assertSucceeds(updateDoc(doc(w, `restaurants/${RID}/orders/e2e-w`), {
      items: [line('m1', 'برجر', 100, 1), line('m2', 'بيبسي', 15, 2)]
    }));
    await assertFails(updateDoc(doc(w, `restaurants/${RID}/orders/e2e-w`), {
      items: [line('m1', 'برجر', 100, 1)]
    }));
    await assertFails(updateDoc(doc(w, `restaurants/${RID}/orders/e2e-w`), { status: 'paid' }));
  });

  it('كاشير: يضيف صنف، يمسح صنف بتسجيل، ويقبض', async () => {
    const c = h.as('cash-1');
    await assertSucceeds(setDoc(doc(c, `restaurants/${RID}/orders/e2e-c`), {
      id: 'e2e-c', code: 2002, status: 'new', type: 'dine', tableId: 't1', rid: RID,
      createdAt: Date.now(), sentAt: Date.now(),
      items: [line('m1', 'برجر', 100, 1), line('m2', 'بيبسي', 15, 2)]
    }));
    /* يضيف صنف */
    await assertSucceeds(updateDoc(doc(c, `restaurants/${RID}/orders/e2e-c`), {
      items: [line('m1', 'برجر', 100, 1), line('m2', 'بيبسي', 15, 2), line('m3', 'شيبسي', 20, 1)]
    }));
    /* يمسح صنف: الكاشير ممنوع يكتب voids، المدير هو اللي بيشيل */
    await assertFails(updateDoc(doc(c, `restaurants/${RID}/orders/e2e-c`), {
      voids: [{ lineIndex: 2, qty: 1, by: 'كاشير', byId: 'cash-1', at: Date.now(), reason: 'العميل غيّر طلبه' }]
    }));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/e2e-c`), {
      voids: [{ lineIndex: 2, qty: 1, by: 'مدير', byId: 'mgr-1', at: Date.now(), reason: 'العميل غيّر طلبه' }]
    }));
    /* ولو حاول يشيل السطر من items → مرفوض */
    await assertFails(updateDoc(doc(c, `restaurants/${RID}/orders/e2e-c`), {
      items: [line('m1', 'برجر', 100, 1), line('m2', 'بيبسي', 15, 2)]
    }));
    /* يقبض */
    await assertSucceeds(updateDoc(doc(c, `restaurants/${RID}/orders/e2e-c`), {
      status: 'paid', paid: 130, paidAt: Date.now(), paidBy: 'كاشير',
      payments: [{ id: 'p1', amount: 130, method: 'cash', at: Date.now(), by: 'كاشير' }]
    }));
  });

  it('طلب QR: الزائر يطلب، الكاشير يسعّره، والويتر كمان', async () => {
    const g = h.anon();
    await assertSucceeds(setDoc(doc(g, `restaurants/${RID}/orders/e2e-qr1`), {
      tableId: 't1', type: 'dine', status: 'new', createdAt: Date.now(), sentAt: Date.now(),
      items: [{ id: 'm1', qty: 2 }], note: 'من غير شطة',
      customer: { name: 'أحمد', phone: '01000000000', address: '' }, source: 'qr', rid: RID
    }));
    await assertSucceeds(setDoc(doc(g, `restaurants/${RID}/orders/e2e-qr2`), {
      tableId: 't1', type: 'dine', status: 'new', createdAt: Date.now(), sentAt: Date.now(),
      items: [{ id: 'm2', qty: 1 }], note: '',
      customer: { name: 'منى', phone: '01000000001', address: '' }, source: 'qr', rid: RID
    }));
    /* الكاشير بيسعّر الأول */
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/e2e-qr1`), {
      code: 2010, items: [line('m1', 'برجر', 100, 2)], pricedAt: Date.now()
    }));
    /* الويتر بيسعّر التاني */
    await assertSucceeds(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/e2e-qr2`), {
      code: 2011, items: [line('m2', 'بيبسي', 15, 1)], pricedAt: Date.now()
    }));
    /* بعد التسعير مفيش تغيير سعر */
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/e2e-qr1`), {
      items: [line('m1', 'برجر', 1, 2)]
    }));
    const snap = await getDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/e2e-qr1`));
    if (snap.exists()) {
      const d = snap.data();
      if (d.items && d.items[0]) {
        if (Number(d.items[0].price) !== 100) throw new Error('السعر اتغير في السيرفر!');
      }
    }
  });
});
