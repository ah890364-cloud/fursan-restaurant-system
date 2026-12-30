const BASE = process.env.EMU || 'http://127.0.0.1:8089';
const PROJ = process.env.PROJ || 'demo-ml';
const DOCS = `${BASE}/v1/projects/${PROJ}/databases/(default)/documents`;
const MODE = process.argv[2] || 'base';
const CAP = Number(process.env.CAP || 20);

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const jwt = (c) => `${b64u({alg:'none',typ:'JWT'})}.${b64u({iat:1700000000,exp:1900000000,...c})}.`;
const ADMIN = { Authorization: 'Bearer owner' };
const asUser = (uid,email) => ({ Authorization: 'Bearer ' + jwt({sub:uid,email,email_verified:true,firebase:{sign_in_provider:'password'}}) });

const S = v => ({stringValue:v});
const I = v => ({integerValue:String(v)});
const D = v => ({doubleValue:v});
const A = vals => ({arrayValue:{values:vals}});
const M = o => ({mapValue:{fields:o}});

async function req(method, path, body, headers={}) {
  const r = await fetch(`${DOCS}${path}`, {method, headers:{'Content-Type':'application/json',...headers}, body: body?JSON.stringify(body):undefined});
  let j=null; try{j=await r.json();}catch{}
  return {status:r.status, body:j};
}
const results=[];
const t=(name,got,expect)=>{const ok=got===expect;results.push({ok,name,got,expect});console.log((ok?'PASS':'FAIL'),name,'->',got,'(want',expect+')');};

const now = Date.now();
const item = (name,price,qty) => M({name:S(name),price:D(price),qty:I(qty)});
const items = arr => A(arr.map(([n,p,q])=>item(n,p,q)));
const moneyOf = (o) => ({
  discount:o.discount, paid:o.paid, total:o.total, subtotal:o.subtotal,
  items:o.items, status:o.status, method:o.method,
});
const moneyOfNoStatus = (o) => ({
  discount:o.discount, paid:o.paid, total:o.total, subtotal:o.subtotal, items:o.items,
});
const logEntry = (o) => ({at:I(o.at??now), by:S(o.by??'u1'), byName:S(o.byName??'أحمد'), action:S(o.action??'edit'),
  before:M(o.before??{}), after:M(o.after??{})});

const baseInv = (over={}) => {
  const d = { kind:S('invoice'), code:S('IV-'+Math.random().toString(36).slice(2,7)), rid:S('rt1'),
    patientName:S('مريض'), date:S('2026-12-30'), items:items([['كشف',100,1]]),
    subtotal:I(100), discount:I(0), total:I(100), paid:I(0), method:S('cash'), status:S('unpaid'),
    createdAt:I(now) };
  return Object.assign(d, over);
};

async function seed(){
  await req('PATCH','/restaurants/rt1',{fields:{
    code:S('rt1'), ownerUid:S('u1'), product:S('clinic'), cats:M({}), menu:M({}), tables:M({}), settings:M({}),
    ownerPhone:S('201000000001'),
    sub:M({plan:S('trial'),status:S('active'),start:I(now),end:I(now+20*86400000),trial:{booleanValue:true}}),
    usage:M({orders:I(0),cap:I(1000)}),
  }},ADMIN);
  await req('PATCH','/members/u1',{fields:{uid:S('u1'),rid:S('rt1'),role:S('owner'),name:S('أحمد'),email:S('owner@test.com')}},ADMIN);
  await req('PATCH','/allowedUsers/u1',{fields:{at:I(now)}},ADMIN);
  await req('PATCH','/members/u2',{fields:{uid:S('u2'),rid:S('rt1'),role:S('cashier'),name:S('سارة'),email:S('cash@test.com')}},ADMIN);
  await req('PATCH','/allowedUsers/u2',{fields:{at:I(now)}},ADMIN);
}

const U1 = () => asUser('u1','owner@test.com');

// ينشئ فاتورة سليمة (createdBy + سطر إنشاء) ويرجّع 200/403
async function createGood(id, over={}) {
  const d = baseInv(over);
  d.createdBy = M({uid:S('u1'),name:S('أحمد'),at:I(now)});
  d.moneyLog = A([M(logEntry({action:'create', before:{}, after:moneyOf(d)}))]);
  return (await req('POST',`/restaurants/rt1/orders?documentId=${id}`,{fields:d},U1())).status;
}
// يعدّل فاتورة: يبعت المستند كامل بالسجل الجديد
async function update(id, beforeDoc, patch, entryOver={}) {
  const after = Object.assign({}, beforeDoc, patch);
  const entry = logEntry(Object.assign({action:'edit', before:moneyOf(beforeDoc), after:moneyOf(after)}, entryOver));
  const body = Object.assign({}, after, { moneyLog: A([...(beforeDoc._log||[]).map(x=>M(x)), M(entry)]) });
  delete body._log;
  const fields = {};
  for (const k of Object.keys(body)) fields[k] = body[k];
  return (await req('PATCH',`/restaurants/rt1/orders/${id}`,{fields},U1())).status;
}
// نسخة JS من مستند أنشأناه (عشان نبني before/after)
async function fresh(id) {
  const st = await createGood(id);
  if (st !== 200) throw new Error('fresh create failed '+id+' '+st);
  const d = docOf({createdBy:M({uid:S('u1'),name:S('أحمد'),at:I(now)})});
  d._log = [logEntry({action:'create', before:{}, after:moneyOf(d)})];
  return d;
}
function docOf(over={}) { return Object.assign({kind:S('invoice'),rid:S('rt1'),items:items([['كشف',100,1]]),subtotal:I(100),discount:I(0),total:I(100),paid:I(0),method:S('cash'),status:S('unpaid'),createdAt:I(now)},over); }

(async()=>{
  await seed();
  console.log('== MODE:', MODE);

  // A) إنشاء فاتورة زي ما الواجهة الحقيقية بتعمل بالظبط (بدون moneyLog ولا createdBy)
  const A1 = baseInv({});
  const a = await req('POST','/restaurants/rt1/orders?documentId=invA',{fields:A1},U1());
  t('A) إنشاء فاتورة زي الواجهة (بدون moneyLog/createdBy)', a.status, 403);

  // B) إنشاء سليم
  t('B) إنشاء فاتورة سليمة (createdBy + سطر إنشاء)', await createGood('invB'), 200);

  const dC = await fresh('invC');
  const dD = await fresh('invD');
  const dE = await fresh('invE');
  const dE2 = await fresh('invF');
  const dI = await fresh('invI');
  const dJ = await fresh('invJ');
  const dK = await fresh('invK');
  const dL = await fresh('invL');

  // C) تعديل: ٣ بنود والبند اللي في النص سعره -5
  const cAfter = {items:items([['كشف',100,1],['بند سالب',-5,1],['تحليل',50,1]]),subtotal:I(145),total:I(145)};
  t('C) تعديل: البند الأوسط سعره -5', await update('invC', dC, cAfter), 200);

  // D) تعديل: تفريغ الفاتورة (items = [])
  t('D) تعديل: تفريغ الفاتورة (items=[])', await update('invD', dD, {items:A([]),subtotal:I(0),total:I(0)}), MODE==='fixed'?403:200);

  // E) تعديل: status → paid بدون تسجيل status/method في السجل
  const eAfter = {status:S('paid'), paid:I(100)};
  const eEntry = {before: moneyOfNoStatus(dE), after: moneyOfNoStatus(Object.assign({},dE,eAfter))};
  t('E) تعديل status/paid وسطر السجل من غير status/method', await update('invE', dE, eAfter, eEntry), MODE==='fixed'?403:200);

  // E2) نفس التعديل لكن السجل فيه status/method
  t('E2) نفس التعديل والسجل فيه status/method', await update('invF', dE2, eAfter), 200);

  // G) إنشاء بسطر سجل مزوّر (by = حساب تاني، action=edit، before مليان)
  const g = baseInv({});
  g.createdBy = M({uid:S('u1'),name:S('أحمد'),at:I(now)});
  g.moneyLog = A([M(logEntry({action:'edit', by:'u2', byName:'سارة', before:moneyOf(baseInv({paid:I(50)}))}))]);
  t('G) إنشاء بسطر سجل مزوّر', (await req('POST','/restaurants/rt1/orders?documentId=invG',{fields:g},U1())).status, MODE==='fixed'?403:200);

  // H) إنشاء بسطرين سجل
  const h = baseInv({});
  h.createdBy = M({uid:S('u1'),name:S('أحمد'),at:I(now)});
  h.moneyLog = A([M(logEntry({action:'create',before:{},after:moneyOf(h)})), M(logEntry({action:'edit'}))]);
  t('H) إنشاء بسطرين سجل', (await req('POST','/restaurants/rt1/orders?documentId=invH',{fields:h},U1())).status, 403);

  // I) تعديل سليم: ٣ بنود كلها موجبة
  const iAfter = {items:items([['كشف',100,1],['تحليل',50,1],['أشعة',30,2]]),subtotal:I(210),total:I(210)};
  t('I) تعديل سليم ٣ بنود موجبة', await update('invI', dI, iAfter), 200);

  // J) ٣١ بند
  const big = Array.from({length:31},(_,k)=>['بند '+(k+1),10,1]);
  t('J) فاتورة ٣١ بند', await update('invJ', dJ, {items:items(big),subtotal:I(310),total:I(310)}), 200);

  // K) تعديل وساعة الجهاز متأخرة ٣٠ دقيقة
  t('K) سطر السجل وقته متأخر ٣٠ دقيقة', await update('invK', dK, {discount:I(10),total:I(90)}, {at: now-30*60000}), MODE==='fixed'?200:403);

  // L) تعديل وساعة الجهاز متأخرة ٣ ساعات
  t('L) سطر السجل وقته متأخر ٣ ساعات', await update('invL', dL, {discount:I(5),total:I(95)}, {at: now-3*3600000}), 403);

  // M) ٢٠ بند (سقف الإصلاح) / N) ٢١ بند
  const dM = await fresh('invM');
  const dN = await fresh('invN');
  const twenty = Array.from({length:CAP},(_,k)=>['بند '+(k+1),10,1]);
  t('M) '+CAP+' بند كلهم سليمين', await update('invM', dM, {items:items(twenty),subtotal:I(200),total:I(200)}), 200);
  const twentyOne = Array.from({length:CAP+1},(_,k)=>['بند '+(k+1),10,1]);
  t('N) '+(CAP+1)+' بند', await update('invN', dN, {items:items(twentyOne),subtotal:I(210),total:I(210)}), 200);

  const fails = results.filter(r=>!r.ok);
  console.log('\nSUMMARY', results.length-fails.length, 'pass /', fails.length, 'fail');
  process.exit(0);
})().catch(e=>{console.error('FATAL',e);process.exit(1);});
