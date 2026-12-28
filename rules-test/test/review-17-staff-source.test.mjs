/* دفعة ٩: الموظف مايعملش سجل source:'qr' — ده مسار الزائر بس */
import { boot, assertFails, assertSucceeds, RID, CLINIC } from './harness.mjs';
import { doc, setDoc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const staffOrder = (over = {}) => ({
  id: 'o-st', code: 6001, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }], ...over
});

describe('الموظف مايعملش طلب QR', () => {
  it('كاشير يعمل أوردر بـsource: qr → مرفوض', async () => {
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-st`), staffOrder({ source: 'qr' })));
  });

  it('ويتر يعمل أوردر بـsource: qr → مرفوض', async () => {
    await assertFails(setDoc(doc(h.as('wait-1'), `restaurants/${RID}/orders/o-st`), staffOrder({ source: 'qr' })));
  });

  it('مالك يعمل أوردر بـsource: qr → مرفوض', async () => {
    await assertFails(setDoc(doc(h.as('owner-1'), `restaurants/${RID}/orders/o-st`), staffOrder({ source: 'qr' })));
  });

  it('موعد عيادة من الموظف بـsource: qr → مرفوض', async () => {
    await assertFails(setDoc(doc(h.as('cash-2'), `restaurants/${CLINIC}/orders/ap-st`), {
      kind: 'appointment', source: 'qr', status: 'new', rid: CLINIC, items: [], patientName: 'مريم', phone: '01000000000'
    }));
  });

  it('أوردر عادي من الموظف (من غير source) → بيعدي', async () => {
    await assertSucceeds(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-st`), staffOrder()));
  });

  it('طلب الزائر (مجهول) → بيعدي', async () => {
    await assertSucceeds(setDoc(doc(h.anon(), `restaurants/${RID}/orders/o-guest`), {
      tableId: 't1', type: 'dine', status: 'new', createdAt: Date.now(), sentAt: Date.now(),
      items: [{ id: 'm1', qty: 2 }], note: '', customer: { name: 'أحمد', phone: '01000000000', address: '' },
      source: 'qr', rid: RID
    }));
  });

  it('تسعير طلب الزائر → بيعدي', async () => {
    await h.seed(`restaurants/${RID}/orders/o-guest2`, {
      id: 'o-guest2', source: 'qr', code: '', status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', qty: 2 }]
    });
    await assertSucceeds(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-guest2`), {
      code: 6002, items: [{ id: 'm1', name: 'برجر', price: 100, qty: 2, notes: '' }], pricedAt: Date.now()
    }));
  });

  it('عضو يحاول يضيف source: qr لأوردر موجود → مرفوض', async () => {
    await h.seed(`restaurants/${RID}/orders/o-plain`, {
      id: 'o-plain', code: 6003, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }]
    });
    await assertFails(updateDoc(doc(h.as('cash-1'), `restaurants/${RID}/orders/o-plain`), { source: 'qr' }));
  });
});
