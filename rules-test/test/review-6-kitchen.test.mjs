/* بند ٦: زر «تسليم + فاتورة» في المطبخ بيكتب servedBy — لازم يعدي */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const order = (over = {}) => ({
  id: 'o-6', code: 1001, status: 'ready', type: 'dine', rid: RID, createdAt: Date.now(),
  items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }], ...over
});

describe('٦) تسليم المطبخ', () => {
  it('المطبخ بيسلّم ويكتب servedBy', async () => {
    await h.seed(`restaurants/${RID}/orders/o-6`, order());
    await assertSucceeds(updateDoc(doc(h.as('kitchen-1'), `restaurants/${RID}/orders/o-6`),
      { status: 'served', servedAt: Date.now(), servedBy: 'مطبخ' }));
  });

  it('المطبخ لسه مايلمسش الفلوس', async () => {
    await h.seed(`restaurants/${RID}/orders/o-7`, order({ id: 'o-7' }));
    await assertFails(updateDoc(doc(h.as('kitchen-1'), `restaurants/${RID}/orders/o-7`), { status: 'served', paid: 100 }));
  });

  it('المطبخ بيبدأ التحضير ويجهّز', async () => {
    await h.seed(`restaurants/${RID}/orders/o-8`, order({ id: 'o-8', status: 'new' }));
    await assertSucceeds(updateDoc(doc(h.as('kitchen-1'), `restaurants/${RID}/orders/o-8`), { status: 'prep', prepAt: Date.now() }));
    await assertSucceeds(updateDoc(doc(h.as('kitchen-1'), `restaurants/${RID}/orders/o-8`), { status: 'ready', readyAt: Date.now() }));
  });
});
