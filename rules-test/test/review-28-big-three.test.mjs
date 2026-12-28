/* دفعة ٢٠: التلاتة الكبار — سر كود المدير، قفل قراءة أكواد التفعيل، والحذف بقى علامة */
import { boot, assertFails, assertSucceeds, RID } from './harness.mjs';
import { doc, setDoc, getDoc, updateDoc, deleteDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

describe('١) سر كود المدير — مالك/مدير بس', () => {
  const secret = { salt: 'a'.repeat(32), hash: 'b'.repeat(64), len: 6, at: 1 };

  it('موجب: المالك بيكتب مستند السر', async () => {
    await assertSucceeds(setDoc(doc(h.as('owner-1'), `restaurants/${RID}/secrets/mgr`), secret));
  });

  it('موجب: المدير بيقرا مستند السر', async () => {
    await h.seed(`restaurants/${RID}/secrets/mgr`, secret);
    await assertSucceeds(getDoc(doc(h.as('mgr-1'), `restaurants/${RID}/secrets/mgr`)));
  });

  it('سالب: الكاشير مايقراش الهاش (فمايقدرش يرجّع الكود)', async () => {
    await h.seed(`restaurants/${RID}/secrets/mgr`, secret);
    await assertFails(getDoc(doc(h.as('cash-1'), `restaurants/${RID}/secrets/mgr`)));
  });

  it('سالب: الكاشير مايكتبش مستند السر', async () => {
    await assertFails(setDoc(doc(h.as('cash-1'), `restaurants/${RID}/secrets/mgr`), secret));
  });

  it('سالب: الويتر مايقراش الهاش', async () => {
    await h.seed(`restaurants/${RID}/secrets/mgr`, secret);
    await assertFails(getDoc(doc(h.as('wait-1'), `restaurants/${RID}/secrets/mgr`)));
  });
});

describe('٢) أكواد التفعيل — مفيش قراءة مباشرة', () => {
  const code = { used: false, days: 30, at: 1 };

  it('سالب: مستخدم عادي مايقراش كود', async () => {
    await h.seed('codes/FRS-ABCDEFGH2345', code);
    await assertFails(getDoc(doc(h.as('cash-1'), 'codes/FRS-ABCDEFGH2345')));
  });

  it('سالب: حتى المالك مايقراش كود بالـ get', async () => {
    await h.seed('codes/FRS-ABCDEFGH2345', code);
    await assertFails(getDoc(doc(h.as('owner-1'), 'codes/FRS-ABCDEFGH2345')));
  });

  it('سالب: كود أقل من ١٢ حرف مايتستخدمش', async () => {
    await h.seed('codes/FRS-ABCD', code);
    await assertFails(updateDoc(doc(h.as('cash-1'), 'codes/FRS-ABCD'),
      { used: true, usedBy: RID, usedByUid: 'cash-1', usedAt: Date.now() }));
  });

  it('سالب: مستخدم عادي مايعلّمش كود كمستخدم من غير اشتراك مطابق', async () => {
    await h.seed('codes/FRS-ABCDEFGH2345', code);
    await assertFails(updateDoc(doc(h.as('cash-1'), 'codes/FRS-ABCDEFGH2345'),
      { used: true, usedBy: RID, usedByUid: 'cash-1', usedAt: Date.now() }));
  });
});

describe('٣) الحذف بقى علامة مش مسح', () => {
  it('سالب: حتى الأدمن مايقدرش يمسح مستند المطعم نهائي', async () => {
    await h.seed(`restaurants/${RID}`, { code: RID, ownerUid: 'owner-1' });
    const admin = h.as('admin-1', { email: 'ah890364@gmail.com', email_verified: true });
    await assertFails(deleteDoc(doc(admin, `restaurants/${RID}`)));
  });

  it('سالب: المالك مايقدرش يمسح المطعم نهائي', async () => {
    await h.seed(`restaurants/${RID}`, { code: RID, ownerUid: 'owner-1' });
    await assertFails(deleteDoc(doc(h.as('owner-1'), `restaurants/${RID}`)));
  });

  it('موجب: علامة الحذف بتتكتب من الأدمن', async () => {
    await h.seed(`restaurants/${RID}`, { code: RID, ownerUid: 'owner-1' });
    const admin = h.as('admin-1', { email: 'ah890364@gmail.com', email_verified: true });
    await assertSucceeds(updateDoc(doc(admin, `restaurants/${RID}`),
      { deleted: true, deletedAt: Date.now(), deletedBy: 'admin-1' }));
  });

  it('سالب: علامة الحذف مرفوضة على المالك', async () => {
    await h.seed(`restaurants/${RID}`, { code: RID, ownerUid: 'owner-1' });
    await assertFails(updateDoc(doc(h.as('owner-1'), `restaurants/${RID}`),
      { deleted: true, deletedAt: Date.now(), deletedBy: 'owner-1' }));
  });
});
