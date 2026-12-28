/* دفعة ٢٣: شروط أحمد الخمسة قبل النشر — كلها لازم تترفض، والشغل العادي يعدّي */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const items = [
  { id: 'm1', name: 'برجر', price: 100, qty: 2 },
  { id: 'm2', name: 'بيبسي', price: 20, qty: 1 }
];
const order = (id, over = {}) => ({
  id, code: 9600, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items, total: 220, pricedAt: Date.now(), ...over
});

describe('الشروط الخمسة — لازم تترفض', () => {
  it('١: الكاشير يغيّر سعر سطر موجود', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    const changed = [{ id: 'm1', name: 'برجر', price: 1, qty: 2 }, items[1]];
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`), { items: changed }));
  });

  it('١ب: الويتر يغيّر سعر سطر موجود', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    const changed = [{ id: 'm1', name: 'برجر', price: 1, qty: 2 }, items[1]];
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-a`), { items: changed }));
  });

  it('٢: إضافة حقل source لسجل موجود', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`), { source: 'pos' }));
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-a`), { source: 'qr' }));
  });

  it('٣: الويتر يكتب voids', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-a`),
      { voids: [{ lineIndex: 0, qty: 1, by: 'ويتر', at: Date.now() }] }));
  });

  it('٤: خصم من غير موافقة سارية', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`),
      { discount: { amount: 10, reason: 'x', by: 'كاشير', byId: 'cash-1', role: 'cashier', at: Date.now() } }));
  });

  it('٥: كتابة بتخلط سطور مع فلوس في نفس العملية', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`),
      { items: items.concat([{ id: 'm3', name: 'جديد', price: 10, qty: 1 }]), paid: 100, status: 'partial' }));
  });
});

describe('الشغل العادي — لازم يعدّي', () => {
  it('كاشير يضيف سطر على أوردر جديد', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`),
      { items: items.concat([{ id: 'm3', name: 'جديد', price: 10, qty: 1 }]) }));
  });

  it('كاشير يسجّل دفع لوحده (من غير سطور)', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`),
      { status: 'paid', paid: 220, paidAt: Date.now(), payments: [{ amount: 220, at: Date.now() }] }));
  });

  it('ويتر يضيف سطر على أوردر جديد', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertSucceeds(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-a`),
      { items: items.concat([{ id: 'm3', name: 'ويتر', price: 10, qty: 1 }]) }));
  });

  it('مالك يغيّر الخصم على أوردر (دور أعلى)', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertSucceeds(updateDoc(doc(h.as('owner-1'), `restaurants/${RID}/orders/o-a`),
      { discount: { amount: 10, reason: 'x', by: 'مالك', byId: 'owner-1', role: 'owner', at: Date.now() } }));
  });

  it('كاشير يعلّم الشيل من غير فلوس', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-a`),
      { voids: [{ lineIndex: 0, qty: 1, by: 'مدير', at: Date.now() }] }));
  });
});
