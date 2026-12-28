/* حراسة الغلاف (onCall): المصادقة وتحويل الأخطاء.
   مفصولة عشان تتست من غير HTTP. */
const { HttpsError } = require('firebase-functions/v2/https');
const { ApplyError } = require('./apply-approval-core');

const CODE_MAP = {
  unauthenticated: 'unauthenticated',
  'invalid-argument': 'invalid-argument',
  'permission-denied': 'permission-denied',
  'failed-precondition': 'failed-precondition',
  'not-found': 'not-found'
};

function requireAuth(request){
  const uid = request && request.auth && request.auth.uid;
  if (!uid || typeof uid !== 'string') throw new ApplyError('unauthenticated', 'لازم تسجيل دخول');
  return uid;
}

function toHttpsError(e){
  if (e instanceof ApplyError) return new HttpsError(CODE_MAP[e.code] || 'internal', e.message);
  return null;
}

module.exports = { requireAuth, toHttpsError, CODE_MAP };
