/* دفعة ٢١: مطالبات الدفع (payClaims) — الزائر بيكتب، المالك بيقرا ويأكد */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, getDoc, updateDoc, deleteDoc, collection, addDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const claim = (over = {}) => ({
  name: 'أحمد', phone: '01000000009', system: 'restaurant', plan: 'شهر', amount: 500,
  at: Date.now(), status: 'claimed', ...over
});
const admin = () => h.as('admin-1', { email: 'ah890364@gmail.com', email_verified: true });

describe('مطالبة دفع من الزائر', () => {
  it('موجب: زائر مسجل بيسجّل مطالبة بالحقول المتوقعة', async () => {
    await assertSucceeds(addDoc(collection(h.as('guest-1'), 'payClaims'), claim()));
  });

  it('موجب: زائر مجهول كمان يقدر يسجّل', async () => {
    await assertSucceeds(addDoc(collection(h.anon(), 'payClaims'), claim()));
  });

  it('سالب: مطالبة بحقل زيادة مرفوضة', async () => {
    await assertFails(addDoc(collection(h.as('guest-1'), 'payClaims'), claim({ admin: true })));
  });

  it('سالب: حالة غير claimed مرفوضة', async () => {
    await assertFails(addDoc(collection(h.as('guest-1'), 'payClaims'), claim({ status: 'confirmed' })));
  });

  it('سالب: مبلغ مش رقم مرفوض', async () => {
    await assertFails(addDoc(collection(h.as('guest-1'), 'payClaims'), claim({ amount: '500' })));
  });

  it('سالب: نظام مش معروف مرفوض', async () => {
    await assertFails(addDoc(collection(h.as('guest-1'), 'payClaims'), claim({ system: 'other' })));
  });

  it('سالب: الزائر مايقراش المطالبة اللي كتبها', async () => {
    await h.seed('payClaims/c1', claim());
    await assertFails(getDoc(doc(h.as('guest-1'), 'payClaims/c1')));
  });

  it('سالب: الزائر مايعدّلش المطالبة', async () => {
    await h.seed('payClaims/c1', claim());
    await assertFails(updateDoc(doc(h.as('guest-1'), 'payClaims/c1'), { status: 'confirmed' }));
  });

  it('سالب: الزائر مايمسحش المطالبة', async () => {
    await h.seed('payClaims/c1', claim());
    await assertFails(deleteDoc(doc(h.as('guest-1'), 'payClaims/c1')));
  });

  it('موجب: المالك بيقرا المطالبة', async () => {
    await h.seed('payClaims/c1', claim());
    await assertSucceeds(getDoc(doc(admin(), 'payClaims/c1')));
  });

  it('موجب: المالك بيأكد المطالبة', async () => {
    await h.seed('payClaims/c1', claim());
    await assertSucceeds(updateDoc(doc(admin(), 'payClaims/c1'),
      { status: 'confirmed', confirmedAt: Date.now(), confirmedBy: 'admin-1' }));
  });

  it('سالب: المالك مايغيّرش المبلغ', async () => {
    await h.seed('payClaims/c1', claim());
    await assertFails(updateDoc(doc(admin(), 'payClaims/c1'), { amount: 1 }));
  });
});
