const BASE = process.env.EMU || 'http://127.0.0.1:8120';
const PROJ = process.env.PROJ || 'demo-b1';
const DOCS = `${BASE}/v1/projects/${PROJ}/databases/(default)/documents`;
const MODE = process.argv[2] || 'base';

const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64').replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const jwt = (c) => `${b64u({alg:'none',typ:'JWT'})}.${b64u({iat:1700000000,exp:1900000000,...c})}.`;
const ADMIN = { Authorization: 'Bearer owner' };
const asUser = (uid,email) => ({ Authorization: 'Bearer ' + jwt({sub:uid,email,email_verified:true,firebase:{sign_in_provider:'password'}}) });

const S = v => ({stringValue:v});
const I = v => ({integerValue:String(v)});
const B = v => ({booleanValue:v});
const M = o => ({mapValue:{fields:o}});
const A = v => ({arrayValue:{values:v}});

async function req(method, path, body, headers={}) {
  const r = await fetch(`${DOCS}${path}`, {method, headers:{'Content-Type':'application/json',...headers}, body: body?JSON.stringify(body):undefined});
  let j=null; try{j=await r.json();}catch{}
  return {status:r.status, body:j};
}
const docName = (p) => `projects/${PROJ}/databases/(default)/documents/${p}`;
const upd = (p, fields, opts={}) => Object.assign({update:{name:docName(p), fields}}, opts);
async function commit(writes, headers) {
  const r = await fetch(`${DOCS}:commit`, {method:'POST', headers:{'Content-Type':'application/json',...headers}, body:JSON.stringify({writes})});
  let j=null; try{j=await r.json();}catch{}
  return {status:r.status, body:j};
}
const results=[];
const t=(name,got,expect)=>{const ok=got===expect;results.push({ok,name,got,expect});console.log((ok?'PASS':'FAIL'),name,'->',got,'(want',expect+')');};
const now = Date.now();

async function seed(){
  const sub = M({plan:S('trial'),status:S('active'),start:I(now),end:I(now+20*86400000),trial:B(true)});
  await req('PATCH','/restaurants/rt1',{fields:{code:S('rt1'),ownerUid:S('u1'),product:S('restaurant'),ownerPhone:S('201000000001'),
    cats:M({}),menu:M({}),tables:M({}),settings:M({name:S('مطعم')}),sub,usage:M({orders:I(0),cap:I(75)})}},ADMIN);
  await req('PATCH','/restaurants/rt2',{fields:{code:S('rt2'),product:S('restaurant'),
    cats:M({}),menu:M({}),tables:M({}),settings:M({name:S('قديم')}),sub,usage:M({orders:I(0),cap:I(75)})}},ADMIN);
  const members = {u1:'owner',u2:'manager',u3:'kitchen',u4:'cashier'};
  for (const [uid,role] of Object.entries(members)) {
    await req('PATCH',`/members/${uid}`,{fields:{uid:S(uid),rid:S('rt1'),role:S(role),name:S(uid),email:S(uid+'@test.com')}},ADMIN);
    await req('PATCH',`/allowedUsers/${uid}`,{fields:{at:I(now)}},ADMIN);
  }
  for (const uid of ['u5','u6','u7']) await req('PATCH',`/allowedUsers/${uid}`,{fields:{at:I(now)}},ADMIN);
  await req('PATCH','/invites/tok1',{fields:{rid:S('rt1'),role:S('cashier'),email:S('w@test.com'),used:B(false)}},ADMIN);
  await req('PATCH','/invites/tok3',{fields:{rid:S('rt1'),role:S('cashier'),email:S('v@test.com'),used:B(false)}},ADMIN);
}

(async()=>{
  await seed();
  console.log('== MODE:', MODE);

  // أ) المدير بيستولي على الحساب
  const a1 = await req('PATCH','/restaurants/rt1?updateMask.fieldPaths=ownerUid',{fields:{ownerUid:S('u2')}}, asUser('u2','u2@test.com'));
  t('أ) المدير يغيّر ownerUid', a1.status, MODE==='fixed'?403:200);
  const a2 = await req('PATCH','/restaurants/rt1?updateMask.fieldPaths=settings',{fields:{settings:M({name:S('اسم جديد')})}}, asUser('u2','u2@test.com'));
  t('أ٢) المدير يعدّل settings (شرعي)', a2.status, 200);

  // ب) إعادة استخدام الدعوة
  const memberFields = (uid, tok, email) => ({uid:S(uid),rid:S('rt1'),role:S('cashier'),name:S(uid),email:S(email),inviteId:S(tok)});
  const b1 = await commit([upd('members/u5', memberFields('u5','tok1','w@test.com'), {currentDocument:{exists:false}})],
                          asUser('u5','w@test.com'));
  t('ب١) عضوية جديدة من غير تعليم الدعوة «مستخدمة»', b1.status, MODE==='fixed'?403:200);

  const b2 = await commit([
    upd('members/u6', memberFields('u6','tok3','v@test.com'), {currentDocument:{exists:false}}),
    upd('invites/tok3', {used:B(true), usedBy:S('u6'), usedAt:I(now)}, {updateMask:{fieldPaths:['used','usedBy','usedAt']}}),
  ], asUser('u6','v@test.com'));
  t('ب٢) عضوية + تعليم الدعوة في نفس العملية (شرعي)', b2.status, 200);

  const b3 = await commit([
    upd('members/u7', memberFields('u7','tok3','v@test.com'), {currentDocument:{exists:false}}),
    upd('invites/tok3', {used:B(true), usedBy:S('u7'), usedAt:I(now)}, {updateMask:{fieldPaths:['used','usedBy','usedAt']}}),
  ], asUser('u7','v@test.com'));
  t('ب٣) إعادة استخدام دعوة مستخدمة', b3.status, 403);

  // ج) سقف التجربة والعدّاد
  const orderFields = (id) => ({kind:S('order'),source:S('cashier'),status:S('new'),items:A([]),createdAt:I(now),rid:S('rt1')});
  const c1 = await commit([upd(`restaurants/rt1/orders/o1`, orderFields('o1'), {currentDocument:{exists:false}})],
                          asUser('u4','u4@test.com'));
  t('ج١) أوردر من غير زيادة العدّاد', c1.status, MODE==='fixed'?403:200);

  const c2 = await commit([
    upd('restaurants/rt1/orders/o2', orderFields('o2'), {currentDocument:{exists:false}}),
    upd('restaurants/rt1', {usage:M({orders:I(1),cap:I(75)})}, {updateMask:{fieldPaths:['usage']}}),
  ], asUser('u4','u4@test.com'));
  t('ج٢) أوردر + زيادة العدّاد في نفس العملية (شرعي)', c2.status, 200);

  // د) publicMenu
  const pmFields = {cats:A([]),menu:A([]),tables:A([]),settings:M({name:S('منيو')}),updatedAt:I(now)};
  const d1 = await req('PATCH','/publicMenu/rt1',{fields:pmFields}, asUser('u3','u3@test.com'));
  t('د١) كتابة publicMenu من حساب مطبخ', d1.status, MODE==='fixed'?403:200);
  const d2 = await req('PATCH','/publicMenu/rt1',{fields:pmFields}, asUser('u1','u1@test.com'));
  t('د٢) كتابة publicMenu من المالك (شرعي)', d2.status, 200);

  // هـ) المطالبة بمطعم ملوش ownerUid
  const e1 = await req('PATCH','/restaurants/rt2?updateMask.fieldPaths=ownerUid',{fields:{ownerUid:S('u3')}}, asUser('u3','u3@test.com'));
  t('هـ) المطالبة بمطعم ملوش ownerUid', e1.status, MODE==='fixed'?403:200);

  // و) طلب QR بأسعار مزيفة
  const ANON = { Authorization: 'Bearer ' + jwt({sub:'anon1',firebase:{sign_in_provider:'anonymous'}}) };
  const qrFields = (extra={}) => Object.assign({source:S('qr'),status:S('new'),rid:S('rt1'),type:S('dine'),
    items:A([M({id:S('m1'),name:S('صنف'),price:I(1),qty:I(1)})]),
    customer:M({name:S('زائر'),phone:S('201000000009'),address:S('')}),note:S(''),createdAt:I(now)}, extra);
  const w1 = await req('POST','/restaurants/rt1/orders?documentId=qr1',{fields:qrFields()}, ANON);
  t('و١) طلب QR بسعر مزيف (1 جنيه بدل سعر المنيو)', w1.status, 200);
  const w2 = await req('POST','/restaurants/rt1/orders?documentId=qr2',{fields:qrFields({code:S('X-1')})}, ANON);
  t('و٢) طلب QR فيه رقم فاتورة من الزائر (عشان يهرب من إعادة التسعير)', w2.status, 403);

  const fails = results.filter(r=>!r.ok);
  console.log('\nSUMMARY', results.length-fails.length, 'pass /', fails.length, 'fail');
  process.exit(0);
})().catch(e=>{console.error('FATAL',e);process.exit(1);});
