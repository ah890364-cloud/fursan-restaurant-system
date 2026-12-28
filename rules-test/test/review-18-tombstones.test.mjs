/* دفعة ١٠: شواهد الحذف — سجل محذوف مايرجعش من جهاز تاني */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc, deleteDoc, getDoc, writeBatch } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const tomb = (over = {}) => ({ at: Date.now(), by: 'cash-1', ...over });

describe('tombstones: كتابة مرة واحدة بس', () => {
  it('المالك بيكتب شاهد حذف لأوردر موجود', async () => {
    await h.seed(`restaurants/${RID}/orders/o-1`, {
      id: 'o-1', code: 7000, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }]
    });
    const db = h.as('owner-1');
    const b = writeBatch(db);
    b.set(doc(db, `restaurants/${RID}/tombstones/o-1`), { at: Date.now(), by: 'owner-1' });
    b.delete(doc(db, `restaurants/${RID}/orders/o-1`));
    await assertSucceeds(b.commit());
  });

  it('الكاشير مايكتبش شاهد لأوردر عادي (مسحه ممنوع)', async () => {
    await h.seed(`restaurants/${RID}/orders/o-c`, {
      id: 'o-c', code: 7005, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }]
    });
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/tombstones/o-c`), tomb()));
  });

  it('المالك بيقرا الشواهد', async () => {
    await h.seed(`restaurants/${RID}/tombstones/o-1`, tomb());
    await assertSucceeds(getDoc(doc(h.as('owner-1'), `restaurants/${RID}/tombstones/o-1`)));
  });

  it('مش عضو مايقراش الشواهد', async () => {
    await h.seed(`restaurants/${RID}/tombstones/o-1`, tomb());
    await assertFails(getDoc(doc(h.as('stranger-1'), `restaurants/${RID}/tombstones/o-1`)));
  });

  it('تعديل الشاهد مرفوض', async () => {
    await h.seed(`restaurants/${RID}/tombstones/o-1`, tomb());
    await assertFails(updateDoc(doc(h.as('owner-1'), `restaurants/${RID}/tombstones/o-1`), { at: 1 }));
  });

  it('مسح الشاهد مرفوض', async () => {
    await h.seed(`restaurants/${RID}/tombstones/o-1`, tomb());
    await assertFails(deleteDoc(doc(h.as('owner-1'), `restaurants/${RID}/tombstones/o-1`)));
  });

  it('شاهد بحقول زيادة مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-2`, { id: 'o-2', kind: 'order', status: 'new', rid: RID, createdAt: Date.now() });
    await assertFails(setDoc(doc(h.as('owner-1'), `restaurants/${RID}/tombstones/o-2`), tomb({ note: 'x' })));
  });

  it('شاهد من غير by مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-3`, { id: 'o-3', kind: 'order', status: 'new', rid: RID, createdAt: Date.now() });
    await assertFails(setDoc(doc(h.as('owner-1'), `restaurants/${RID}/tombstones/o-3`), { at: Date.now() }));
  });

  it('الزائر المجهول مايكتبش شاهد', async () => {
    await assertFails(setDoc(doc(h.anon(), `restaurants/${RID}/tombstones/o-4`), tomb()));
  });

  it('إنشاء وتحديث أوردر عادي لسه شغال', async () => {
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-new`), {
      id: 'o-new', code: 7001, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }]
    }));
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-new`), { status: 'prep' }));
  });

  it('أوردر عليه شاهد حذف مايتعملش تاني (create مرفوض)', async () => {
    await h.seed(`restaurants/${RID}/tombstones/o-back`, { at: Date.now(), by: 'cash-1' });
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-back`), {
      id: 'o-back', code: 7002, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }]
    }));
  });

  it('الويتر مايكتبش شاهد حذف لأوردر عادي (مسحه ممنوع أصلاً)', async () => {
    await h.seed(`restaurants/${RID}/orders/o-w`, {
      id: 'o-w', code: 7003, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }]
    });
    await assertFails(setDoc(doc(h.as('wait-1'), `restaurants/${RID}/tombstones/o-w`), { at: Date.now(), by: 'wait-1' }));
  });

  it('الويتر بيكتب شاهد لموعد عيادة (مسحه مسموح)', async () => {
    await h.seed(`restaurants/${RID}/orders/ap-1`, {
      id: 'ap-1', kind: 'appointment', status: 'new', rid: RID, createdAt: Date.now(), patientName: 'مريم', phone: '01000000000'
    });
    const db = h.as('wait-1');
    const b = writeBatch(db);
    b.set(doc(db, `restaurants/${RID}/tombstones/ap-1`), { at: Date.now(), by: 'wait-1' });
    b.delete(doc(db, `restaurants/${RID}/orders/ap-1`));
    await assertSucceeds(b.commit());
  });

  it('مسح أوردر من غير شاهد حذف مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-del`, {
      id: 'o-del', code: 7010, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }]
    });
    await assertFails(deleteDoc(doc(h.as('owner-1'), `restaurants/${RID}/orders/o-del`)));
  });

  it('مسح أوردر مع شاهد في نفس الـbatch بيعدي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-del2`, {
      id: 'o-del2', code: 7011, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }]
    });
    const db1 = h.as('owner-1');
    const b = writeBatch(db1);
    b.set(doc(db1, `restaurants/${RID}/tombstones/o-del2`), { at: Date.now(), by: 'owner-1' });
    b.delete(doc(db1, `restaurants/${RID}/orders/o-del2`));
    await assertSucceeds(b.commit());
  });
});
