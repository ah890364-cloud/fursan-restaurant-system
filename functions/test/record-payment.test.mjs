/* تستات recordPayment — على محاكي Firestore بنفس كود الدالة */
import { createRequire } from 'module';
import assert from 'assert/strict';
const require = createRequire(import.meta.url);

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
process.env.GCLOUD_PROJECT = 'demo-fursan-test';

const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { recordPaymentCore } = require('../record-payment-core.js');

const RID = 'FRS-TEST';
let db;
before(() => { initializeApp({ projectId: 'demo-fursan-test' }); db = getFirestore(); });

const items = [
  { id: 'm1', name: 'برجر', price: 200, qty: 2 },
  { id: 'm2', name: 'بيبسي', price: 50, qty: 2 }
];
const order = (id, over = {}) => ({
  id, code: 9900, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items, total: 500, pricedAt: Date.now(), paid: 0, payments: [], ...over
});

async function reset(){
  for (const c of ['members', `restaurants/${RID}/orders`, `restaurants/${RID}/approvals`]){
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map(d => d.ref.delete()));
  }
  for (const [uid, role] of [['owner-1','owner'], ['mgr-1','manager'], ['cash-1','cashier'], ['wait-1','waiter']]){
    await db.doc('members/' + uid).set({ uid, rid: RID, role, name: uid });
  }
  await db.doc('restaurants/' + RID).set({ code: RID, product: 'restaurant', settings: { service: 0 } }, { merge: true });
}
beforeEach(reset);

describe('recordPayment', () => {
  it('١ موجب: دفع كامل → status paid والمبلغ صح', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    const r = await recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 500 });
    assert.equal(r.status, 'paid');
    const o = (await db.doc(`restaurants/${RID}/orders/o-a`).get()).data();
    assert.equal(o.paid, 500);
    assert.equal(o.payments.length, 1);
  });

  it('٢ موجب: دفع جزئي → partial مش paid', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    const r = await recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 100 });
    assert.equal(r.status, 'partial');
  });

  it('٣ سالب: مبلغ أكبر من المستحق', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await assert.rejects(() => recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 501 }),
      /أكبر من المستحق/);
  });

  it('٤ سالب: الدفع مرتين على فاتورة مدفوعة', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 500 });
    await assert.rejects(() => recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 10 }),
      /مدفوعة بالفعل/);
  });

  it('٥ سالب: فاتورة ملغية', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a', { status: 'canceled' }));
    await assert.rejects(() => recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 100 }),
      /ملغية/);
  });

  it('٦ سالب: الويتر مايحصّلش', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await assert.rejects(() => recordPaymentCore(db, 'wait-1', { rid: RID, orderId: 'o-a', amount: 100 }),
      /دورك مايسمحش/);
  });

  it('٧ سالب: مبلغ صفر أو سالب', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await assert.rejects(() => recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 0 }),
      /أكبر من صفر/);
  });

  it('٨ موجب: خصم معتمد بيقلل المستحق (٥٠٠ − ٦٠ = ٤٤٠)', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set({
      orderId: 'o-a', kind: 'discount', amount: 60, status: 'approved', by: 'mgr-1', byUid: 'cash-1', at: Date.now()
    });
    const r = await recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 440 });
    assert.equal(r.status, 'paid');
    const a = (await db.doc(`restaurants/${RID}/approvals/o-a`).get()).data();
    assert.equal(a.status, 'used', 'الموافقة لازم تبقى used لحظة التحصيل');
  });

  it('٩ سالب: دفع ٤٤٠ من غير موافقة معتمدة (المستحق ٥٠٠)', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    const r = await recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 440 });
    assert.equal(r.status, 'partial');
    assert.equal(r.due, 500);
  });

  it('١٠ موجب: الشيل بيقلل المستحق', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a', {
      voids: [{ lineIndex: 1, qty: 2, by: 'مدير', at: Date.now() }]
    }));
    const r = await recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 400 });
    assert.equal(r.due, 400);
    assert.equal(r.status, 'paid');
  });

  it('١١ موجب: idempotencyKey بيمنع الدفعة تتسجل مرتين', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    const first = await recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 200, idempotencyKey: 'k1' });
    const again = await recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 200, idempotencyKey: 'k1' });
    assert.equal(again.duplicate, true);
    const o = (await db.doc(`restaurants/${RID}/orders/o-a`).get()).data();
    assert.equal(o.payments.length, 1, 'الدفعة اتسجلت مرتين');
    assert.equal(o.paid, 200);
    assert.equal(first.paid, 200);
  });

  it('١٤ موجب: خدمة الصالة ١٠٪ من إعدادات المطعم بتتحسب في المستحق', async () => {
    await db.doc('restaurants/' + RID).set({ code: RID, product: 'restaurant', settings: { service: 10 } }, { merge: true });
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    const r = await recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 550 });
    assert.equal(r.due, 550, 'المستحق لازم يشيل الخدمة');
    assert.equal(r.status, 'paid');
  });

  it('١٢ سالب: عضو من مطعم تاني', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await assert.rejects(() => recordPaymentCore(db, 'stranger', { rid: RID, orderId: 'o-a', amount: 10 }),
      /مش عضو/);
  });

  it('١٣ سباق: دفعتين في نفس اللحظة على فاتورة ٥٠٠ — المجموع مايزيدش', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    const res = await Promise.allSettled([
      recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 300 }),
      recordPaymentCore(db, 'cash-1', { rid: RID, orderId: 'o-a', amount: 300 })
    ]);
    const o = (await db.doc(`restaurants/${RID}/orders/o-a`).get()).data();
    assert.ok(o.paid <= 500, 'المحصّل تعدى الإجمالي: ' + o.paid);
    assert.ok(res.filter(r => r.status === 'fulfilled').length >= 1);
  });
});
