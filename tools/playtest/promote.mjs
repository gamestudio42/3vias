// node run.mjs <name> <url-query> <script.js> [seconds]: the script sets window.done and window.result
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url));
const [name, query, script, limit = '600'] = process.argv.slice(2);
const shots = join(here, '../../test-results');
const profile = mkdtempSync(join(tmpdir(), 'tresvias-'));
const port = 20000 + (process.pid % 30000);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--no-first-run', '--mute-audio', '--window-size=1280,800', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let page;
for (let i = 0; i < 60 && !page; i++) { await wait(300); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch {} }
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map(); const errors = [];
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id) pending.get(d.id)?.(d.result ?? d.error); else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => { const r = await send('Runtime.evaluate', { expression, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
await send('Runtime.enable'); await send('Page.enable');
if (!process.env.SHOT) await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.requestAnimationFrame = () => 0;' });
await send('Page.navigate', { url: `http://localhost:${process.env.PORT ?? 5299}/${query}` });
let out;
try {
  for (let i = 0; i < 40 && !(await js('!!window.__tresvias')); i++) await wait(500);
  await wait(500);
  const key = (code, k = code.replace(/^(Digit|Key)/, '')) => js(`window.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', key: '${k}' }))`);
  const up = async () => { for (let i = 0; i < 40 && !(await js('!!window.__tresvias')); i++) await wait(500); await wait(500); };
  await js(`localStorage.clear()`);
  await js(readFileSync(join(here, 'act1.js'), 'utf8').replaceAll('__ARG__', '"convite"'));
  for (let i = 0; i < 60 && !(await js('window.done === true')); i++) await wait(1000);
  const first = await js('window.result');
  await key('Digit1'); await wait(4000); await up();
  const state = `JSON.stringify({ url: location.search, now: window.__tresvias.act2.now && { day: window.__tresvias.act2.now.day, id: window.__tresvias.act2.now.id, sede: window.__tresvias.act2.now.sede }, budget: window.__tresvias.base.budget, rooms: window.__tresvias.base.rooms.length, foot: !!window.__tresvias.onFoot, moto: window.__tresvias.motoHere, text: document.body.innerText.slice(0, 400) })`;
  const second = await js(state);
  await send('Page.navigate', { url: `http://localhost:${process.env.PORT ?? 5299}/` }); await wait(3000); await up();
  out = { done: true, result: [first, second, await js(state)] };
  if (process.env.SHOT) { await wait(1500); const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, name + '.jpg'), Buffer.from(s.data, 'base64')); }
} catch (e) { out = { error: String(e) }; }
console.log(name, JSON.stringify({ ...out, errors: errors.slice(0, 5) }));
ws.send(JSON.stringify({ id: ++id, method: 'Browser.close' }));
await wait(800);
chrome.kill(); await wait(500);
try { rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } catch {}
process.exit(0);
