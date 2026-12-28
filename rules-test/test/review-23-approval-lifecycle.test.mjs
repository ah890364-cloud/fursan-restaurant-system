/* دفعة ١٥: دورة حياة الموافقة — استخدام مرة واحدة، إعادة الطلب بعد الرفض، وربطها بالأوردر */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const order = (id, over = {}) => ({
  id, code: 9200, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2 }, { id: 'm2', name: 'بيبسي', price: 20, qty: 1 }],
  pricedAt: 111, total: 220, ...over
});
const appr = (over = {}) => ({
  orderId: 'o-a', kind: 'discount', amount: 50, status: 'pending', at: Date.now(),
  by: 'كاشير', byUid: 'cash-1', ...over
});

describe('١) الموافقة بتتحول مستخدمة مرة واحدة', () => {
  it('approved -> used باسم اللي استهلكها', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'approved', approvedAt: 1, by: 'mgr-1' }));
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'used', usedBy: 'cash-1', usedAt: Date.now() }));
  });

  it('الاستخدام التاني مرفوض (used -> used)', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'used', usedBy: 'cash-1', usedAt: 1 }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'used', usedBy: 'cash-1', usedAt: Date.now() }));
  });

  it('إرجاع المستخدمة لمعتمدة مرفوض', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'used', usedBy: 'cash-1', usedAt: 1 }));
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'approved', by: 'mgr-1', approvedAt: Date.now() }));
  });

  it('الويتر مايستهلكش', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'approved', approvedAt: 1, by: 'mgr-1' }));
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'used', usedBy: 'wait-1', usedAt: Date.now() }));
  });
});

describe('٢) المرفوض يقدّم طلب جديد على طول', () => {
  it('نفس صاحب الطلب يرجّعه pending', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'rejected', rejectedAt: 1, by: 'mgr-1' }));
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'pending', at: Date.now(), amount: 40, reason: 'بعد التعديل' }));
  });

  it('حد تاني مايرجّعوش', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'rejected', rejectedAt: 1, by: 'mgr-1' }));
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'pending', at: Date.now(), amount: 40 }));
  });

  it('طلب جديد بمبلغ أكبر من الإجمالي مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a', { total: 100 }));
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ status: 'rejected', rejectedAt: 1, by: 'mgr-1' }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'pending', at: Date.now(), amount: 500 }));
  });
});

describe('٣) تأكيد الإيميل مش شرط', () => {
  it('عضو من غير claim الإيميل المؤكد بيشتغل عادي', async () => {
    const db = h.as('cash-1'); /* التوكن في الاختبارات مفيهوش email_verified */
    await assertSucceeds(setDoc(doc(db, `restaurants/${RID}/orders/o-x`), order('o-x')));
    await assertSucceeds(updateDoc(doc(db, `restaurants/${RID}/orders/o-x`), { status: 'prep' }));
  });
});

describe('٤) الموافقة مربوطة بالأوردر والمبلغ', () => {
  it('طلب على أوردر مش موجود مرفوض', async () => {
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-ghost`), appr({ orderId: 'o-ghost' })));
  });

  it('خصم أكبر من إجمالي الفاتورة مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a', { total: 100 }));
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`), appr({ amount: 500 })));
  });

  it('خصم في حدود الإجمالي بيعدي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a', { total: 220 }));
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`), appr({ amount: 60 })));
  });

  it('أوردر مالوش إجمالي مخزّن: الخصم بيتحدد بسقف رقمي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-b`, { id: 'o-b', code: 9201, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(), items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2 }] });
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-b`), appr({ orderId: 'o-b', amount: 999 })));
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-c`), appr({ orderId: 'o-c', amount: 2000000 })));
  });

  it('شيل على سطر مش موجود مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      appr({ kind: 'void', amount: 0, lines: [{ lineIndex: 9, qty: 1 }] })));
  });

  it('شيل بكمية صفر مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      appr({ kind: 'void', amount: 0, lines: [{ lineIndex: 0, qty: 0 }] })));
  });

  it('شيل على سطر موجود بيعدي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      appr({ kind: 'void', amount: 0, lines: [{ lineIndex: 1, qty: 1 }] })));
  });

  it('المدير مايوافقش على موافقة مابقاش لها أوردر', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-gone`, appr({ orderId: 'o-gone', status: 'pending' }));
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/approvals/o-gone`),
      { status: 'approved', by: 'mgr-1', approvedAt: Date.now() }));
  });
});
