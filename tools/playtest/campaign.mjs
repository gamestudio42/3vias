// The campaign's second act in one game, from the promotion on (act2-long.js has what ARG chooses):
// ARG='{"truth":"divida","rota":"segue","soldado":"ajuda"}' node tools/playtest/campaign.mjs <name> "?ato=1&dia=7" - [seconds]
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
  // The second act in the same game, the page closed and opened again wherever the script asks for it.
  const plan = process.env.ARG; let opened = 0; const until = Date.now() + Number(limit) * 1000;
  const play = readFileSync(join(here, 'act2-long.js'), 'utf8').replaceAll('__ARG__', plan);
  await js(play);
  while (Date.now() < until) { await wait(500); if (!(await js('window.done === true'))) continue; if (!(await js('window.reload === true'))) break;
    opened += 1; await send('Page.navigate', { url: `http://localhost:${process.env.PORT ?? 5299}/?volta=${opened}` }); await wait(2500); await up();
    if (!(await js(`(() => { const go = [...document.querySelectorAll('#menu .item')].find((e) => /Continuar/.test(e.innerText)); go?.click(); return !!go; })()`))) errors.push('sem Continuar ao reabrir'); await wait(500); await js(play); }
  const done = await js('window.done === true');
  out = { done, act1: first.filter((l) => !l.startsWith('ok')), result: (await js('window.result')) ?? (await js(`sessionStorage.getItem('bot')`)) };
  if (process.env.SHOT) { await wait(1500); const s = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); mkdirSync(shots, { recursive: true }); writeFileSync(join(shots, name + '.jpg'), Buffer.from(s.data, 'base64')); }
} catch (e) { out = { error: String(e) }; }
console.log(name, JSON.stringify({ ...out, errors: errors.slice(0, 5) }));
ws.send(JSON.stringify({ id: ++id, method: 'Browser.close' }));
await wait(800);
chrome.kill(); await wait(500);
try { rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 }); } catch {}
process.exit(0);
