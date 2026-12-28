/* منطق تطبيق الموافقة — الدالة الحقيقية اللي الـonCall بيناديها.
   مفصولة عن الـHTTP عشان تتست على المحاكي مباشرة بنفس الكود. */
const { FieldValue } = require('firebase-admin/firestore');

class ApplyError extends Error {
  constructor(code, message){ super(message); this.code = code; }
}

const ROLES_OK = ['owner', 'manager', 'cashier'];

async function applyApprovalCore(db, uid, data){
  if (!uid) throw new ApplyError('unauthenticated', 'لازم تسجيل دخول');
  const rid = data && data.rid;
  const orderId = data && data.orderId;
  if (!rid || !orderId) throw new ApplyError('invalid-argument', 'بيانات ناقصة');
  if (typeof rid !== 'string' || typeof orderId !== 'string') throw new ApplyError('invalid-argument', 'بيانات غلط');
  if (orderId.includes('/')) throw new ApplyError('invalid-argument', 'معرّف غلط');

  const mSnap = await db.doc(`members/${uid}`).get();
  if (!mSnap.exists) throw new ApplyError('permission-denied', 'مش عضو في أي حساب');
  const m = mSnap.data() || {};
  if (m.rid !== rid) throw new ApplyError('permission-denied', 'مش عضو في المطعم ده');
  if (!ROLES_OK.includes(m.role)) throw new ApplyError('permission-denied', 'دورك مايسمحش بتطبيق موافقة');

  const orderRef = db.doc(`restaurants/${rid}/orders/${orderId}`);
  const apRef = db.doc(`restaurants/${rid}/approvals/${orderId}`);

  return db.runTransaction(async (t) => {
    const oSnap = await t.get(orderRef);
    const aSnap = await t.get(apRef);
    if (!oSnap.exists) throw new ApplyError('not-found', 'الأوردر مش موجود');
    if (!aSnap.exists) throw new ApplyError('failed-precondition', 'مفيش موافقة على الأوردر ده');
    const o = oSnap.data() || {};
    const a = aSnap.data() || {};

    if (a.orderId !== orderId) throw new ApplyError('failed-precondition', 'الموافقة مش للأوردر ده');
    if (a.status === 'used') throw new ApplyError('failed-precondition', 'الموافقة مستخدمة قبل كده');
    if (a.status !== 'approved') throw new ApplyError('failed-precondition', 'الموافقة لسه مش معتمدة');

    const now = Date.now();
    const patch = { appliedBy: uid, appliedAt: now };

    if (a.kind === 'discount'){
      const amount = Number(a.amount);
      if (!(amount > 0)) throw new ApplyError('failed-precondition', 'مبلغ الخصم غلط');
      const total = Number(o.total);
      if (Number.isFinite(total) && total > 0 && amount > total){
        throw new ApplyError('failed-precondition', 'الخصم أكبر من إجمالي الفاتورة');
      }
      if (o.discount) throw new ApplyError('failed-precondition', 'فيه خصم مطبّق على الأوردر بالفعل');
      patch.discount = {
        amount,
        reason: a.reason || '',
        by: a.by || '',
        byId: a.byUid || '',
        role: 'manager',
        approvalId: orderId,
        at: now
      };
    } else if (a.kind === 'void'){
      const lines = Array.isArray(a.lines) ? a.lines : [];
      if (!lines.length) throw new ApplyError('failed-precondition', 'موافقة الشيل مفيهاش سطور');
      if (Array.isArray(o.voids) && o.voids.length) throw new ApplyError('failed-precondition', 'فيه شيل مسجل على الأوردر بالفعل');
      const items = Array.isArray(o.items) ? o.items : [];
      const out = [];
      for (const l of lines){
        const ix = Number(l && l.lineIndex);
        const qty = Number(l && l.qty);
        if (!Number.isInteger(ix) || ix < 0 || ix >= items.length) throw new ApplyError('failed-precondition', 'سطر الشيل مش موجود');
        if (!Number.isInteger(qty) || qty < 1) throw new ApplyError('failed-precondition', 'كمية الشيل غلط');
        if (qty > (Number(items[ix].qty) || 0)) throw new ApplyError('failed-precondition', 'كمية الشيل أكبر من كمية الصنف');
        out.push({ lineIndex: ix, qty, reason: (l && l.reason) || '', by: a.by || '', at: now });
      }
      patch.voids = out;
    } else {
      throw new ApplyError('failed-precondition', 'نوع الموافقة مش معروف');
    }

    t.update(orderRef, patch);
    t.update(apRef, { status: 'used', usedBy: uid, usedAt: now });
    return { ok: true, kind: a.kind, orderId, appliedAt: now };
  });
}

module.exports = { applyApprovalCore, ApplyError };
