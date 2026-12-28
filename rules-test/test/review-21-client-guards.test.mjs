/* دفعة ١٣: حراسات العميل — سقف ٢٠ صنف للزائر، والكود السري ٨ أرقام */
import assert from 'assert';
import { readFileSync } from 'fs';

const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

function extractFn(name) {
  const start = html.indexOf('function ' + name + '(');
  assert(start >= 0, 'مش لاقي ' + name);
  let depth = 0;
  for (let j = html.indexOf('{', start); j < html.length; j++) {
    if (html[j] === '{') depth++;
    else if (html[j] === '}') { depth--; if (!depth) return html.slice(start, j + 1); }
  }
  throw new Error('قوسين مش مقفولين في ' + name);
}
const constOf = (name) => {
  const m = html.match(new RegExp('const ' + name + ' = ([^;]+);'));
  assert(m, 'مش لاقي ' + name);
  return m[1];
};

describe('سقف ٢٠ صنف للزائر', () => {
  const CUST_MAX_ITEMS = Number(constOf('CUST_MAX_ITEMS'));
  const fn = new Function('const CUST_MAX_ITEMS = ' + CUST_MAX_ITEMS + ';\n' + extractFn('custCanAdd') + '\nreturn custCanAdd;')();

  it('السقف ٢٠', () => assert.strictEqual(CUST_MAX_ITEMS, 20));
  it('١٩ صنف يسمح بواحد كمان', () => assert.strictEqual(fn(19), true));
  it('٢٠ صنف يمنع الصنف ٢١', () => assert.strictEqual(fn(20), false));
  it('٢١ ممنوع برضه', () => assert.strictEqual(fn(21), false));

  it('الرسالة العربي موجودة وبتظهر في المنيو', () => {
    assert.ok(html.includes('الأوردر بياخد ٢٠ صنف كحد أقصى'), 'الرسالة');
    assert.ok(/CM\.msg \? `<div class="cust-msg"/.test(html), 'الرسالة بتتعرض في المنيو');
  });

  it('الطلب نفسه مرفوض لو السلة عدّت السقف', () => {
    assert.ok(/if\(CM\.cart\.length > CUST_MAX_ITEMS\)\{ CM\.err = CUST_MAX_MSG/.test(html), 'حراسة الإرسال');
  });

  it('custQty بيستخدم الحراسة قبل الإضافة', () => {
    assert.ok(/if\(!custCanAdd\(CM\.cart\.length\)\)\{ CM\.msg = CUST_MAX_MSG/.test(html), 'حراسة الإضافة');
  });
});

describe('الكود السري ٨ أرقام', () => {
  it('PIN_LEN = 8', () => assert.strictEqual(Number(constOf('PIN_LEN')), 8));
  it('تاريخ القطع ٣١ يناير ٢٠٢٧', () => {
    assert.ok(/new Date\('2027-01-31T23:59:59\+02:00'\)/.test(html), 'تاريخ القطع');
  });
  const looksOldPin = new Function(extractFn('looksOldPin') + '\nreturn looksOldPin;')();
  it('٦ أرقام = كود قديم', () => assert.strictEqual(looksOldPin('123456'), true));
  it('٨ أرقام = كود جديد', () => assert.strictEqual(looksOldPin('12345678'), false));
  it('باسورد مش أرقام = مش كود قديم', () => assert.strictEqual(looksOldPin('abc123!'), false));
  it('الدخول بيمنع الكود القديم بعد القطع', () => {
    assert.ok(/if\(pinExpired\(\) && looksOldPin\(pass\)\)\{/.test(html), 'حراسة الدخول');
  });
  it('فيه تنبيه تحديث للحسابات القديمة', () => {
    assert.ok(html.includes('لازم يبقى ٨ أرقام'), 'التنبيه');
    assert.ok(/if\(looksOldPin\(pass\)\) showPinUpgrade\(\);/.test(html), 'التنبيه بعد الدخول');
  });
  it('شاشات تحديد الكود بقت ٨ أرقام', () => {
    assert.ok(html.includes('كود سري من ٨ أرقام'), 'عنوان الشاشة');
    assert.ok(!html.includes('كود سري من ٦ أرقام'), 'مفيش شاشة ٦');
    assert.ok(!/maxlength="6"[^>]*placeholder="000000"/.test(html), 'مفيش حقل ٦');
  });
});

describe('شيل تاني على أوردر عليه موافقة معتمدة', () => {
  const mk = new Function('cloud', extractFn('aprBusy') + '\nreturn aprBusy;');
  const f = mk({ apr: { 'o-1': { status: 'approved', kind: 'void' } } });

  it('أوردر عليه موافقة معتمدة → مقفول', () => {
    assert.strictEqual(f({ id: 'o-1' }), true);
  });
  it('أوردر عليه طلب لسه pending → مفتوح', () => {
    const g = mk({ apr: { 'o-2': { status: 'pending' } } });
    assert.strictEqual(g({ id: 'o-2' }), false);
  });
  it('أوردر من غير موافقة → مفتوح', () => {
    assert.strictEqual(f({ id: 'o-3' }), false);
  });
  it('الرسالة بتقول للمدير يعمله بنفسه', () => {
    assert.ok(html.includes('لازم المدير يعمله من حسابه'), 'نص الرسالة');
  });
  it('الحراسة موجودة في شاشة الشيل وفي التنفيذ وفي الخصم', () => {
    const n = (html.match(/aprBusy\(o\)/g) || []).length;
    assert.ok(n >= 3, 'عدد الحراسات: ' + n);
  });
});

describe('مصدر واحد للقراءة (voids و removed)', () => {
  const mk = (cloud) => new Function('cloud', extractFn('aprOf') + '\n' + extractFn('discOf') + '\n' + extractFn('removedOf') + '\n' + extractFn('voidsOf') + '\nreturn {voidsOf, removedOf, discOf};')(cloud);

  it('voids من الموافقة المعتمدة الأول', () => {
    const f = mk({ apr: { 'o-1': { status: 'approved', kind: 'void', lines: [{ lineIndex: 0, qty: 2 }] } } });
    assert.deepStrictEqual(f.voidsOf({ id: 'o-1', voids: [{ lineIndex: 0, qty: 9 }] }), [{ lineIndex: 0, qty: 2 }]);
  });

  it('voids من السجل القديم لو مفيش موافقة (الأوفلاين)', () => {
    const f = mk({ apr: {} });
    assert.deepStrictEqual(f.voidsOf({ id: 'o-1', voids: [{ lineIndex: 0, qty: 1 }] }), [{ lineIndex: 0, qty: 1 }]);
  });

  it('موافقة pending مش بتأثر', () => {
    const f = mk({ apr: { 'o-1': { status: 'pending', kind: 'void', lines: [{ lineIndex: 0, qty: 5 }] } } });
    assert.deepStrictEqual(f.voidsOf({ id: 'o-1', voids: [{ lineIndex: 0, qty: 1 }] }), [{ lineIndex: 0, qty: 1 }]);
  });

  it('removed القديمة بتتقري للعرض بس', () => {
    const f = mk({ apr: {} });
    assert.deepStrictEqual(f.removedOf({ removed: [{ name: 'x', qty: 1 }] }), [{ name: 'x', qty: 1 }]);
    assert.deepStrictEqual(f.removedOf({}), []);
    assert.deepStrictEqual(f.removedOf(null), []);
  });

  it('الخصم من الموافقة الأول، وبعدين القديم', () => {
    const f = mk({ apr: { 'o-1': { status: 'approved', kind: 'discount', amount: 40, approvedBy: 'mgr-1' } } });
    assert.strictEqual(f.discOf({ id: 'o-1', discount: { amount: 10 } }).amount, 40);
    const g = mk({ apr: {} });
    assert.strictEqual(g.discOf({ id: 'o-2', discount: { amount: 10 } }).amount, 10);
  });

  it('الطلبات المعلّقة بتتجمّع للشاشة', () => {
    const cloud = { apr: { a: { status: 'pending' }, b: { status: 'approved' }, c: { status: 'pending' } } };
    const fn = new Function('cloud', extractFn('pendingApprovals') + '\nreturn pendingApprovals;')(cloud);
    assert.strictEqual(fn().length, 2);
  });
});
