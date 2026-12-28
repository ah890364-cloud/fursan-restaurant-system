/* دفعة ١٨: مخزن الشيل الواحد (#٤) وسقف سطور الشيل (#١٤) */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const items = [{ id: 'm1', name: 'برجر', price: 100, qty: 2 }, { id: 'm2', name: 'بيبسي', price: 20, qty: 1 }];
const order = (id, over = {}) => ({
  id, code: 9400, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items, total: 500, ...over
});
const voidLine = i => ({ lineIndex: i % 2, qty: 1, by: 'مدير', at: Date.now(), reason: 'x' });

describe('#٤ مخزن الشيل واحد', () => {
  const appr = (over = {}) => ({
    orderId: 'o-a', kind: 'void', amount: 0, status: 'pending', at: Date.now(),
    by: 'كاشير', byUid: 'cash-1', lines: [{ lineIndex: 0, qty: 1, reason: 'x' }], ...over
  });

  it('موجب: موافقة شيل على أوردر مفيهوش شيل مكتوب', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`), appr()));
  });

  it('سالب: موافقة شيل على أوردر فيه شيل مكتوب مباشرة', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a', { voids: [voidLine(1)] }));
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/approvals/o-a`), appr()));
  });
});

describe('#١٤ سقف سطور الشيل', () => {
  it('موجب: المدير بيكتب ٢٠ سطر شيل', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    const voids = Array.from({ length: 20 }, (_, i) => voidLine(i));
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-a`), { voids }));
  });

  it('سالب: ٢١ سطر شيل', async () => {
    await h.seed(`restaurants/${RID}/orders/o-a`, order('o-a'));
    const voids = Array.from({ length: 21 }, (_, i) => voidLine(i));
    await assertFails(updateDoc(doc(h.as('mgr-1'), `restaurants/${RID}/orders/o-a`), { voids }));
  });
});
