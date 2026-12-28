/* سائق CDP صغير: بيشغّل Chrome وبيتحكم في الشبكة والـDOM من غير puppeteer */
import { spawn } from 'child_process';
import { readFileSync, existsSync, mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

export async function launch(){
  const dir = mkdtempSync(join(tmpdir(), 'cdp-'));
  const proc = spawn('google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
    '--remote-debugging-port=0', '--user-data-dir=' + dir, 'about:blank'
  ], { stdio: 'ignore' });
  const portFile = join(dir, 'DevToolsActivePort');
  let port = null;
  for (let i = 0; i < 100; i++){
    if (existsSync(portFile)){
      const t = readFileSync(portFile, 'utf8').split('\n')[0].trim();
      if (t){ port = Number(t); break; }
    }
    await new Promise(r => setTimeout(r, 100));
  }
  if (!port) throw new Error('chrome did not open a debug port');
  const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(v.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const waiting = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && waiting.has(m.id)){
      const { res, rej } = waiting.get(m.id); waiting.delete(m.id);
      m.error ? rej(new Error(m.error.message)) : res(m.result);
    }
  };
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => {
    const mid = ++id; waiting.set(mid, { res, rej });
    ws.send(JSON.stringify({ id: mid, method, params, ...(sessionId ? { sessionId } : {}) }));
  });
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => send(m, p, sessionId);
  await S('Page.enable'); await S('Network.enable'); await S('Runtime.enable');
  const evaluate = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('page error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const goto = async (url) => {
    const loaded = new Promise(res => {
      const h = ev => { const m = JSON.parse(ev.data); if (m.method === 'Page.loadEventFired'){ ws.removeEventListener('message', h); res(); } };
      ws.addEventListener('message', h);
    });
    await S('Page.navigate', { url });
    await loaded;
    await new Promise(r => setTimeout(r, 150));
  };
  const offline = async (on) => {
    await S('Network.emulateNetworkConditions', {
      offline: !!on, latency: 0, downloadThroughput: on ? 0 : -1, uploadThroughput: on ? 0 : -1
    });
    await new Promise(r => setTimeout(r, 250));
  };
  const close = async () => { try { ws.close(); } catch(e){} try { proc.kill('SIGKILL'); } catch(e){} };
  return { goto, evaluate, offline, close };
}
