/* أدوات مشتركة لاختبارات المراجعة: بيئة الإيموليتور + أعضاء تجريبيين */
import { readFileSync } from 'fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';

export { assertFails, assertSucceeds };
export const RID = 'FRS-TEST';
export const CLINIC = 'CLN-TEST';
const DAY = 86400000;

export async function boot() {
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  const env = await initializeTestEnvironment({
    projectId: 'demo-fursan-test',
    firestore: { rules, host: '127.0.0.1', port: 8085 }
  });
  const api = {
    env,
    anon: () => env.authenticatedContext('guest-' + Math.random().toString(36).slice(2), {
      firebase: { sign_in_provider: 'anonymous' }
    }).firestore(),
    as: (uid, extra = {}) => env.authenticatedContext(uid, extra).firestore(),
    seed: async (path, data) => {
      await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), path), data); });
    },
    async reset() {
      await env.clearFirestore();
      await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        const active = { plan: 'code', planLabel: 'شهر', status: 'active', start: Date.now() - DAY, end: Date.now() + 20 * DAY, payCount: 1, trial: false, by: 'code' };
        await setDoc(doc(db, `restaurants/${RID}`), {
          code: RID, ownerUid: 'owner-1', product: 'restaurant', ownerPhone: '01000000001',
          cats: [], menu: [{ id: 'm1', name: 'برجر', price: 100, cat: 'main' }],
          tables: [{ id: 't1', name: '1' }], settings: { name: 'مطعم تجربة', service: 0 },
          sub: active, usage: { orders: 3, cap: 75 }
        });
        await setDoc(doc(db, `restaurants/${CLINIC}`), {
          code: CLINIC, ownerUid: 'owner-2', product: 'clinic', ownerPhone: '01000000002',
          cats: [], menu: [{ id: 's1', name: 'كشف', price: 200, cat: 'c' }],
          tables: [{ id: 'd1', name: 'د. سارة' }], settings: { name: 'عيادة تجربة' },
          sub: active, usage: { orders: 2, cap: 45 }
        });
        for (const [uid, rid, role] of [
          ['owner-1', RID, 'owner'], ['mgr-1', RID, 'manager'], ['cash-1', RID, 'cashier'],
          ['wait-1', RID, 'waiter'], ['kitchen-1', RID, 'kitchen'],
          ['owner-2', CLINIC, 'owner'], ['cash-2', CLINIC, 'cashier'],
          ['doc-2', CLINIC, 'waiter'], ['nurse-2', CLINIC, 'kitchen']
        ]) {
          await setDoc(doc(db, `members/${uid}`), { uid, rid, role, name: uid, email: `${uid}@test.local` });
        }
      });
    }
  };
  return api;
}
