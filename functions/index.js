/* Firebase Functions — المرحلة ٢ (Blaze)
   applyApproval: تطبيق موافقة المدير على الأوردر في transaction واحدة.
   recordPayment: تحصيل الدفعة — السيرفر بيحسب المستحق والحالة.
   الغلاف بيرفض أي طلب من غير تسجيل دخول، والأخطاء بترجع عربية مفهومة للكاشير. */
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { applyApprovalCore, ApplyError } = require('./apply-approval-core');
const { recordPaymentCore } = require('./record-payment-core');
const { requireAuth, toHttpsError } = require('./guards');

if (!global.__FURSAN_APP__){
  initializeApp();
  global.__FURSAN_APP__ = true;
}

exports.applyApproval = onCall({ region: 'europe-west1' }, async (request) => {
  try {
    const uid = requireAuth(request);
    return await applyApprovalCore(getFirestore(), uid, request.data || {});
  } catch (e) {
    const mapped = toHttpsError(e);
    if (mapped) throw mapped;
    console.error('applyApproval', e);
    throw new HttpsError('internal', 'حصل خطأ غير متوقع');
  }
});

exports.recordPayment = onCall({ region: 'europe-west1' }, async (request) => {
  try {
    const uid = requireAuth(request);
    return await recordPaymentCore(getFirestore(), uid, request.data || {});
  } catch (e) {
    const mapped = toHttpsError(e);
    if (mapped) throw mapped;
    console.error('recordPayment', e);
    throw new HttpsError('internal', 'حصل خطأ غير متوقع');
  }
});

exports.ApplyError = ApplyError;
