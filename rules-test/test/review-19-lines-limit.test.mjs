/* دفعة ١١: سقف التعبيرات الحقيقي على مسار السطور — إضافة/مسح سطر على ٢٠ و٣٠ و٤٠ سطر */
import { boot, RID } from './harness.mjs';
import { doc, updateDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

const line = (i) => ({ id: 'm' + i, name: 'صنف ' + i, price: 100, qty: 1, notes: '' });
const items = (n) => Array.from({ length: n }, (_, i) => line(i + 1));
const voids = (n) => Array.from({ length: n }, (_, i) => ({
  lineIndex: i % 5, qty: 1, by: 'كاشير', byId: 'cash-1', role: 'cashier', at: 1700000000000 + i, reason: 'طلب العميل'
}));

const seedOrder = async (id, n, v) => {
  await h.seed(`restaurants/${RID}/orders/${id}`, {
    id, code: 8000 + n, status: 'new', type: 'dine', rid: RID, createdAt: Date.now(),
    items: items(n), pricedAt: 111, voids: voids(v)
  });
};

async function attempt(fn) {
  try { await fn(); return 'ok'; }
  catch (e) {
    const m = String((e && e.message) || e);
    return m.indexOf('maximum of 1000') >= 0 ? 'engine-limit' : 'denied';
  }
}

const matrix = {};
const run = async (role, uid) => {
  for (const n of [10, 19, 20, 30, 40]) {
    for (const v of [0, 15]) {
      const id = `o-${uid}-${n}-${v}`;
      await seedOrder(id, n, v);
      const ref = () => doc(h.as(uid), `restaurants/${RID}/orders/${id}`);
      const add = await attempt(() => updateDoc(ref(), { items: items(n).concat([line(99)]) }));
      const remove = await attempt(() => updateDoc(ref(), { items: items(n).slice(0, n - 1) }));
      matrix[`${role} n=${n} voids=${v}`] = { add, remove };
    }
  }
};

describe('سقف السطور على مسار الإضافة', () => {
  it('المصفوفة: ٢٠ و٣٠ و٤٠ سطر، بكاشير وويتر، ب voids وبدون', async () => {
    await run('cashier', 'cash-1');
    await run('waiter', 'wait-1');
    console.log('\n' + Object.entries(matrix).map(([k, v]) => `${k}: add=${v.add} remove=${v.remove}`).join('\n'));
    for (const role of ['cashier', 'waiter']) {
      for (const v of [0, 15]) {
        const k19 = `${role} n=19 voids=${v}`;
        if (matrix[k19].add !== 'ok') throw new Error('إضافة لحد ٢٠ سطر لازم تعدي: ' + k19 + ' → ' + matrix[k19].add);
        const k20 = `${role} n=20 voids=${v}`;
        if (matrix[k20].add === 'ok') throw new Error('السقف اتكسر — ٢١ سطر عدّى: ' + k20);
      }
    }
    for (const k in matrix) {
      if (matrix[k].remove === 'ok') throw new Error('المسح عدّى! ' + k);
    }
  });
});
