/* دفعة ١٤: تقفيل الموافقات والشواهد والفلوس على السيرفر */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc, deleteDoc, writeBatch } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const order = (id, over = {}) => ({
  id, code: 9100, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2 }], pricedAt: 111, ...over
});
const appr = (over = {}) => ({
  orderId: 'o-a', kind: 'discount', amount: 50, status: 'approved', at: Date.now(), by: 'cash-1', approvedAt: Date.now(), ...over
});

describe('الموافقة: استهلاك مرة واحدة وباسم اللي استهلكها', () => {
  it('الكاشير بيسجل used باسمه -> بيعدي', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr());
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'used', usedBy: 'cash-1', usedAt: Date.now() }));
  });

  it('usedBy باسم حد تاني -> مرفوض', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'used', usedBy: 'cash-2', usedAt: Date.now() }));
  });

  it('الويتر والمطبخ مايستهلكوش الموافقة', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr());
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'used', usedBy: 'wait-1', usedAt: Date.now() }));
    await assertFails(updateDoc(doc(h.as('kitchen-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'used', usedBy: 'kitchen-1', usedAt: Date.now() }));
  });

  it('رجوع used -> approved مرفوض (مفيش إعادة استخدام)', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'used', usedBy: 'cash-1', usedAt: 1 }));
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'approved', by: 'mgr-1', approvedAt: Date.now() }));
  });
});

describe('مفيش حد غير مخوّل يمسح أو يصفّر خصم', () => {
  it('كاشير: تصفير الخصم مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a', { discount: { amount: 50, by: 'مالك' } }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`), { discount: 0 }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`), { discount: null }));
  });

  it('ويتر ومطبخ: تصفير الخصم مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a', { discount: { amount: 50, by: 'مالك' } }));
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-a`), { discount: 0 }));
    await assertFails(updateDoc(doc(h.as('kitchen-1'), `restaurants/${RID}/orders/o-a`), { discount: 0 }));
  });

  it('المدير بيمسح الخصم', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a', { discount: { amount: 50, by: 'مالك' } }));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-a`), { discount: 0 }));
  });
});

describe('الشاهد: مش أي حد يكتبه، ومش على سجل لسه موجود', () => {
  it('الشاهد باسم حد تاني مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-d`, order('o-d'));
    await assertFails(setDoc(doc(h.as('owner-1'), `restaurants/${RID}/tombstones/o-d`),
      { at: Date.now(), by: 'cash-1' }));
  });

  it('شاهد على سجل مش موجود مرفوض (مفيش حرق معرّفات)', async () => {
    await assertFails(setDoc(doc(h.as('owner-1'), `restaurants/${RID}/tombstones/bkslot-2027-03-01-0930-dr-sara`),
      { at: Date.now(), by: 'owner-1' }));
  });

  it('شاهد على سجل لسه موجود من غير مسح مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-live`, order('o-live'));
    await assertFails(setDoc(doc(h.as('owner-1'), `restaurants/${RID}/tombstones/o-live`),
      { at: Date.now(), by: 'owner-1' }));
  });

  it('شاهد + مسح في نفس الـbatch بيعدي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-gone`, order('o-gone'));
    const db = h.as('owner-1');
    const b = writeBatch(db);
    b.set(doc(db, `restaurants/${RID}/tombstones/o-gone`), { at: Date.now(), by: 'owner-1' });
    b.delete(doc(db, `restaurants/${RID}/orders/o-gone`));
    await assertSucceeds(b.commit());
  });

  it('بعد الحذف، إنشاء نفس المعرّف مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-back`, order('o-back'));
    const db = h.as('owner-1');
    const b = writeBatch(db);
    b.set(doc(db, `restaurants/${RID}/tombstones/o-back`), { at: Date.now(), by: 'owner-1' });
    b.delete(doc(db, `restaurants/${RID}/orders/o-back`));
    await assertSucceeds(b.commit());
    await assertFails(setDoc(doc(h.as('owner-1'), `restaurants/${RID}/orders/o-back`), order('o-back')));
  });
});

describe('الفلوس: اللي ممكن تتحقق منه القواعد', () => {
  const paidOrder = (over = {}) => order('o-p', { status: 'paid', total: 200, ...over });

  it('دفعة بمبلغ سالب مرفوضة', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, paidOrder());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), {
      payments: [{ id: 'p1', amount: -50, method: 'cash', at: Date.now(), by: 'كاشير' }]
    }));
  });

  it('دفعة سليمة بتعدي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, paidOrder());
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), {
      payments: [{ id: 'p1', amount: 200, method: 'cash', at: Date.now(), by: 'كاشير' }]
    }));
  });

  it('paid أكبر من total مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, paidOrder());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), { paid: 500 }));
  });

  it('دفعة مقسومة (كاش + إنستاباي) بتعدي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, paidOrder());
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), {
      payments: [
        { id: 'p1', amount: 120, method: 'cash', at: Date.now(), by: 'كاشير' },
        { id: 'p2', amount: 80, method: 'instapay', at: Date.now(), by: 'كاشير' }
      ]
    }));
  });

  it('عربون جزئي (دفعة واحدة أقل من الإجمالي) بيعدي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, paidOrder());
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), {
      payments: [{ id: 'p1', amount: 50, method: 'cash', at: Date.now(), by: 'كاشير' }]
    }));
  });

  it('تغيير الإجمالي بعد الإنشاء مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-p`, paidOrder());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-p`), { total: 150 }));
  });
});

describe('معرّفات الحجز المتوقعة (bkslot-...)', () => {
  const booking = (id) => ({ id, kind: 'appointment', status: 'new', rid: RID, createdAt: Date.now(), patientName: 'مريم', phone: '01000000000' });

  it('مسح حجز من غير شاهد بيعدي (مفيش حرق للميعاد)', async () => {
    await h.seed(`restaurants/${RID}/orders/bkslot-2027-03-01-0930-dr-sara`, booking('bkslot-2027-03-01-0930-dr-sara'));
    await assertSucceeds(deleteDoc(doc(h.as('owner-1'), `restaurants/${RID}/orders/bkslot-2027-03-01-0930-dr-sara`)));
  });

  it('كتابة شاهد على معرّف حجز مرفوضة', async () => {
    const id = 'bkslot-2027-03-02-1000-dr-sara';
    await h.seed(`restaurants/${RID}/orders/${id}`, booking(id));
    const db = h.as('owner-1');
    const b = writeBatch(db);
    b.set(doc(db, `restaurants/${RID}/tombstones/${id}`), { at: Date.now(), by: 'owner-1' });
    b.delete(doc(db, `restaurants/${RID}/orders/${id}`));
    await assertFails(b.commit());
  });

  it('الميعاد نفسه يتعمل تاني بعد المسح', async () => {
    const id = 'bkslot-2027-03-03-1100-dr-sara';
    await h.seed(`restaurants/${RID}/orders/${id}`, booking(id));
    await assertSucceeds(deleteDoc(doc(h.as('owner-1'), `restaurants/${RID}/orders/${id}`)));
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/${id}`), booking(id)));
  });
});

describe('الرفض (reject) في الموافقات', () => {
  it('المدير بيرفض طلب معلّق', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'pending', approvedAt: null }));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'rejected', by: 'mgr-1', rejectedAt: Date.now() }));
  });

  it('الكاشير مايرفضش بنفسه', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'pending', approvedAt: null }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'rejected', by: 'cash-1', rejectedAt: Date.now() }));
  });

  it('مرفوض مايتحولش لمعتمد', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'rejected', by: 'mgr-1', rejectedAt: 1, approvedAt: null }));
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'approved', by: 'mgr-1', approvedAt: Date.now() }));
  });

  it('الرفض مايغيّرش المبلغ', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'pending', approvedAt: null }));
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'rejected', by: 'mgr-1', rejectedAt: Date.now(), amount: 999 }));
  });
});
