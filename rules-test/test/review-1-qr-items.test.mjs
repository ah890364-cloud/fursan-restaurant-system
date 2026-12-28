/* بند ١: طلب QR فيه عناصر بايظة — القواعد ترفض، والشاشة ماتقعش */
import assert from 'assert';
import { readFileSync } from 'fs';
import { boot, assertFails, RID } from './harness.mjs';
import { doc, setDoc } from 'firebase/firestore';

let h;
before(async () => { h = await boot(); });
beforeEach(async () => { await h.reset(); });
after(async () => { await h.env.cleanup(); });

describe('١) عناصر طلب QR', () => {
  it('القواعد بترفض items: [null]', async () => {
    const db = h.anon();
    await assertFails(setDoc(doc(db, `restaurants/${RID}/orders/qrnull`), {
      tableId: 't1', type: 'dine', status: 'new', createdAt: Date.now(), sentAt: Date.now(),
      items: [null], note: '', customer: { name: 'أحمد', phone: '01000000000', address: '' },
      source: 'qr', rid: RID
    }));
  });

  it('priceQrOrder بتتجاهل null والنصوص والمصفوفات ومابتقعش', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const start = html.indexOf('function priceQrOrder(');
    assert(start >= 0, 'مش لاقي priceQrOrder');
    let depth = 0, end = start;
    for (let j = html.indexOf('{', start); j < html.length; j++) {
      if (html[j] === '{') depth++;
      else if (html[j] === '}') { depth--; if (!depth) { end = j + 1; break; } }
    }
    const fn = new Function('db', html.slice(start, end) + '\nreturn priceQrOrder;')({
      menu: [{ id: 'm1', name: 'برجر', price: 100 }, { id: 'm2', name: 'بيبسي', price: 15 }]
    });
    const o = { items: [null, { id: 'm1', qty: 2 }, 'خربان', [1, 2], { id: 'm2', qty: 1 }], customer: null, note: { a: 1 } };
    assert.doesNotThrow(() => fn(o));
    assert.deepStrictEqual(o.items.map(i => i.id), ['m1', 'm2']);
    assert.deepStrictEqual(o.items.map(i => i.price), [100, 15]);
    assert.deepStrictEqual(o.customer, { name: '', phone: '', address: '' });
    const bad = { items: [null, null] };
    fn(bad);
    assert.deepStrictEqual(bad.items, []);
  });

  it('السعر من المنيو مش من الطلب، والكمية ١..٩٩', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const start = html.indexOf('function priceQrOrder(');
    let depth = 0, end = start;
    for (let j = html.indexOf('{', start); j < html.length; j++) {
      if (html[j] === '{') depth++;
      else if (html[j] === '}') { depth--; if (!depth) { end = j + 1; break; } }
    }
    const fn = new Function('db', html.slice(start, end) + '\nreturn priceQrOrder;')({ menu: [{ id: 'm1', name: 'برجر', price: 100 }] });
    const o = { items: [{ id: 'm1', qty: 9999, price: 1 }, { id: 'zz', qty: -5 }] };
    fn(o);
    assert.strictEqual(o.items[0].price, 100);
    assert.strictEqual(o.items[0].qty, 99);
    assert.strictEqual(o.items[1].qty, 1);
    assert.strictEqual(o.items[1].price, 0);
  });
});
