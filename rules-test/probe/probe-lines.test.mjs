/* مسبار السطور: بيقيس الحد الحقيقي اللي محرّك القواعد بيستحمله — مش تخمين.
   بيشغّل نفس القواعد، ومرة بسقف مرفوع، وبيصنّف كل نتيجة: عدّى / رفض سياسة / انهيار محرّك. */
import { readFileSync } from 'fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import assert from 'assert/strict';

const RID = 'FRS-TEST';
const DAY = 86400000;
const base = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');

const itemsOf = n => Array.from({ length: n }, (_, i) => ({ id: 'm' + i, name: 'صنف ' + i, price: 10, qty: 1 }));

async function boot(rules){
  const env = await initializeTestEnvironment({
    projectId: 'demo-fursan-test', firestore: { rules, host: '127.0.0.1', port: 8085 }
  });
  const seed = async (path, data) => {
    await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), path), data); });
  };
  const as = uid => env.authenticatedContext(uid).firestore();
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const active = { plan: 'code', planLabel: 'شهر', status: 'active', start: Date.now() - DAY, end: Date.now() + 20 * DAY, payCount: 1, trial: false, by: 'code' };
    await setDoc(doc(db, `restaurants/${RID}`), {
      code: RID, ownerUid: 'owner-1', product: 'restaurant', ownerPhone: '01000000001',
      cats: [], menu: [{ id: 'm1', name: 'برجر', price: 100, cat: 'main' }],
      tables: [{ id: 't1', name: '1' }], settings: { name: 'مطعم تجربة', service: 0 },
      sub: active, usage: { orders: 3, cap: 75 }
    });
    for (const [uid, role] of [['owner-1', 'owner'], ['mgr-1', 'manager'], ['cash-1', 'cashier'], ['wait-1', 'waiter']])
      await setDoc(doc(db, `members/${uid}`), { uid, rid: RID, role, name: uid, email: `${uid}@t.local` });
  });
  return { env, seed, as };
}

async function classify(fn){
  try { await fn(); return 'ok'; }
  catch (e) {
    const m = String((e && e.message) || e);
    return m.includes('maximum of 1000') ? 'engine-limit' : 'denied';
  }
}

const orderDoc = (id, n) => ({
  id, code: 9000 + n, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
  items: itemsOf(n), total: n * 10, pricedAt: Date.now()
});

async function probe(t, n){
  const id = 'o-' + n;
  await t.seed(`restaurants/${RID}/orders/${id}`, orderDoc(id, n));
  const cash = t.as('cash-1'), wait = t.as('wait-1');

  const addItem = await classify(() => updateDoc(doc(cash, `restaurants/${RID}/orders/${id}`),
    { items: itemsOf(n).concat([{ id: 'x', name: 'زيادة', price: 10, qty: 1 }]) }));

  const addVoid = await classify(() => updateDoc(doc(cash, `restaurants/${RID}/orders/${id}`),
    { removed: [{ lineIndex: 0, qty: 1, by: 'كاشير', at: Date.now() }] }));

  const waiterAdd = await classify(() => updateDoc(doc(wait, `restaurants/${RID}/orders/${id}`),
    { items: itemsOf(n).concat([{ id: 'y', name: 'ويتر', price: 10, qty: 1 }]) }));

  return { n, addItem, addVoid, waiterAdd };
}

describe('المسبار: الحد الحقيقي للسطور', () => {
  it('بالقواعد الحالية (سقف ٢٠)', async () => {
    const t = await boot(base);
    const rows = [];
    for (const n of [10, 18, 19, 20, 21, 25, 30]) rows.push(await probe(t, n));
    console.log('\n  n  | كاشير يضيف | كاشير يشيل | ويتر يضيف');
    for (const r of rows) console.log(`  ${String(r.n).padStart(2)} | ${r.addItem.padEnd(10)} | ${r.addVoid.padEnd(10)} | ${r.waiterAdd}`);
    assert.equal(rows.find(r => r.n === 19).addItem, 'ok', '١٩ سطر: الكاشير لازم يضيف');
    assert.equal(rows.find(r => r.n === 20).addItem, 'engine-limit', '٢٠ سطر: متوقع انهيار المحرّك');
    assert.equal(rows.find(r => r.n === 30).addVoid, 'ok', 'الشيل لحد ٣٠ لازم يعدي');
    assert.equal(rows.find(r => r.n === 10).waiterAdd, 'engine-limit', 'الويتر: انهيار محرّك حتى عند ١٠');
    await t.env.cleanup();
  });

});
