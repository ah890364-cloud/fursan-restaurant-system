/* غلاف الدالتين: من غير تسجيل دخول، ومن حساب مطعم تاني — الاتنين مرفوضين */
import { createRequire } from 'module';
import assert from 'assert/strict';
const require = createRequire(import.meta.url);

const { requireAuth, toHttpsError } = require('../guards.js');
const { ApplyError } = require('../apply-approval-core.js');

describe('غلاف onCall — المصادقة', () => {
  it('سالب: من غير توكن خالص → unauthenticated', () => {
    assert.throws(() => requireAuth({ data: {} }), /لازم تسجيل دخول/);
    const err = toHttpsError(new ApplyError('unauthenticated', 'لازم تسجيل دخول'));
    assert.equal(err.code, 'unauthenticated');
  });

  it('سالب: auth موجود بس من غير uid → unauthenticated', () => {
    assert.throws(() => requireAuth({ auth: {} }), /لازم تسجيل دخول/);
  });

  it('سالب: uid مش نص → unauthenticated', () => {
    assert.throws(() => requireAuth({ auth: { uid: 123 } }), /لازم تسجيل دخول/);
  });

  it('موجب: مستخدم مسجل → بيرجع الـuid', () => {
    assert.equal(requireAuth({ auth: { uid: 'cash-1' } }), 'cash-1');
  });

  it('تحويل الأخطاء: كل كود بيتبعت زي ما هو', () => {
    for (const code of ['invalid-argument', 'permission-denied', 'failed-precondition', 'not-found']){
      assert.equal(toHttpsError(new ApplyError(code, 'x')).code, code);
    }
    assert.equal(toHttpsError(new Error('boom')), null, 'أي خطأ تاني يبقى internal عند المتصل');
  });
});
