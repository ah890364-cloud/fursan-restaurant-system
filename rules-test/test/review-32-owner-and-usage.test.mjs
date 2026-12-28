/* دفعة ٢٤: المدير مايغيّرش ownerUid/product، وعدّاد التجربة إجباري مع أوردر الموظف */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc, writeBatch, increment } from 'firebase/firestore';

let h;
before(async () => { await boot().then(x => { h = x; }); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const order = (id) => ({
  id, code: 9700, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }], total: 100
});

describe('١) المدير مايغيّرش ownerUid ولا product', () => {
  it('سالب: المدير ينقل الملكية', async () => {
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}`), { ownerUid: 'mgr-1' }));
  });

  it('سالب: المالك ينقل الملكية بنفسه', async () => {
    await assertFails(updateDoc(doc(h.as('owner-1'), `restaurants/${RID}`), { ownerUid: 'mgr-1' }));
  });

  it('سالب: المدير يقلب المنتج لعيادة', async () => {
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}`), { product: 'clinic' }));
  });

  it('موجب: الأدمن ينقل الملكية', async () => {
    const admin = h.as('admin-1', { email: 'ah890364@gmail.com', email_verified: true });
    await assertSucceeds(updateDoc(doc(admin, `restaurants/${RID}`), { ownerUid: 'owner-1' }));
  });

  it('موجب: المدير بيعدّل الإعدادات عادي', async () => {
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}`),
      { settings: { name: 'اسم جديد', service: 10 } }));
  });
});

describe('٢) عدّاد التجربة إجباري مع أوردر الموظف', () => {
  const trial = async () => {
    await updateDoc(doc(h.as('owner-1'), `restaurants/${RID}`), {}).catch(() => {});
  };

  beforeEach(async () => {
    /* نخلي الحساب تجربة */
    await h.env.withSecurityRulesDisabled(async ctx => {
      const db = ctx.firestore();
      const ref = doc(db, `restaurants/${RID}`);
      const snap = await (await import('firebase/firestore')).getDoc(ref);
      const data = snap.data();
      data.sub = Object.assign({}, data.sub, { trial: true, end: Date.now() + 5 * 86400000 });
      data.usage = { orders: 3, cap: 75 };
      await setDoc(ref, data);
    });
  });

  it('سالب: أوردر موظف من غير زيادة العدّاد', async () => {
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`), order('o-a')));
  });

  it('موجب: أوردر وزيادة العدّاد في نفس العملية', async () => {
    const db = h.as('cash-1');
    const b = writeBatch(db);
    b.set(doc(db, `restaurants/${RID}/orders/o-b`), order('o-b'));
    b.update(doc(db, `restaurants/${RID}`), { 'usage.orders': increment(1) });
    await assertSucceeds(b.commit());
  });

  it('سالب: زيادة العدّاد مرتين في نفس العملية', async () => {
    const db = h.as('cash-1');
    const b = writeBatch(db);
    b.set(doc(db, `restaurants/${RID}/orders/o-c`), order('o-c'));
    b.update(doc(db, `restaurants/${RID}`), { 'usage.orders': increment(2) });
    await assertFails(b.commit());
  });

  it('موجب: طلب QR من زائر مجهول من غير زيادة (مستثنى)', async () => {
    const qr = {
      tableId: 't1', type: 'dine', status: 'new', createdAt: Date.now(), sentAt: Date.now(),
      items: [{ id: 'm1', qty: 2 }], note: '', source: 'qr', rid: RID,
      customer: { name: 'زائر', phone: '01000000000', address: '' }
    };
    await assertSucceeds(setDoc(doc(h.anon(), `restaurants/${RID}/orders/qr-1`), qr));
  });
});
