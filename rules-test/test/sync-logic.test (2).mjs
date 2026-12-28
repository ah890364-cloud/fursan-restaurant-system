/* قرارات المزامنة نفسها — بتتاخد من index.html مباشرة (مفيش نسخة تانية) */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const raw = html.split('/* === SYNC-LOGIC-START ===')[1].split('/* === SYNC-LOGIC-END === */')[0];
const block = raw.split('*/').slice(1).join('*/');
const L = new Function(block + '; return {syncPushList, syncDeleteList, syncKeep, syncSeed, syncMergeTomb};')();

const order = (id) => ({ id, createdAt: 1, items: [] });

describe('sync-logic: السجل المحذوف مايرجعش', () => {
  it('جهاز بنسخة قديمة مايرفعش سجل عليه شاهد حذف', () => {
    const cur = { 'o-1': 'v1', 'o-2': 'v1' };
    const last = {};                       // الجهاز ده لسه ماشافش السيرفر
    const tomb = { 'o-1': 123 };
    assert.deepEqual(L.syncPushList(cur, last, tomb), ['o-2']);
  });

  it('جهاز كان أوفلاين وقت الحذف بيفقد السجل بعد الاتصال', () => {
    const serverList = [order('o-2')];     // السيرفر مافيهوش o-1
    const tomb = L.syncMergeTomb({}, ['o-1'], 999);
    assert.deepEqual(L.syncKeep(serverList, tomb).map(o => o.id), ['o-2']);
    /* وبعدها مايقدرش يرفعه: الشاهد بيمنع الرفع */
    assert.deepEqual(L.syncPushList({ 'o-1': 'v9' }, {}, tomb), []);
  });

  it('مسار السيرفر الفاضي مايرفعش المحذوف', () => {
    const local = [order('o-1'), order('o-2')];
    const tomb = { 'o-1': 1 };
    assert.deepEqual(L.syncSeed(local, tomb).map(o => o.id), ['o-2']);
  });

  it('الإنشاء والتعديل العادي لسه بيترفعوا', () => {
    const cur = { 'o-3': 'v1', 'o-4': 'v2' };
    const last = { 'o-3': 'v1', 'o-4': 'v1' };
    assert.deepEqual(L.syncPushList(cur, last, {}), ['o-4']);
  });

  it('اللي اتشال من المحلي بيتحذف من السيرفر', () => {
    assert.deepEqual(L.syncDeleteList({ 'o-1': 'v1' }, { 'o-1': 'v1', 'o-2': 'v1' }), ['o-2']);
  });

  it('دمج الشواهد مابيضيعش الشواهد القديمة', () => {
    const t = L.syncMergeTomb({ 'o-1': 5 }, ['o-2'], 7);
    assert.deepEqual(t, { 'o-1': 5, 'o-2': 7 });
  });

  it('الشاهد مش بيتمسح ولا بيتغير لو وصل تاني', () => {
    const t = L.syncMergeTomb({ 'o-1': 5 }, ['o-1'], 9);
    assert.equal(t['o-1'], 5);
  });
});
