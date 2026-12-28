/* دفعة ١٧: شاشة الموافقات محتاجة نت — تست سلوكي حقيقي في متصفح بشبكة مقطوعة فعلًا */
import { readFileSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import assert from 'assert/strict';
import { launch } from './cdp.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '..', '..', 'index.html');
const src = readFileSync(SRC, 'utf8');

/* بناخد الدوال الحقيقية من index.html بالحرف — مفيش نسخة تانية من الكود */
function extract(name){
  const start = src.indexOf('function ' + name + '(');
  assert.ok(start > 0, 'مش لاقي الدالة ' + name);
  let d = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++){
    if (src[j] === '{') d++;
    else if (src[j] === '}'){ d--; if (d === 0) return src.slice(start, j + 1); }
  }
  throw new Error('unbalanced ' + name);
}
function extractBlock(startMark, endMark){
  const a = src.indexOf(startMark), b = src.indexOf(endMark);
  assert.ok(a > 0 && b > a, 'مش لاقي البلوك ' + startMark);
  return src.slice(a + startMark.length, b);
}

const fns = ['setSync', 'pendingApprovals', 'renderApprovals', 'decideApproval'].map(extract).join('\n');
const listeners = extractBlock('net-listeners:start ==== */', '/* ==== net-listeners:end');

const page = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>approvals</title>
<style>.empty{padding:20px;font-family:sans-serif}.card{border:1px solid #ddd;padding:8px;margin:6px}</style></head>
<body><div id="aprWrap"></div><div id="toastBox"></div><div id="syncChip"></div>
<script>
var writes = 0, lastWrite = null, lastToast = '';
function $(s){ return document.querySelector(s); }
function esc(v){ return String(v==null?'':v).replace(/[&<>"']/g,function(c){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]);}); }
function money(n){ return (Math.round(Number(n)||0)) + ' ج'; }
function toast(t){ lastToast = t; }
function showModal(){} function closeModal(){}
function isManagerRole(){ return true; }
var state = { view: 'approvals' };
var session = { role: 'manager', name: 'مدير' };
var currentUser = { uid: 'mgr-1' };
var db = { orders: [
  { id: 'qr8f2k1', code: 1042, items: [{ id:'m1', name:'برجر', price:120, qty:2 }] }
] };
var cloud = { online: false, code: 'FRS-TEST', apr: {
  'qr8f2k1': { id:'qr8f2k1', orderId:'qr8f2k1', kind:'discount', amount:60, status:'pending', at: Date.now()-60000, by:'كاشير' }
}, fs: null };
var M = { doc: function(){ return { path: arguments[arguments.length-1] }; },
  updateDoc: function(ref, patch){ writes++; lastWrite = { id: ref.path, patch: patch }; return Promise.resolve(); } };
cloud.fs = { mod: M, db: {} };
__FNS__
__LISTENERS__
</script></body></html>`;

const HARNESS = join(here, '..', '..', 'rules-test', '.harness-offline.html');
writeFileSync(HARNESS, page.replace('__FNS__', fns).replace('__LISTENERS__', listeners), 'utf8');
const URL_H = 'file://' + HARNESS;

let br;
before(async () => { br = await launch(); await br.goto(URL_H); });
after(async () => { if (br) await br.close(); });

describe('القاعدة ٢: شاشة الموافقات محتاجة نت', () => {
  it('موجب: النت مقطوع فعلًا → رسالة «محتاجة إنترنت»، مفيش أزرار، ومفيش كتابة', async () => {
    await br.offline(true);
    const r = await br.evaluate(`(function(){
      renderApprovals();
      var w = document.getElementById('aprWrap');
      return { online: navigator.onLine, cloudOnline: cloud.online,
               txt: w.innerText, buttons: w.querySelectorAll('button').length, writes: writes };
    })()`);
    assert.equal(r.online, false, 'المتصفح لسه شايف نفسه متصل');
    assert.equal(r.cloudOnline, false, 'cloud.online مااتظبطش على الأوفلاين من حدث المتصفح');
    assert.match(r.txt, /محتاجة إنترنت/);
    assert.equal(r.buttons, 0, 'فيه أزرار موافقة معروضة أوفلاين');
    assert.equal(r.writes, 0, 'حصلت كتابة والنت مقطوع');
  });

  it('موجب: محاولة الاعتماد أوفلاين مابتكتبش', async () => {
    const r = await br.evaluate(`(function(){
      decideApproval('qr8f2k1', 'approved');
      return { writes: writes, toast: lastToast, status: cloud.apr['qr8f2k1'].status };
    })()`);
    assert.equal(r.writes, 0, 'الاعتماد كتب والنت مقطوع');
    assert.equal(r.status, 'pending');
    assert.match(r.toast, /محتاجة اتصال/);
  });

  it('سالب: النت رجع → الرسالة مش بتظهر والقائمة وأزرارها ظاهرة', async () => {
    await br.offline(false);
    const r = await br.evaluate(`(function(){
      setSync('online'); /* نفس اللي بيعمله الـsnapshot لما بيوصل */
      renderApprovals();
      var w = document.getElementById('aprWrap');
      return { online: navigator.onLine, cloudOnline: cloud.online, txt: w.innerText,
               buttons: w.querySelectorAll('button').length, writes: writes };
    })()`);
    assert.equal(r.online, true);
    assert.equal(r.cloudOnline, true);
    assert.ok(!/محتاجة إنترنت/.test(r.txt), 'الرسالة ظاهرة والنت شغال');
    assert.ok(r.buttons >= 2, 'أزرار الموافقة/الرفض مش ظاهرة');
    assert.equal(r.writes, 0);
  });

  it('سالب: الاعتماد والنت شغال بيكتب مرة واحدة ويقفل الموافقة', async () => {
    const r = await br.evaluate(`(async function(){
      decideApproval('qr8f2k1', 'approved');
      await new Promise(function(done){ setTimeout(done, 80); });
      return { writes: writes, write: lastWrite, toast: lastToast, status: cloud.apr['qr8f2k1'].status };
    })()`);
    assert.equal(r.writes, 1);
    assert.equal(r.write.id, 'qr8f2k1');
    assert.equal(r.write.patch.status, 'approved');
    assert.equal(r.write.patch.by, 'mgr-1');
    assert.match(r.toast, /تمت الموافقة/);
  });

  it('سالب: القطع بعد ما كان متصل بيرجّع الشاشة للرسالة (مش قائمة قديمة)', async () => {
    await br.offline(true);
    const r = await br.evaluate(`(function(){
      var w = document.getElementById('aprWrap');
      return { cloudOnline: cloud.online, txt: w.innerText, buttons: w.querySelectorAll('button').length };
    })()`);
    assert.equal(r.cloudOnline, false);
    assert.match(r.txt, /محتاجة إنترنت/);
    assert.equal(r.buttons, 0);
    await br.offline(false);
  });
});
