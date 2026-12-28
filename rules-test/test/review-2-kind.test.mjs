/* بند ٢: ممنوع تغيير نوع السجل (فاتورة/موعد/مريض/أوردر) بعد إنشائه */
import { boot, assertFails, assertSucceeds, RID, CLINIC } from './harness.mjs';
import { doc, updateDoc, setDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

describe('٢) نوع السجل مقفول', () => {
  it('الكاشير مايحوّلش موعد لفاتورة ولا لمريض', async () => {
    await h.seed(`restaurants/${CLINIC}/orders/ap-2`, { kind: 'appointment', patientName: 'مريم', status: 'new', items: [] });
    const db = h.as('cash-2');
    await assertFails(updateDoc(doc(db, `restaurants/${CLINIC}/orders/ap-2`), { kind: 'invoice' }));
    await assertFails(updateDoc(doc(db, `restaurants/${CLINIC}/orders/ap-2`), { kind: 'patient' }));
    await assertSucceeds(updateDoc(doc(db, `restaurants/${CLINIC}/orders/ap-2`), { status: 'arrived' }));
  });

  it('الويتر مايضيفش kind لطلب مطعم', async () => {
    await h.seed(`restaurants/${RID}/orders/o-2`, { id: 'o-2', code: 1001, status: 'new', items: [], type: 'dine', rid: RID, createdAt: Date.now() });
    await assertFails(updateDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-2`), { kind: 'invoice' }));
  });

  it('المالك برضه مايحوّلش النوع (مفيش استثناء)', async () => {
    await h.seed(`restaurants/${CLINIC}/orders/ap-3`, { kind: 'appointment', patientName: 'سارة', status: 'new', items: [] });
    await assertFails(updateDoc(doc(h.as('owner-2'), `restaurants/${CLINIC}/orders/ap-3`), { kind: 'invoice' }));
  });

  it('تغيير باقي الحقول شغال عادي', async () => {
    await h.seed(`restaurants/${CLINIC}/orders/ap-4`, { kind: 'appointment', patientName: 'سارة', status: 'new', items: [] });
    await assertSucceeds(updateDoc(doc(h.as('cash-2'), `restaurants/${CLINIC}/orders/ap-4`), { kind: 'appointment', status: 'done' }));
  });
});
