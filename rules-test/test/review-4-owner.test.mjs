/* بند ٤: صاحب المطعم/العيادة محمي من المدير */
import { boot, assertFails, assertSucceeds } from './harness.mjs';
import { doc, updateDoc, deleteDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

describe('٤) حماية صاحب الحساب', () => {
  it('المدير مايمسحش صاحب المطعم', async () => {
    await assertFails(deleteDoc(doc(h.as('mgr-1'), 'members/owner-1')));
  });

  it('المدير ماينزّلش دور صاحب المطعم', async () => {
    await assertFails(updateDoc(doc(h.as('mgr-1'), 'members/owner-1'), { role: 'cashier' }));
    await assertFails(updateDoc(doc(h.as('mgr-1'), 'members/owner-1'), { role: 'manager' }));
  });

  it('المدير لسه بيدير باقي الفريق', async () => {
    await assertSucceeds(updateDoc(doc(h.as('mgr-1'), 'members/cash-1'), { role: 'waiter' }));
    await assertSucceeds(deleteDoc(doc(h.as('mgr-1'), 'members/wait-1')));
  });

  it('صاحب المطعم نفسه يقدر يمسح عامل', async () => {
    await assertSucceeds(deleteDoc(doc(h.as('owner-1'), 'members/kitchen-1')));
  });

  it('المدير مايقدرش يرقّي حد لـ owner', async () => {
    await assertFails(updateDoc(doc(h.as('mgr-1'), 'members/cash-1'), { role: 'owner' }));
  });
});
