// Checks the web app that the Android and Windows apps package. Run with: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { TextDecoder, TextEncoder } from 'node:util';
import { JSDOM, VirtualConsole } from 'jsdom';

const JSZip = createRequire(import.meta.url)('jszip');
const html = readFileSync('index.html', 'utf8');
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

/** Loads index.html; `globals` are set on the window before the page script runs. */
function load(globals = {}) {
  const errors = [];
  const virtualConsole = new VirtualConsole().on('jsdomError', e => errors.push(e.message));
  const { window } = new JSDOM(html, {
    runScripts: 'dangerously',
    url: 'http://localhost/',
    virtualConsole,
    beforeParse: w => Object.assign(w, { JSZip, TextDecoder, TextEncoder }, globals),
  });
  const $ = id => window.document.getElementById(id);
  return { window, errors, $, run: code => window.eval(code) };
}

/** Puts Preeti text in the input, saves the converted output as .txt and waits for the status. */
async function saveText({ $, run }) {
  $('in').value = 'g]kfn';
  run('run()');
  await $('dltxt').onclick();
  return $('st').textContent;
}

test('loads without errors and shows the package version', () => {
  const { errors, $ } = load();
  assert.deepEqual(errors, []);
  assert.equal($('ver').textContent, pkg.version);
});

test('built-in rule check passes', () => {
  const r = load().run('runRuleCheck()');
  assert.deepEqual([r.fails.length, r.rtf.length], [0, 0]);
  assert.equal(r.pass, r.total);
});

test('a lone 5 in legacy text is the word छ, not a number', () => {
  const { run } = load();
  assert.equal(run("conv('of] /fd|f] 5 . 5. 2082/08/05', 'pre', 'uni')"), 'यो राम्रो छ । छ। 2082/08/05');
});

test('an alphabet letter typed alone on a digit key is not read as a number', () => {
  const { run } = load();
  assert.equal(run("conv('s v u 3 ª 6 7 8 9 q 1 6] 3,', 'pre', 'uni')"), 'क ख ग घ ङ ट ठ ड ढ त्र ज्ञ टे घ,');
  const numbers = '1. 3. 3) (6) 2 4 25 57 2082';
  assert.equal(run(`conv('${numbers}', 'pre', 'uni')`), numbers);
});

test('Unicode is written with the joined shapes the legacy fonts have', () => {
  const { run } = load();
  const typed = run("u2p('क्र फ्र झ्र ङ्र भक्त पद्म उद्घाटन', 'pre')");
  assert.equal(typed, 'qm k|m e|m ª« eQm kß p¢f6g');
  assert.equal(run(`p2u('${typed}', 'pre')`), 'क्र फ्र झ्र ङ्र भक्त पद्म उद्घाटन');
  /* before another letter the half letters stay */
  assert.equal(run("u2p('भक्त्या', 'pre')"), 'eSTof');
  assert.equal(run("u2p('अद्भुत', 'hmb') + ' ' + u2p('अद्भुत', 'pre') + ' ' + u2p('बुझ्नु', 'him')"), "c∫'t cb\\e't a'em\\g'");
});

test('ँ ं ः after a standalone vowel get their legacy keys', () => {
  const { run } = load();
  assert.equal(run("u2p('आँखा अंश आः पाउँछ', 'pre')"), 'cfFvf c+z cfM kfpF5');
});

test('converts a Word file', async () => {
  const { run } = load({ Blob });
  const docx = await run("buildDocx('g]kfn /fi6« e|d0f', 'Preeti')");
  const { blob } = await run('convertFile')(Buffer.from(await docx.arrayBuffer()), 'docx', 'pre', 'uni');
  const zip = await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()));
  const xml = await zip.file('word/document.xml').async('string');
  assert.match(xml, /नेपाल राष्ट्र भ्रमण/);
});

test('saves Word files in the chosen font and size; legacy text keeps its own font', async () => {
  const { run, $ } = load({ Blob });
  const xmlOf = async blob => (await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()))).file('word/document.xml').async('string');
  const docx = Buffer.from(await (await run("buildDocx('g]kfn', 'Preeti')")).arrayBuffer());
  const convert = async to => {
    $('to').value = to;
    return xmlOf((await run('convertFile')(docx, 'docx', 'pre', to)).blob);
  };
  $('ofont').value = 'Kalimati';
  $('osize').value = '12';
  const uni = await convert('uni');
  assert.match(uni, /w:cs="Kalimati"/);
  assert.match(uni, /<w:sz w:val="24"\/><w:szCs w:val="24"\/>/);
  const legacy = await convert('kan');
  assert.match(legacy, /w:cs="Kantipur"/);
  assert.match(legacy, /<w:szCs w:val="24"\/>/);
  /* an empty size keeps the original one */
  $('osize').value = '';
  assert.match(await convert('uni'), /<w:sz w:val="28"\/><w:szCs w:val="28"\/>/);
});

test('a chosen size also applies to PowerPoint and Excel text', async () => {
  const { run, $ } = load({ Blob });
  $('ofont').value = 'Madan2';
  $('osize').value = '20';
  const convert = async (ext, files) => {
    const zip = new JSZip();
    for (const [name, xml] of Object.entries(files)) zip.file(name, xml);
    const { blob } = await run('convertFile')(await zip.generateAsync({ type: 'nodebuffer' }), ext, 'pre', 'uni');
    return JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()));
  };
  const pptx = await convert('pptx', {
    'ppt/slides/slide1.xml': '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:txBody><a:bodyPr><a:normAutofit fontScale="62500"/></a:bodyPr><a:p><a:r><a:rPr sz="4400"><a:latin typeface="Preeti"/></a:rPr><a:t>g]kfn</a:t></a:r></a:p></p:txBody></p:sld>',
  });
  const slide = await pptx.file('ppt/slides/slide1.xml').async('string');
  assert.match(slide, /sz="2000"/);
  assert.match(slide, /typeface="Madan2"/);
  assert.doesNotMatch(slide, /fontScale/);

  const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const xlsx = await convert('xlsx', {
    'xl/styles.xml': `<styleSheet ${S}><fonts><font><sz val="11"/><name val="Preeti"/></font></fonts><cellXfs><xf fontId="0"/></cellXfs></styleSheet>`,
    'xl/sharedStrings.xml': `<sst ${S}><si><t>g]kfn</t></si></sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet ${S}><sheetData><row r="1" ht="15"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
  });
  assert.match(await xlsx.file('xl/styles.xml').async('string'), /<sz val="20"\/><name val="Madan2"\/>/);
  assert.doesNotMatch(await xlsx.file('xl/worksheets/sheet1.xml').async('string'), /ht="15"/);
});

test('tabs show one panel at a time', () => {
  const { $ } = load();
  $('tab-help').onclick();
  assert.deepEqual(['wd', 'fixes', 'checks', 'help'].map(id => $(id).hidden), [true, true, true, false]);
});

test('Android app saves through the SaveAs plugin', async () => {
  const calls = [];
  const Plugins = {
    SaveAs: { save: async o => (calls.push(o), { saved: true }) },
    App: { addListener: () => {} },
  };
  const page = load({ Capacitor: { isNativePlatform: () => true, Plugins } });
  assert.equal(await saveText(page), 'Saved nepali-text-uni.txt.');
  assert.equal(calls[0].name, 'nepali-text-uni.txt');
  assert.equal(calls[0].mime, 'text/plain');
  assert.equal(Buffer.from(calls[0].data, 'base64').toString('utf8').replace(/^\uFEFF/, ''), 'नेपाल');

  Plugins.SaveAs.save = async () => ({ saved: false });
  assert.equal(await saveText(page), 'Save cancelled.');
});

test('Windows app saves through the save_file command', async () => {
  const calls = [];
  const invoke = async (...args) => (calls.push(args), true);
  const page = load({ __TAURI__: { core: { invoke } } });
  assert.equal(await saveText(page), 'Saved nepali-text-uni.txt.');
  const [command, bytes, options] = calls[0];
  assert.equal(command, 'save_file');
  assert.equal(Buffer.from(bytes).toString('utf8').replace(/^\uFEFF/, ''), 'नेपाल');
  assert.equal(options.headers['file-name'], 'nepali-text-uni.txt');
});

test('bundled JSZip is the version listed in package.json', () => {
  const header = readFileSync('vendor/jszip.min.js', 'utf8').slice(0, 100);
  assert.ok(header.includes(`JSZip v${pkg.devDependencies.jszip} `), header);
});
