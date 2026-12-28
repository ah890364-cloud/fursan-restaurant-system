/* مسبار تفكيك تكلفة مسار الويتر: بيشغّل نسخ مختلفة من القاعدة على نفس المحاكي
   ويقيس كل واحدة — عشان نعرف أي شرط بالظبط بياكل الميزانية. */
import { readFileSync } from 'fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import assert from 'assert/strict';

const RID = 'FRS-TEST';
const DAY = 86400000;
const base = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
const WAITER_FULL = `(r == 'waiter' && waiterSafe() && waiterStatusOk() && (waiterItemsOk() || firstPricing())
                && codeLocked() && canceledFrozen() && pricedOnce()
                && appendOnlyIfChanged('removed') && appendOnlyIfChanged('discountLog'))`;
assert.ok(base.includes(WAITER_FULL), 'مش لاقي فرع الويتر بالشكل المتوقع');

const variants = [
  ['كامل', WAITER_FULL],
  ['من غير waiterSafe', WAITER_FULL.replace('waiterSafe() && ', '')],
  ['من غير waiterStatusOk', WAITER_FULL.replace('waiterStatusOk() && ', '')],
  ['من غير فحص السطور', WAITER_FULL.replace('(waiterItemsOk() || firstPricing())', 'true')],
  ['من غير appendOnly', WAITER_FULL.replace(" && appendOnlyIfChanged('removed') && appendOnlyIfChanged('discountLog')", '')],
  ['من غير codeLocked/pricedOnce/canceledFrozen', WAITER_FULL.replace('codeLocked() && canceledFrozen() && pricedOnce()', 'true')],
  ['دور بس', `(r == 'waiter')`]
];

async function run(rules){
  const env = await initializeTestEnvironment({
    projectId: 'demo-fursan-test', firestore: { rules, host: '127.0.0.1', port: 8085 }
  });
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
    for (const [uid, role] of [['owner-1', 'owner'], ['cash-1', 'cashier'], ['wait-1', 'waiter']])
      await setDoc(doc(db, `members/${uid}`), { uid, rid: RID, role, name: uid, email: `${uid}@t.local` });
  });
  const items = Array.from({ length: 10 }, (_, i) => ({ id: 'm' + i, name: 'صنف ' + i, price: 10, qty: 1 }));
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), `restaurants/${RID}/orders/o-w`), {
      id: 'o-w', code: 9001, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
      items, total: 100, pricedAt: Date.now()
    });
  });
  const wait = env.authenticatedContext('wait-1').firestore();
  const cash = env.authenticatedContext('cash-1').firestore();
  if (globalThis.__SEQUENCE){
    await updateDoc(doc(cash, `restaurants/${RID}/orders/o-w`),
      { items: items.concat([{ id: 'c1', name: 'كاشير', price: 10, qty: 1 }]) });
    await updateDoc(doc(cash, `restaurants/${RID}/orders/o-w`),
      { removed: [{ lineIndex: 0, qty: 1, by: 'كاشير', at: Date.now() }] });
  }
  let res;
  try {
    await updateDoc(doc(wait, `restaurants/${RID}/orders/o-w`),
      { items: items.concat([{ id: 'z', name: 'زيادة', price: 10, qty: 1 }]) });
    res = 'ok';
  } catch (e) {
    const m = String((e && e.message) || e);
    res = m.includes('maximum of 1000') ? 'engine-limit' : 'denied';
  }
  await env.cleanup();
  return res;
}

describe('تفكيك تكلفة مسار الويتر (١٠ سطور)', () => {
  it('بيقيس كل نسخة', async () => {
    const rows = [];
    for (const [label, branch] of variants){
      const rules = base.replace(WAITER_FULL, branch);
      rows.push([label, await run(rules)]);
    }
    console.log('');
    for (const [label, res] of rows) console.log('  [مباشر] ' + label.padEnd(36) + ' → ' + res);
    globalThis.__SEQUENCE = true;
    const rows2 = [];
    for (const [label, branch] of variants){
      const rules = base.replace(WAITER_FULL, branch);
      rows2.push([label, await run(rules)]);
    }
    for (const [label, res] of rows2) console.log('  [بعد كتابتين كاشير] ' + label.padEnd(22) + ' → ' + res);
    assert.equal(rows[rows.length - 1][1], 'ok', 'النسخة الأرخص لازم تعدّي');
  });
});
