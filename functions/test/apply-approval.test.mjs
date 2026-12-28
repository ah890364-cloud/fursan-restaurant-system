/* تستات applyApproval — على محاكي Firestore مباشرة، بنفس كود الدالة */
import { createRequire } from 'module';
import assert from 'assert/strict';
const require = createRequire(import.meta.url);

process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8085';
process.env.GCLOUD_PROJECT = 'demo-fursan-test';

const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const { applyApprovalCore } = require('../apply-approval-core.js');

const RID = 'FRS-TEST';
const DAY = 86400000;
let db;

before(() => {
  initializeApp({ projectId: 'demo-fursan-test' });
  db = getFirestore();
});

const items = [
  { id: 'm1', name: 'برجر', price: 200, qty: 2 },
  { id: 'm2', name: 'بيبسي', price: 50, qty: 2 }
];
const order = (id, over = {}) => ({
  id, code: 9800, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items, total: 500, pricedAt: Date.now(), ...over
});
const appr = (over = {}) => ({
  orderId: 'o-a', kind: 'discount', amount: 60, status: 'approved', at: Date.now(),
  by: 'mgr-1', byUid: 'cash-1', approvedAt: Date.now(), ...over
});

async function reset(){
  const cols = ['members', `restaurants/${RID}/orders`, `restaurants/${RID}/approvals`];
  for (const c of cols){
    const snap = await db.collection(c).get();
    await Promise.all(snap.docs.map(d => d.ref.delete()));
  }
  await db.doc('restaurants/' + RID).set({ code: RID, ownerUid: 'owner-1', product: 'restaurant' }, { merge: true });
  for (const [uid, role] of [['owner-1','owner'], ['mgr-1','manager'], ['cash-1','cashier'], ['wait-1','waiter']]){
    await db.doc('members/' + uid).set({ uid, rid: RID, role, name: uid });
  }
}

beforeEach(reset);

describe('applyApproval — الستة المطلوبين', () => {
  it('١ موجب: كاشير بيطبّق خصم مطابق، والموافقة بقت used في نفس العملية', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set(appr());
    const res = await applyApprovalCore(db, 'cash-1', { rid: RID, orderId: 'o-a' });
    assert.equal(res.ok, true);
    const o = (await db.doc(`restaurants/${RID}/orders/o-a`).get()).data();
    const a = (await db.doc(`restaurants/${RID}/approvals/o-a`).get()).data();
    assert.equal(o.discount.amount, 60);
    assert.equal(a.status, 'used');
    assert.equal(a.usedBy, 'cash-1');
  });

  it('٢ سالب: مبلغ أكبر من الموافق عليه', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set(appr({ amount: 600 }));
    await assert.rejects(() => applyApprovalCore(db, 'cash-1', { rid: RID, orderId: 'o-a' }),
      /أكبر من إجمالي الفاتورة/);
  });

  it('٣ سالب: سطر شيل مش موجود', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set(appr({ kind: 'void', amount: 0, lines: [{ lineIndex: 5, qty: 1 }] }));
    await assert.rejects(() => applyApprovalCore(db, 'cash-1', { rid: RID, orderId: 'o-a' }),
      /سطر الشيل مش موجود/);
  });

  it('٤ سالب: كمية أكبر من كمية الصنف', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set(appr({ kind: 'void', amount: 0, lines: [{ lineIndex: 0, qty: 9 }] }));
    await assert.rejects(() => applyApprovalCore(db, 'cash-1', { rid: RID, orderId: 'o-a' }),
      /كمية الشيل أكبر/);
  });

  it('٤ب موجب: سطر وكمية مطابقين', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set(appr({ kind: 'void', amount: 0, lines: [{ lineIndex: 1, qty: 2 }] }));
    await applyApprovalCore(db, 'cash-1', { rid: RID, orderId: 'o-a' });
    const o = (await db.doc(`restaurants/${RID}/orders/o-a`).get()).data();
    assert.equal(o.voids.length, 1);
    assert.equal(o.voids[0].qty, 2);
  });

  it('٥ سالب: استخدام نفس الموافقة تاني', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set(appr());
    await applyApprovalCore(db, 'cash-1', { rid: RID, orderId: 'o-a' });
    await assert.rejects(() => applyApprovalCore(db, 'cash-1', { rid: RID, orderId: 'o-a' }),
      /مستخدمة/);
  });

  it('٦ سالب: الويتر حتى بموافقة', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set(appr({ kind: 'void', amount: 0, lines: [{ lineIndex: 0, qty: 1 }] }));
    await assert.rejects(() => applyApprovalCore(db, 'wait-1', { rid: RID, orderId: 'o-a' }),
      /دورك مايسمحش/);
  });

  it('سالب: موافقة معلّقة (مش معتمدة)', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set(appr({ status: 'pending' }));
    await assert.rejects(() => applyApprovalCore(db, 'cash-1', { rid: RID, orderId: 'o-a' }),
      /لسه مش معتمدة/);
  });

  it('سالب: موافقة على أوردر تاني', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/orders/o-b`).set(order('o-b'));
    await db.doc(`restaurants/${RID}/approvals/o-b`).set(appr({ orderId: 'o-b' }));
    await assert.rejects(() => applyApprovalCore(db, 'cash-1', { rid: RID, orderId: 'o-a' }),
      /مفيش موافقة/);
  });

  it('سالب: عضو من مطعم تاني', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set(appr());
    await assert.rejects(() => applyApprovalCore(db, 'stranger-1', { rid: RID, orderId: 'o-a' }),
      /مش عضو/);
  });

  it('سباق: اتنين بيطبّقوا في نفس اللحظة — واحد بس ينجح', async () => {
    await db.doc(`restaurants/${RID}/orders/o-a`).set(order('o-a'));
    await db.doc(`restaurants/${RID}/approvals/o-a`).set(appr());
    const results = await Promise.allSettled([
      applyApprovalCore(db, 'cash-1', { rid: RID, orderId: 'o-a' }),
      applyApprovalCore(db, 'mgr-1', { rid: RID, orderId: 'o-a' })
    ]);
    const ok = results.filter(r => r.status === 'fulfilled');
    assert.equal(ok.length, 1, 'لازم واحد بس ينجح');
    const a = (await db.doc(`restaurants/${RID}/approvals/o-a`).get()).data();
    assert.equal(a.status, 'used');
  });
});
