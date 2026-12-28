/* منطق تسجيل الدفع — transaction واحدة على السيرفر.
   السيرفر هو اللي بيحسب المستحق والحالة، مش الكلاينت. */
const { ApplyError } = require('./apply-approval-core');

const ROLES_OK = ['owner', 'manager', 'cashier'];

function money(n){ return Math.round((Number(n) || 0) * 100) / 100; }

function voidsValue(items, voids){
  const list = Array.isArray(voids) ? voids : [];
  return list.reduce(function (sum, v) {
    const it = items[Number(v && v.lineIndex)];
    if (!it) return sum;
    return sum + money((Number(it.price) || 0) * (Number(v.qty) || 0));
  }, 0);
}

/* المستحق = إجمالي الأصناف − قيمة الشيل + الخدمة/التوصيل − الخصم المعتمد */
function dueOf(order, approval, servicePct){
  const items = Array.isArray(order.items) ? order.items : [];
  const gross = items.reduce((s, i) => s + money((Number(i.price) || 0) * (Number(i.qty) || 0)), 0);
  const sub = Math.max(0, gross - voidsValue(items, order.voids));
  const svc = order.type === 'dine' ? sub * ((Number(servicePct) || 0) / 100) : 0;
  const fee = order.type === 'delivery' ? Math.max(0, Number(order.deliveryFee) || 0) : 0;
  const base = money(sub + svc + fee);
  const disc = order.discount
    ? money(order.discount.amount)
    : (approval && approval.kind === 'discount' && (approval.status === 'approved' || approval.status === 'used')
        ? money(approval.amount) : 0);
  return Math.max(0, money(base - disc));
}

async function recordPaymentCore(db, uid, data){
  if (!uid) throw new ApplyError('unauthenticated', 'لازم تسجيل دخول');
  const rid = data && data.rid;
  const orderId = data && data.orderId;
  const amount = money(data && data.amount);
  const method = (data && data.method) || 'cash';
  const key = (data && data.idempotencyKey) || null;
  if (!rid || !orderId) throw new ApplyError('invalid-argument', 'بيانات ناقصة');
  if (typeof rid !== 'string' || typeof orderId !== 'string' || orderId.includes('/')){
    throw new ApplyError('invalid-argument', 'بيانات غلط');
  }
  if (!(amount > 0)) throw new ApplyError('invalid-argument', 'المبلغ لازم يكون أكبر من صفر');
  if (!['cash', 'card', 'wallet'].includes(method)) throw new ApplyError('invalid-argument', 'طريقة دفع غير معروفة');

  const mSnap = await db.doc(`members/${uid}`).get();
  if (!mSnap.exists) throw new ApplyError('permission-denied', 'مش عضو في أي حساب');
  const m = mSnap.data() || {};
  if (m.rid !== rid) throw new ApplyError('permission-denied', 'مش عضو في المطعم ده');
  if (!ROLES_OK.includes(m.role)) throw new ApplyError('permission-denied', 'دورك مايسمحش بتحصيل');

  const orderRef = db.doc(`restaurants/${rid}/orders/${orderId}`);
  const apRef = db.doc(`restaurants/${rid}/approvals/${orderId}`);

  return db.runTransaction(async (t) => {
    const oSnap = await t.get(orderRef);
    const rSnap = await t.get(db.doc(`restaurants/${rid}`));
    if (!oSnap.exists) throw new ApplyError('not-found', 'الأوردر مش موجود');
    const o = oSnap.data() || {};
    if (o.status === 'canceled') throw new ApplyError('failed-precondition', 'الفاتورة ملغية');

    const aSnap = await t.get(apRef);
    const approval = aSnap.exists ? aSnap.data() : null;

    const payments = Array.isArray(o.payments) ? o.payments : [];
    if (key && payments.some(p => p && p.key === key)){
      const prev = payments.find(p => p && p.key === key);
      return { ok: true, duplicate: true, paid: money(o.paid), status: o.status, paymentAt: prev.at };
    }

    const svcPct = (rSnap.exists && rSnap.data().settings && Number(rSnap.data().settings.service)) || 0;
    const due = dueOf(o, approval, svcPct);
    const paidBefore = money(o.paid);
    if (paidBefore >= due - 0.005) throw new ApplyError('failed-precondition', 'الفاتورة مدفوعة بالفعل');
    if (amount > money(due - paidBefore) + 0.01) throw new ApplyError('failed-precondition', 'المبلغ أكبر من المستحق');

    const paid = money(paidBefore + amount);
    const now = Date.now();
    const settled = paid >= due - 0.005;
    const patch = {
      paid,
      payments: payments.concat([{ amount, at: now, by: uid, method, ...(key ? { key } : {}) }]),
      status: settled ? 'paid' : 'partial',
      paidAt: settled ? now : (o.paidAt || 0),
      paidBy: settled ? uid : (o.paidBy || '')
    };

    t.update(orderRef, patch);

    /* الخصم المعتمد بيتقفل «مستخدم» لحظة التحصيل لو لسه مفتوح */
    if (approval && approval.kind === 'discount' && approval.status === 'approved'){
      t.update(apRef, { status: 'used', usedBy: uid, usedAt: now });
    }

    return { ok: true, paid, due, status: patch.status, settled };
  });
}

module.exports = { recordPaymentCore, dueOf, voidsValue };
