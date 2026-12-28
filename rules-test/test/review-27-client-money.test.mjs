/* دفعة ١٩: العميل — نسخة محلية للموافقات (#٥)، شريط الشواهد (#١٠)، سقف سطر الموظف (#٨)،
   وتسوية الوردية (#٣). الدوال الحقيقية من index.html بالحرف. */
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import assert from 'assert/strict';
import { launch } from './cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', '..', 'index.html'), 'utf8');

function extract(name){
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start > 0, 'مش لاقي ' + name);
  let d = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++){
    if (src[j] === '{') d++;
    else if (src[j] === '}'){ d--; if (d === 0) return src.slice(start, j + 1); }
  }
  throw new Error('unbalanced ' + name);
}
const NAMES = ['aprOf','discOf','voidsOf','voidQtyFor','voidAmountOf','orderTotal','orderType',
  'shiftRecon','tombSyncFailed','tombSyncOk','staffCanAdd','dayKey'];
const consts = (src.match(/^const STAFF_MAX_ITEMS = .*$/m) || [''])[0];
assert.ok(consts, 'مش لاقي STAFF_MAX_ITEMS');
const fns = consts + '\n' + NAMES.map(extract).join('\n');

const page = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"></head><body>
<div class="tomb-bar" id="tombBar"></div><div id="toast"></div>
<script>
function $(s){ return document.querySelector(s); }
function esc(v){ return String(v==null?'':v); }
function money(n){ return n + ' ج'; }
var lastToast=''; function toast(t){ lastToast=t; }
var cloud = { apr: {}, tombBroken: false };
var db = { settings: { service: 0 }, orders: [] };
var currentUser = { uid: 'cash-1' };
__FNS__
</script></body></html>`;

const HARNESS = join(here, '..', '..', 'rules-test', '.harness-money.html');
writeFileSync(HARNESS, page.replace('__FNS__', fns), 'utf8');
const URL_H = 'file://' + HARNESS;

let br;
before(async () => { br = await launch(); await br.goto(URL_H); });
after(async () => { if (br) await br.close(); });

describe('#٥ الموافقات محفوظة محليًا (الفاتورة أوفلاين)', () => {
  it('موجب: snapshot فاضي + نسخة محلية معتمدة → الخصم بيتطبق', async () => {
    const r = await br.evaluate(`(function(){
      db.settings.service = 0;
      var o = { id:'o1', items:[{price:100,qty:2}], total:200 };
      cloud.apr = {};
      db.aprSnap = { o1: { id:'o1', kind:'discount', amount:50, status:'approved' } };
      var t = orderTotal(o);
      return { disc: t.disc, total: t.total, apr: !!aprOf(o) };
    })()`);
    assert.equal(r.apr, true);
    assert.equal(r.disc, 50);
    assert.equal(r.total, 150);
  });

  it('سالب: مفيش نسخة محلية → السعر الكامل (ومفيش خصم وهمي)', async () => {
    const r = await br.evaluate(`(function(){
      var o = { id:'o2', items:[{price:100,qty:2}], total:200 };
      cloud.apr = {}; db.aprSnap = {};
      var t = orderTotal(o);
      return { disc: t.disc, total: t.total, apr: aprOf(o) };
    })()`);
    assert.equal(r.apr, null);
    assert.equal(r.disc, 0);
    assert.equal(r.total, 200);
  });

  it('سالب: الموافقة المرفوضة في النسخة المحلية مش بتتطبق', async () => {
    const r = await br.evaluate(`(function(){
      var o = { id:'o3', items:[{price:100,qty:1}], total:100 };
      cloud.apr = {}; db.aprSnap = { o3: { id:'o3', kind:'discount', amount:50, status:'rejected' } };
      return { disc: orderTotal(o).disc, apr: aprOf(o) };
    })()`);
    assert.equal(r.apr, null);
    assert.equal(r.disc, 0);
  });
});

describe('#١٠ فشل سحب الشواهد', () => {
  it('موجب: الفشل بيرفع علم وبيظهر شريط', async () => {
    const r = await br.evaluate(`(function(){
      tombSyncFailed(new Error('denied'));
      var el = document.getElementById('tombBar');
      return { broken: cloud.tombBroken, cls: el.className, txt: el.textContent };
    })()`);
    assert.equal(r.broken, true);
    assert.match(r.cls, /on/);
    assert.ok(r.txt.length > 10);
  });

  it('سالب: الرجوع بينضّف العلم والشريط', async () => {
    const r = await br.evaluate(`(function(){
      tombSyncOk();
      var el = document.getElementById('tombBar');
      return { broken: cloud.tombBroken, cls: el.className, txt: el.textContent };
    })()`);
    assert.equal(r.broken, false);
    assert.ok(!/on/.test(r.cls));
    assert.equal(r.txt, '');
  });
});

describe('#٨ سقف سطور طلب الموظف', () => {
  it('موجب: ١٩ سطر يسمح بالتاني', async () => {
    assert.equal(await br.evaluate('staffCanAdd(19)'), true);
  });
  it('سالب: ٢٠ سطر يمنع الـ٢١', async () => {
    assert.equal(await br.evaluate('staffCanAdd(20)'), false);
  });
});

describe('#٣ تسوية الوردية', () => {
  it('موجب: كاشير حصّل أقل من المستحق → فرق سالب', async () => {
    const r = await br.evaluate(`(function(){
      var today = dayKey(Date.now());
      db.orders = [
        { id:'a', status:'paid', paid:100, paidById:'c1', paidBy:'محمود', paidAt: Date.now(), items:[{price:250,qty:2}] },
        { id:'b', status:'paid', paid:500, paidById:'c1', paidBy:'محمود', paidAt: Date.now(), items:[{price:250,qty:2}] }
      ];
      return shiftRecon(today)[0];
    })()`);
    assert.equal(r.orders, 2);
    assert.equal(r.due, 1000);
    assert.equal(r.collected, 600);
    assert.equal(r.gap, -400);
  });

  it('سالب: محصّل مطابق → فرق صفر', async () => {
    const r = await br.evaluate(`(function(){
      var today = dayKey(Date.now());
      db.orders = [{ id:'c', status:'paid', paid:500, paidById:'c1', paidBy:'محمود', paidAt: Date.now(), items:[{price:250,qty:2}] }];
      return shiftRecon(today)[0];
    })()`);
    assert.equal(r.gap, 0);
  });
});
