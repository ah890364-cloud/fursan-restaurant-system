import { readFileSync } from 'fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, increment } from 'firebase/firestore';

const RID = 'FRS-TEST';
const CLINIC = 'CLN-TEST';
const DAY = 86400000;

let env;
const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');

/* المسح بقى لازم معاه شاهد حذف في نفس الـbatch */
function delWithTomb(db, rid, oid, by) {
  const b = writeBatch(db);
  b.set(doc(db, `restaurants/${rid}/tombstones/${oid}`), { at: Date.now(), by: by });
  b.delete(doc(db, `restaurants/${rid}/orders/${oid}`));
  return b.commit();
}
function anon() {
  return env.authenticatedContext('guest-' + Math.random().toString(36).slice(2), {
    firebase: { sign_in_provider: 'anonymous' }
  }).firestore();
}
function as(uid, extra = {}) {
  return env.authenticatedContext(uid, extra).firestore();
}
function admin() {
  return env.authenticatedContext('admin-uid', { email: 'ah890364@gmail.com', email_verified: true }).firestore();
}

async function seed(db, path, data) {
  await setDoc(doc(db, path), data);
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-fursan-test',
    firestore: { rules, host: '127.0.0.1', port: 8085 }
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const active = { plan: 'code', planLabel: 'شهر', status: 'active', start: Date.now() - DAY, end: Date.now() + 20 * DAY, payCount: 1, trial: false, by: 'code' };
    await seed(db, `restaurants/${RID}`, {
      code: RID, ownerUid: 'owner-1', product: 'restaurant', ownerPhone: '01000000001',
      cats: [], menu: [{ id: 'm1', name: 'برجر', price: 100, cat: 'main' }],
      tables: [{ id: 't1', name: '1' }], settings: { name: 'مطعم تجربة', service: 0 },
      sub: active, usage: { orders: 3, cap: 75 }
    });
    await seed(db, `restaurants/${CLINIC}`, {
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
      await seed(db, `members/${uid}`, { uid, rid, role, name: uid, email: `${uid}@test.local` });
    }
    await seed(db, `trials/01000000009`, { phone: '01000000009', uid: 'new-user', at: Date.now() });
  });
});

after(async () => { await env.cleanup(); });

/* ============ ١ + ٦: طلبات QR ============ */
describe('QR orders (anonymous visitor)', () => {
  const goodOrder = () => ({
    tableId: 't1', type: 'dine', status: 'new', createdAt: Date.now(), sentAt: Date.now(),
    items: [{ id: 'm1', qty: 2 }], note: 'من غير شطة',
    customer: { name: 'أحمد', phone: '01000000000', address: '' },
    source: 'qr', rid: RID
  });

  it('allows a clean order with no money fields', async () => {
    const db = anon();
    await assertSucceeds(setDoc(doc(db, `restaurants/${RID}/orders/qr1`), goodOrder()));
  });

  it('allows a takeaway order with tableId: null', async () => {
    const db = anon();
    const o = goodOrder();
    o.tableId = null;
    o.type = 'takeaway';
    await assertSucceeds(setDoc(doc(db, `restaurants/${RID}/orders/qr-takeaway`), o));
  });

  it('rejects an order carrying a price', async () => {
    const db = anon();
    const o = goodOrder();
    o.items = [{ id: 'm1', qty: 2, price: 1 }];
    o.total = 2;
    await assertFails(setDoc(doc(db, `restaurants/${RID}/orders/qr2`), o));
  });

  it('rejects an order carrying deliveryFee / code / staffId', async () => {
    const db = anon();
    for (const extra of [{ deliveryFee: 0 }, { code: 'X1' }, { staffId: 'u' }, { staffName: 'x' }, { discount: { amount: 0 } }]) {
      await assertFails(setDoc(doc(db, `restaurants/${RID}/orders/qr3`), { ...goodOrder(), ...extra }));
    }
  });

  it('rejects an order that jumps straight to paid', async () => {
    const db = anon();
    await assertFails(setDoc(doc(db, `restaurants/${RID}/orders/qr4`), { ...goodOrder(), status: 'paid' }));
  });

  it('rejects an order for another restaurant', async () => {
    const db = anon();
    await assertFails(setDoc(doc(db, `restaurants/${RID}/orders/qr5`), { ...goodOrder(), rid: CLINIC }));
  });

  it('rejects an anonymous delete/update of an existing order', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `restaurants/${RID}/orders/qr6`), { ...goodOrder(), code: 1 });
    });
    const db = anon();
    await assertFails(updateDoc(doc(db, `restaurants/${RID}/orders/qr6`), { status: 'paid' }));
    await assertFails(deleteDoc(doc(db, `restaurants/${RID}/orders/qr6`)));
  });
});

describe('Clinic booking link (anonymous patient)', () => {
  const booking = (over = {}) => ({
    kind: 'appointment', source: 'qr', status: 'new', rid: CLINIC, items: [],
    patientName: 'مريم', phone: '01000000000', doctorId: 'd1', serviceId: 's1',
    date: '2026-12-30', timeKey: '1430', notes: '', createdAt: Date.now(), ...over
  });
  const slot = 'bkslot-2026-12-30-1430-d1';

  it('allows a clean booking on the fixed slot id', async () => {
    const db = anon();
    await assertSucceeds(setDoc(doc(db, `restaurants/${CLINIC}/orders/${slot}`), booking()));
  });

  it('rejects a booking carrying a price', async () => {
    const db = anon();
    await assertFails(setDoc(doc(db, `restaurants/${CLINIC}/orders/${slot}`), booking({ price: 1 })));
  });

  it('rejects a booking written to a random doc id (double-booking hole)', async () => {
    const db = anon();
    await assertFails(setDoc(doc(db, `restaurants/${CLINIC}/orders/bk-random-1`), booking()));
  });

  it('rejects a second booking on the same slot', async () => {
    const db = anon();
    await assertSucceeds(setDoc(doc(db, `restaurants/${CLINIC}/orders/${slot}`), booking()));
    await assertFails(setDoc(doc(db, `restaurants/${CLINIC}/orders/${slot}`), booking({ patientName: 'تاني' })));
  });

  it('rejects booking fields outside the whitelist', async () => {
    const db = anon();
    for (const extra of [{ items: [{ id: 's1', price: 0 }] }, { status: 'done' }, { patientId: 'p1' }, { invoiceId: 'i1' }]) {
      await assertFails(setDoc(doc(db, `restaurants/${CLINIC}/orders/${slot}`), booking(extra)));
    }
  });
});

/* ============ ٢: أكواد التفعيل ============ */
describe('Activation codes: single use + one batch', () => {
  const newSub = (code) => ({
    plan: 'code', planLabel: 'شهر', status: 'active', start: Date.now(),
    end: Date.now() + 20 * DAY, lastPay: Date.now(), lastPlan: 'شهر',
    amount: 0, payCount: 2, trial: false, by: 'code', code
  });

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'codes/CODE-OK-2026-XYZ'), { plan: 'code', planLabel: 'شهر', months: 1, used: false, createdAt: Date.now() });
      await setDoc(doc(ctx.firestore(), 'codes/CODE-USED-2026-XYZ'), { plan: 'code', planLabel: 'شهر', months: 1, used: true, usedBy: 'OTHER', createdAt: Date.now() });
    });
  });

  it('accepts subscription + code marked used in one batch', async () => {
    const db = as('owner-1');
    const b = writeBatch(db);
    b.update(doc(db, `restaurants/${RID}`), { sub: newSub('CODE-OK-2026-XYZ') });
    b.update(doc(db, 'codes/CODE-OK-2026-XYZ'), { used: true, usedBy: RID, usedByUid: 'owner-1', usedAt: Date.now() });
    await assertSucceeds(b.commit());
  });

  it('rejects the subscription write alone (code never burned)', async () => {
    const db = as('owner-1');
    await assertFails(updateDoc(doc(db, `restaurants/${RID}`), { sub: newSub('CODE-OK-2026-XYZ') }));
  });

  it('rejects burning the code without the subscription write', async () => {
    const db = as('owner-1');
    await assertFails(updateDoc(doc(db, 'codes/CODE-OK-2026-XYZ'), { used: true, usedBy: RID, usedByUid: 'owner-1', usedAt: Date.now() }));
  });

  it('rejects re-using an already used code', async () => {
    const db = as('owner-1');
    const b = writeBatch(db);
    b.update(doc(db, `restaurants/${RID}`), { sub: newSub('CODE-USED-2026-XYZ') });
    b.update(doc(db, 'codes/CODE-USED-2026-XYZ'), { used: true, usedBy: RID, usedByUid: 'owner-1', usedAt: Date.now() });
    await assertFails(b.commit());
  });

  it('rejects burning a code for a restaurant the user does not belong to', async () => {
    const db = as('owner-1');
    const b = writeBatch(db);
    b.update(doc(db, `restaurants/${RID}`), { sub: newSub('CODE-OK-2026-XYZ') });
    b.update(doc(db, 'codes/CODE-OK-2026-XYZ'), { used: true, usedBy: CLINIC, usedByUid: 'owner-1', usedAt: Date.now() });
    await assertFails(b.commit());
  });
});

/* ============ ٣: الدعوات ============ */
describe('Invites: role comes from the invite', () => {
  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'invites/inv-waiter'), { rid: RID, role: 'waiter', email: 'newbie@test.local', used: false, createdAt: Date.now() });
    });
  });

  it('rejects a member whose role is higher than the invite', async () => {
    const db = as('newbie-uid', { email: 'newbie@test.local' });
    const b = writeBatch(db);
    b.set(doc(db, 'members/newbie-uid'), { uid: 'newbie-uid', rid: RID, role: 'manager', email: 'newbie@test.local', inviteId: 'inv-waiter', at: Date.now() });
    b.update(doc(db, 'invites/inv-waiter'), { used: true, usedBy: 'newbie-uid', usedAt: Date.now() });
    await assertFails(b.commit());
  });

  it('accepts the exact invited role in one batch', async () => {
    const db = as('newbie-uid', { email: 'newbie@test.local' });
    const b = writeBatch(db);
    b.set(doc(db, 'members/newbie-uid'), { uid: 'newbie-uid', rid: RID, role: 'waiter', email: 'newbie@test.local', inviteId: 'inv-waiter', at: Date.now() });
    b.update(doc(db, 'invites/inv-waiter'), { used: true, usedBy: 'newbie-uid', usedAt: Date.now() });
    await assertSucceeds(b.commit());
  });

  it('rejects burning the invite without creating the member', async () => {
    const db = as('newbie-uid', { email: 'newbie@test.local' });
    await assertFails(updateDoc(doc(db, 'invites/inv-waiter'), { used: true, usedBy: 'newbie-uid', usedAt: Date.now() }));
  });

  it('rejects joining with someone else\'s invite email', async () => {
    const db = as('other-uid', { email: 'other@test.local' });
    await assertFails(setDoc(doc(db, 'members/other-uid'), { uid: 'other-uid', rid: RID, role: 'waiter', email: 'other@test.local', inviteId: 'inv-waiter', at: Date.now() }));
  });

  it('rejects a manager being created straight from an owner invite', async () => {
    const db = as('newbie-uid', { email: 'newbie@test.local' });
    await assertFails(setDoc(doc(db, 'members/newbie-uid'), { uid: 'newbie-uid', rid: RID, role: 'owner', email: 'newbie@test.local', at: Date.now() }));
  });
});

/* ============ ٤: صلاحيات الأدوار ============ */
describe('Per-role permissions', () => {
  const order = () => ({ id: 'o1', code: 1001, status: 'new', items: [{ id: 'm1', name: 'برجر', price: 100, qty: 1 }], type: 'dine', rid: RID, createdAt: Date.now() });

  it('kitchen may change status only', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), `restaurants/${RID}/orders/o1`), order()); });
    const k = as('kitchen-1');
    await assertSucceeds(updateDoc(doc(k, `restaurants/${RID}/orders/o1`), { status: 'prep' }));
    await assertFails(updateDoc(doc(k, `restaurants/${RID}/orders/o1`), { items: [{ id: 'm1', name: 'برجر', price: 1, qty: 1 }] }));
  });

  it('waiter cannot delete a restaurant order, owner can', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), `restaurants/${RID}/orders/o2`), { ...order(), id: 'o2' }); });
    await assertFails(deleteDoc(doc(as('wait-1'), `restaurants/${RID}/orders/o2`)));
    await assertFails(deleteDoc(doc(as('cash-1'), `restaurants/${RID}/orders/o2`)));
    await assertSucceeds(delWithTomb(as('owner-1'), RID, 'o2', 'owner-1'));
  });

  it('clinic: nurse cannot create or edit patient files', async () => {
    const n = as('nurse-2');
    await assertFails(setDoc(doc(n, `restaurants/${CLINIC}/orders/pt1`), { kind: 'patient', name: 'مريض', phone: '0100' }));
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `restaurants/${CLINIC}/orders/pt1`), { kind: 'patient', name: 'مريض', phone: '0100', notes: 'حساسية' });
    });
    await assertFails(updateDoc(doc(n, `restaurants/${CLINIC}/orders/pt1`), { notes: 'اتغير' }));
  });

  it('clinic: nurse can still book an appointment (queue work keeps running)', async () => {
    await assertSucceeds(setDoc(doc(as('nurse-2'), `restaurants/${CLINIC}/orders/ap9`), { kind: 'appointment', patientName: 'مريم', status: 'booked', items: [] }));
  });

  it('restaurant: every worker can open a shift', async () => {
    await assertSucceeds(setDoc(doc(as('kitchen-1'), `restaurants/${RID}/orders/shift1`), { kind: 'shift', startedAt: Date.now(), name: 'مطبخ' }));
  });

  it('clinic: only front desk/owner can create invoices', async () => {
    await assertFails(setDoc(doc(as('doc-2'), `restaurants/${CLINIC}/orders/iv1`), { kind: 'invoice', code: 5, items: [] }));
    await assertSucceeds(setDoc(doc(as('cash-2'), `restaurants/${CLINIC}/orders/iv1`), { kind: 'invoice', code: 5, items: [] }));
  });

  it('clinic: cashier cannot delete patient files or invoices, owner can', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), `restaurants/${CLINIC}/orders/pt2`), { kind: 'patient', name: 'مريض' });
      await setDoc(doc(ctx.firestore(), `restaurants/${CLINIC}/orders/iv2`), { kind: 'invoice', code: 9, items: [] });
      await setDoc(doc(ctx.firestore(), `restaurants/${CLINIC}/orders/ap2`), { kind: 'appointment', patientName: 'مريم', status: 'new' });
    });
    await assertFails(deleteDoc(doc(as('cash-2'), `restaurants/${CLINIC}/orders/pt2`)));
    await assertFails(deleteDoc(doc(as('cash-2'), `restaurants/${CLINIC}/orders/iv2`)));
    await assertSucceeds(delWithTomb(as('cash-2'), CLINIC, 'ap2', 'cash-2'));
    await assertSucceeds(delWithTomb(as('owner-2'), CLINIC, 'pt2', 'owner-2'));
  });

  it('kitchen cannot rewrite the restaurant settings/menu', async () => {
    await assertFails(updateDoc(doc(as('kitchen-1'), `restaurants/${RID}`), { settings: { name: 'اتسرق' } }));
    await assertSucceeds(updateDoc(doc(as('owner-1'), `restaurants/${RID}`), { settings: { name: 'جديد' } }));
  });

  it('manager can edit the menu (owner+manager only)', async () => {
    await assertSucceeds(updateDoc(doc(as('mgr-1'), `restaurants/${RID}`), { menu: [{ id: 'm1', name: 'برجر', price: 120 }] }));
    await assertFails(updateDoc(doc(as('cash-1'), `restaurants/${RID}`), { menu: [] }));
  });

  it('usage counter can only go up by one', async () => {
    await assertSucceeds(updateDoc(doc(as('cash-1'), `restaurants/${RID}`), { 'usage.orders': 4 }));
    await assertFails(updateDoc(doc(as('cash-1'), `restaurants/${RID}`), { 'usage.orders': 60 }));
    await assertFails(updateDoc(doc(as('cash-1'), `restaurants/${RID}`), { usage: { orders: 60, cap: 999 } }));
  });

  it('a member cannot promote themselves to owner', async () => {
    await assertFails(updateDoc(doc(as('cash-1'), 'members/cash-1'), { role: 'owner' }));
  });
});

/* ============ ٥: phoneIndex ============ */
describe('phoneIndex', () => {
  it('lets a user create their own index entry', async () => {
    const db = as('owner-1', { email: 'Owner1@Test.local' });
    await assertSucceeds(setDoc(doc(db, 'phoneIndex/01000000001'), { e: 'owner1@test.local', uid: 'owner-1', at: Date.now() }));
  });

  it('rejects writing an index that points to someone else', async () => {
    const db = as('owner-1', { email: 'owner1@test.local' });
    await assertFails(setDoc(doc(db, 'phoneIndex/01000000005'), { e: 'owner1@test.local', uid: 'other-uid', at: Date.now() }));
  });

  it('rejects an index entry for a phone the writer does not own the email of', async () => {
    const db = as('owner-1', { email: 'owner1@test.local' });
    await assertFails(setDoc(doc(db, 'phoneIndex/01000000006'), { e: 'victim@test.local', uid: 'owner-1', at: Date.now() }));
  });

  it('lets the owner update their number, nobody else', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'phoneIndex/01000000007'), { e: 'owner1@test.local', uid: 'owner-1', at: Date.now() });
    });
    await assertSucceeds(updateDoc(doc(as('owner-1', { email: 'owner1@test.local' }), 'phoneIndex/01000000007'), { e: 'owner1@test.local', uid: 'owner-1', at: Date.now() }));
    await assertFails(updateDoc(doc(as('cash-1', { email: 'cash-1@test.local' }), 'phoneIndex/01000000007'), { e: 'cash-1@test.local', uid: 'cash-1', at: Date.now() }));
  });

  it('keeps the index non-listable', async () => {
    const { getDocs, collection } = await import('firebase/firestore');
    await assertFails(getDocs(collection(as('owner-1'), 'phoneIndex')));
  });
});

/* ============ أساسيات ============ */
describe('Basics still work', () => {
  it('staff can read their own restaurant', async () => {
    await assertSucceeds(getDoc(doc(as('cash-1'), `restaurants/${RID}`)));
  });
  it('a stranger cannot read the restaurant', async () => {
    await assertFails(getDoc(doc(as('stranger'), `restaurants/${RID}`)));
  });
  it('the admin can read every restaurant', async () => {
    await assertSucceeds(getDoc(doc(admin(), `restaurants/${RID}`)));
    await assertSucceeds(getDoc(doc(admin(), `restaurants/${CLINIC}`)));
  });
  it('an unverified admin email gets nothing extra', async () => {
    await assertFails(getDoc(doc(env.authenticatedContext('x', { email: 'ah890364@gmail.com', email_verified: false }).firestore(), `restaurants/${RID}`)));
  });
  it('a new owner can still sign up with a trial', async () => {
    const db = as('new-user');
    await assertSucceeds(setDoc(doc(db, 'restaurants/FRS-NEW1'), {
      code: 'FRS-NEW1', ownerUid: 'new-user', product: 'restaurant', ownerPhone: '01000000009',
      cats: [], menu: [], tables: [], settings: {},
      sub: { plan: 'trial', planLabel: 'تجربة', status: 'active', start: Date.now(), end: Date.now() + 10 * DAY, trial: true, payCount: 0, by: 'trial' }
    }));
  });
  it('a trial longer than 31 days is rejected', async () => {
    const db = as('new-user');
    await assertFails(setDoc(doc(db, 'restaurants/FRS-NEW2'), {
      code: 'FRS-NEW2', ownerUid: 'new-user', product: 'restaurant', ownerPhone: '01000000009',
      cats: [], menu: [], tables: [], settings: {},
      sub: { plan: 'trial', planLabel: 'تجربة', status: 'active', start: Date.now(), end: Date.now() + 60 * DAY, trial: true, payCount: 0, by: 'trial' }
    }));
  });
  it('public menu stays readable by code only', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), `publicMenu/${RID}`), { name: 'مطعم' }); });
    await assertSucceeds(getDoc(doc(anon(), `publicMenu/${RID}`)));
  });
});
