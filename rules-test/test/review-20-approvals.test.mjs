/* دفعة ١٢: موافقة المدير على الخصم/الشيل — مرة واحدة، ومرتبطة بالأوردر */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const order = (id, over = {}) => ({
  id, code: 9000, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2 }], pricedAt: 111, ...over
});
const approval = (over = {}) => ({
  orderId: 'o-a', kind: 'discount', amount: 50, status: 'pending', at: Date.now(), by: 'cash-1', byUid: 'cash-1', ...over
});

describe('موافقة المدير', () => {
  it('الكاشير بيطلب، المدير بيوافق', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`), approval()));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'approved', by: 'mgr-1', approvedAt: Date.now() }));
  });

  it('الكاشير مايوافقش بنفسه', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await h.seed(`restaurants/${RID}/approvals/o-a`, approval());
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'approved', by: 'cash-1', approvedAt: Date.now() }));
  });

  it('الموافقة مايتغيرش شكلها بعد الاستهلاك', async () => {
    await h.seed(`restaurants/${RID}/approvals/o-a`, { orderId: 'o-a', kind: 'discount', amount: 50, status: 'approved', at: Date.now(), by: 'mgr-1', approvedAt: Date.now() });
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'used', usedBy: 'cash-1', usedAt: Date.now(), amount: 999 }));
  });

  it('الكاشير مايلمسش discount ولا voids في الأوردر خالص', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`), { discount: 50 }));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`), {
      voids: [{ lineIndex: 0, qty: 1, by: 'كاشير', at: Date.now(), reason: 'x' }]
    }));
  });

  it('المدير والمالك بيكتبوا discount و voids في الأوردر', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-a`), { discount: 50 }));
    await assertSucceeds(updateDoc(doc(h.as('owner-1'), `restaurants/${RID}/orders/o-a`), {
      voids: [{ lineIndex: 0, qty: 1, by: 'مالك', at: Date.now(), reason: 'x' }]
    }));
  });

  it('الكاشير بيطلب شيل بسطوره، والمدير بيوافق', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`), {
      orderId: 'o-a', kind: 'void', amount: 0, status: 'pending', at: Date.now(), by: 'كاشير', byUid: 'cash-1',
      lines: [{ lineIndex: 0, qty: 1, reason: 'طلب العميل' }]
    }));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'approved', by: 'mgr-1', approvedAt: Date.now() }));
  });

  it('طلب موافقة بسطور أكتر من ٢٠ مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    const lines = Array.from({ length: 21 }, () => ({ lineIndex: 0, qty: 1 }));
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`), {
      orderId: 'o-a', kind: 'void', amount: 0, status: 'pending', at: Date.now(), by: 'كاشير', lines
    }));
  });

  it('موافقة بمعرّف مستند مختلف عن رقم الأوردر مرفوضة', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-other`), {
      orderId: 'o-a', kind: 'discount', amount: 50, status: 'pending', at: Date.now(), by: 'كاشير'
    }));
  });
});
