/* دفعة ١٦: الإجمالي محفوظ جوّه الأوردر، والخصم مربوط بيه على مستوى القواعد */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const items = [{ id: 'm1', name: 'برجر', price: 100, qty: 2 }, { id: 'm2', name: 'بيبسي', price: 20, qty: 1 }];
const order = (id, over = {}) => ({
  id, code: 9300, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items, total: 220, ...over
});
const appr = (over = {}) => ({
  orderId: 'o-a', kind: 'discount', amount: 50, status: 'pending', at: Date.now(),
  by: 'كاشير', byUid: 'cash-1', ...over
});

describe('الإجمالي جوّه الأوردر', () => {
  it('الموظف بيعمل أوردر بإجمالي رقم موجب — بيعدي', async () => {
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`), order('o-a')));
  });

  it('أوردر بإجمالي سالب مرفوض', async () => {
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-b`), order('o-b', { total: -5 })));
  });

  it('أوردر بإجمالي مش رقم مرفوض', async () => {
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-c`), order('o-c', { total: '220' })));
  });

  it('الإجمالي مقفول بعد الإنشاء — حتى المدير مايغيّروش', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-a`), { total: 5000 }));
  });

  it('الإجمالي مقفول على الكاشير كمان', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-a`), { total: 5000 }));
  });

  it('خصم أقل من الإجمالي بيعدي من القواعد', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a', { total: 220 }));
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`), appr({ amount: 200 })));
  });

  it('خصم أكبر من الإجمالي مرفوض من القواعد مش من الكلاينت', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a', { total: 220 }));
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`), appr({ amount: 221 })));
  });

  it('المدير مايوافقش على طلب بقى أكبر من إجمالي الأوردر', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a', { total: 100 }));
    await h.seed(`restaurants/${RID}/approvals/o-a`, appr({ amount: 500 }));
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/approvals/o-a`),
      { status: 'approved', by: 'mgr-1', approvedAt: Date.now() }));
  });

  it('أوردر قديم مالوش إجمالي: الخصم لسه بيعدي بسقف رقمي (توافق مع البيانات القديمة)', async () => {
    const { total, ...legacy } = order('o-old');
    await h.seed(`restaurants/${RID}/orders/o-old`, legacy);
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-old`), appr({ orderId: 'o-old', amount: 150 })));
  });
});
