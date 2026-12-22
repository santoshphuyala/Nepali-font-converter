// TEMPORARY run-time check: launches the installed app and drives it through WebView2's debugger.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const done = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
let app;
try {
  app = spawn(process.argv[2], [], {
    stdio: 'ignore',
    env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: '--remote-debugging-port=9222' },
  });
  let page;
  for (let i = 0; i < 120 && !page; i++) {
    await sleep(500);
    try { page = (await (await fetch('http://127.0.0.1:9222/json/list')).json()).find(t => t.type === 'page'); } catch {}
  }
  if (!page) {
    const look = "Get-Process | Where-Object { $_.ProcessName -match 'nepali|webview' } | ForEach-Object { $_.ProcessName + ' [' + $_.MainWindowTitle + ']' }; netstat -ano | Select-String ':9222'";
    const seen = execFileSync('powershell', ['-NoProfile', '-Command', look]).toString();
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'test/screen.ps1']);
    throw new Error(`the app window did not appear; exit code ${app.exitCode}; ${seen}`);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('debugger connection failed')); });
  let id = 0;
  const pending = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); pending.get(m.id)?.(m); };
  const send = (method, params) => new Promise(res => { pending.set(++id, res); ws.send(JSON.stringify({ id, method, params })); });
  const js = async expression => {
    const r = (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result;
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
    return r.result.value;
  };
  await sleep(3000);

  const info = await js("[location.href, !!window.__TAURI__, typeof JSZip, $('ver').textContent].join(' ')");
  done.push('starts (' + info + ')');
  const out = await js("$('in').value = 'g]kfn'; run(); $('out').value");
  if (out !== 'नेपाल') throw new Error('conversion gave ' + out);
  done.push('converts');

  const size = await js('[innerWidth, innerHeight]');
  const shot = await send('Page.captureScreenshot', { format: 'jpeg', quality: 45, clip: { x: 0, y: 0, width: size[0], height: size[1], scale: 0.5 } });
  writeFileSync('windows.jpg', Buffer.from(shot.result.data, 'base64'));

  const target = join(process.env.RUNNER_TEMP, 'smoke-uni.txt');
  await js("$('dltxt').click(); 1");
  execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'test/press-save.ps1', target], { stdio: 'pipe' });
  for (let i = 0; i < 20 && !existsSync(target); i++) await sleep(500);
  await sleep(1000);
  const saved = readFileSync(target, 'utf8').replace(/^\uFEFF/, '');
  const status = await js("$('st').textContent");
  if (saved !== 'नेपाल' || !status.startsWith('Saved ')) throw new Error(`saved ${saved}, status ${status}`);
  done.push('Save As dialog writes the file (' + status + ')');
  console.log('::notice title=windows-result::PASS: ' + done.join('; '));
  app.kill();
  process.exit(0);
} catch (e) {
  const text = `FAIL after [${done.join('; ')}]: ${e.message} ${e.stderr || ''}`.slice(0, 3000);
  console.log('::error title=windows-result::' + text.replace(/%/g, '%25').replace(/\r?\n/g, '%0A'));
  app?.kill();
  process.exit(1);
}
