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
  /* an empty size keeps the layout: 14 pt Preeti is written as 10 pt Kalimati, on closer lines */
  $('osize').value = '';
  const fitted = await convert('uni');
  assert.match(fitted, /<w:sz w:val="20"\/><w:szCs w:val="20"\/>/);
  assert.match(fitted, /<w:spacing w:line="203" w:lineRule="auto"\/>/);
  /* unticked, or with a font that has not been measured, the sizes stay as they were */
  for (const [fit, font] of [[false, 'Kalimati'], [true, 'Madan2']]) {
    $('fit').checked = fit;
    $('ofont').value = font;
    const kept = await convert('uni');
    assert.match(kept, /<w:sz w:val="28"\/><w:szCs w:val="28"\/>/);
    assert.doesNotMatch(kept, /w:spacing/);
  }
});

/** Zips `files` into an Office file, converts it from Preeti to Unicode and opens the saved file. */
async function converted(run, ext, files) {
  const zip = new JSZip();
  for (const [name, xml] of Object.entries(files)) zip.file(name, xml);
  const { blob } = await run('convertFile')(await zip.generateAsync({ type: 'nodebuffer' }), ext, 'pre', 'uni');
  return JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()));
}

test('a chosen size also applies to PowerPoint and Excel text', async () => {
  const { run, $ } = load({ Blob });
  $('ofont').value = 'Madan2';
  $('osize').value = '20';
  const pptx = await converted(run, 'pptx', {
    'ppt/slides/slide1.xml': '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:txBody><a:bodyPr><a:normAutofit fontScale="62500"/></a:bodyPr><a:p><a:r><a:rPr sz="4400"><a:latin typeface="Preeti"/></a:rPr><a:t>g]kfn</a:t></a:r></a:p></p:txBody></p:sld>',
  });
  const slide = await pptx.file('ppt/slides/slide1.xml').async('string');
  assert.match(slide, /sz="2000"/);
  assert.match(slide, /typeface="Madan2"/);
  assert.doesNotMatch(slide, /fontScale/);

  const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const xlsx = await converted(run, 'xlsx', {
    'xl/styles.xml': `<styleSheet ${S}><fonts><font><sz val="11"/><name val="Preeti"/></font></fonts><cellXfs><xf fontId="0"/></cellXfs></styleSheet>`,
    'xl/sharedStrings.xml': `<sst ${S}><si><t>g]kfn</t></si></sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet ${S}><sheetData><row r="1" ht="15"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
  });
  assert.match(await xlsx.file('xl/styles.xml').async('string'), /<sz val="20"\/><name val="Madan2"\/>/);
  assert.doesNotMatch(await xlsx.file('xl/worksheets/sheet1.xml').async('string'), /ht="15"/);
});

const theme = face => `<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:themeElements><a:fontScheme name="t"><a:majorFont><a:latin typeface="${face}"/></a:majorFont><a:minorFont><a:latin typeface="${face}"/></a:minorFont></a:fontScheme></a:themeElements></a:theme>`;

test('Word formatting from styles, themes and links survives the conversion', async () => {
  const { run, $ } = load({ Blob });
  $('ofont').value = 'Kalimati';
  const preeti = text => run('u2p')(text, 'pre');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const font = '<w:rPr><w:rFonts w:ascii="Preeti" w:hAnsi="Preeti"/></w:rPr>';
  const themed = '<w:rPr><w:rFonts w:asciiTheme="minorHAnsi" w:hAnsiTheme="minorHAnsi"/></w:rPr>';
  const r = (text, rpr = font) => `<w:r>${rpr}<w:t xml:space="preserve">${text}</w:t></w:r>`;
  const docx = await converted(run, 'docx', {
    'word/theme/theme1.xml': theme('Calibri'),
    'word/styles.xml': `<w:styles ${W}><w:style w:type="paragraph" w:styleId="Head"><w:rPr><w:rFonts w:ascii="Preeti" w:hAnsi="Preeti"/><w:b/><w:sz w:val="36"/></w:rPr></w:style></w:styles>`,
    'word/document.xml': `<w:document ${W}><w:body>`
      + `<w:p><w:pPr><w:pStyle w:val="Head"/></w:pPr>${r(preeti('शीर्षक'), '')}</w:p>`
      + `<w:p><w:pPr>${font}</w:pPr>${r(preeti('आर्थिक') + ' ')}<w:hyperlink>${r(preeti('विभाग'))}</w:hyperlink>${r(' Office', themed)}</w:p>`
      + '</w:body></w:document>',
  });
  const [head, body] = (await docx.file('word/document.xml').async('string')).split('</w:p>');
  /* the style's 18 pt and bold reach the Devanagari: 13 pt Kalimati, with bCs as the style only says b */
  assert.match(head, /<w:bCs\/>.*<w:sz w:val="26"\/><w:szCs w:val="26"\/>/);
  assert.match(body, /<w:hyperlink><w:r>(?:(?!<\/w:r>).)*>विभाग<\/w:t><\/w:r><\/w:hyperlink>/);
  /* English in a theme font is left alone */
  assert.match(body, /w:asciiTheme="minorHAnsi"(?:(?!<\/w:r>).)*> Office<\/w:t>/);
  /* a legacy font chosen through the theme is recognised */
  const zip = new JSZip();
  zip.file('word/theme/theme1.xml', theme('Preeti'));
  zip.file('word/document.xml', `<w:document ${W}><w:body><w:p>${r(preeti('नेपाल सरकार'), themed)}</w:p></w:body></w:document>`);
  assert.equal((await run('detectFonts')(await zip.generateAsync({ type: 'nodebuffer' }), 'docx')).key, 'pre');
});

test('slides and sheets are fitted to the new font', async () => {
  const { run, $ } = load({ Blob });
  $('ofont').value = 'Kalimati';
  const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  const shape = inner => `<p:sp><p:nvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:txBody><a:bodyPr/>${inner}</p:txBody></p:sp>`;
  const pptx = await converted(run, 'pptx', {
    /* size and spacing come from the layout */
    'ppt/slides/slide1.xml': `<p:sld ${A}>${shape('<a:p><a:r><a:rPr><a:latin typeface="Preeti"/></a:rPr><a:t>g]kfn</a:t></a:r></a:p>')}</p:sld>`,
    'ppt/slides/_rels/slide1.xml.rels': '<Relationships><Relationship Id="rId1" Type="http://x/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>',
    'ppt/slideLayouts/slideLayout1.xml': `<p:sldLayout ${A}>${shape('<a:lstStyle><a:lvl1pPr><a:lnSpc><a:spcPct val="90000"/></a:lnSpc><a:spcBef><a:spcPct val="20000"/></a:spcBef><a:defRPr sz="3200"/></a:lvl1pPr></a:lstStyle>')}</p:sldLayout>`,
  });
  /* 32 pt becomes 23; PowerPoint's lines follow the size alone, so the spacing gives back what the size lost */
  const slide = await pptx.file('ppt/slides/slide1.xml').async('string');
  assert.match(slide, /sz="2300"/);
  assert.match(slide, /<a:lnSpc><a:spcPct val="124830"\/><\/a:lnSpc><a:spcBef><a:spcPct val="27740"\/><\/a:spcBef><a:buSzPct val="138700"\/>/);

  const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const row = (n, attrs) => `<row r="${n}" ${attrs}><c r="A${n}" t="s" s="1"><v>0</v></c></row>`;
  const xlsx = await converted(run, 'xlsx', {
    'xl/styles.xml': `<styleSheet ${S}><fonts><font><sz val="14"/><name val="Preeti"/></font></fonts><cellXfs><xf fontId="0"/><xf fontId="0"><alignment wrapText="1"/></xf></cellXfs></styleSheet>`,
    'xl/sharedStrings.xml': `<sst ${S}><si><t>g]kfn</t></si></sst>`,
    'xl/worksheets/sheet1.xml': `<worksheet ${S}><sheetData>${row(1, 'ht="50" customHeight="1"')}${row(2, 'ht="15"')}${row(3, 'ht="30"')}</sheetData></worksheet>`,
  });
  assert.match(await xlsx.file('xl/styles.xml').async('string'), /<sz val="10"\/><name val="Kalimati"\/>/);
  const sheet = await xlsx.file('xl/worksheets/sheet1.xml').async('string');
  /* wrapped text in a row set by hand gets more room; other rows are refitted only when too low */
  assert.match(sheet, /<row r="1" ht="59.25" customHeight="1">/);
  assert.match(sheet, /<row r="2">/);
  assert.match(sheet, /<row r="3" ht="30">/);
});

/** A page with `unicode` typed in as Preeti keystrokes. */
function typed(unicode) {
  const page = load({ Blob });
  page.$('in').value = page.run('u2p')(unicode, 'pre');
  page.run('run()');
  return page;
}
const rowsOf = ({ $ }) => [...$('words').querySelectorAll('.row')];
const click = (root, label) => [...root.querySelectorAll('button')].find(b => b.textContent === label).onclick();
/** Waits until the words of an opened file have been read. */
const fileRead = async ({ run }) => { await run('chain'); await new Promise(r => setTimeout(r, 0)); };

test('the word list reaches every word, 200 to a page', () => {
  const letters = [...'कखगघचछजझटठडढतथदधनपफबभमयरलवशषसह'];
  const words = letters.flatMap(a => letters.map(b => a + b)).slice(0, 450);
  const page = typed(words.join(' '));
  const { $ } = page;
  assert.equal(rowsOf(page).length, 200);
  assert.equal($('pgof').textContent, 'of 3');
  assert.equal($('pgcount').textContent, '450 different words');
  $('pgnext').onclick();
  $('pgnext').onclick();
  assert.equal(rowsOf(page).length, 50);
  assert.equal(rowsOf(page).at(-1).querySelector('input').value, words.at(-1));
});

test('an opened file lists its whole text, not only the preview', async () => {
  const page = load();
  const buf = Buffer.from('g]kfn '.repeat(20000) + 'ljsf;');
  await page.run('openFile')({ name: 'big.txt', arrayBuffer: async () => buf });
  await fileRead(page);
  assert.ok(!page.$('in').value.includes('ljsf;'), 'the preview is cut short');
  assert.deepEqual(rowsOf(page).map(r => r.querySelector('.src').textContent), ['g]kfn×20,000', 'ljsf;']);
});

test('Excel words are counted once for each cell that shows them', async () => {
  const page = load();
  const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const zip = new JSZip();
  zip.file('xl/sharedStrings.xml', `<sst ${S}><si><t>g]kfn</t></si></sst>`);
  zip.file('xl/worksheets/sheet1.xml', `<worksheet ${S}><sheetData><row r="1">${'<c t="s"><v>0</v></c>'.repeat(3)}</row></sheetData></worksheet>`);
  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  await page.run('openFile')({ name: 'a.xlsx', arrayBuffer: async () => buf });
  await fileRead(page);
  assert.equal(rowsOf(page)[0].querySelector('.src').textContent, 'g]kfn×3');
});

test('a correction entered once is applied everywhere, saved files included', async () => {
  const text = 'बिकास को बिकासको (बिकास) बिकासहरू बिकासोन्मुख';
  const page = typed(text);
  const { $, run } = page;
  $('cwrong').value = 'बिकास';
  $('cwrong').oninput();
  assert.match($('cfound').textContent, /^Found in 4 places/);
  $('cright').value = 'विकास';
  $('cadd').onclick();
  assert.equal($('out').value, 'विकास को विकासको (विकास) विकासहरू बिकासोन्मुख');
  assert.match($('wmsg').textContent, /corrected 4 places/);

  const docx = Buffer.from(await (await run('buildDocx')(run('u2p')(text, 'pre'), 'Preeti')).arrayBuffer());
  const { blob } = await run('convertFile')(docx, 'docx', 'pre', 'uni');
  const xml = await (await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()))).file('word/document.xml').async('string');
  assert.match(xml, /विकास को विकासको \(विकास\) विकासहरू बिकासोन्मुख/);

  /* a short word is not found inside a longer one */
  $('cwrong').value = 'को';
  $('cright').value = 'का';
  $('cadd').onclick();
  assert.equal($('out').value, 'विकास का विकासको (विकास) विकासहरू बिकासोन्मुख');
});

test('editing one word corrects its other forms, and Undo takes it back', () => {
  const page = typed('बर्ष बर्ष। बर्षमा');
  const { $, window } = page;
  const before = $('out').value;
  const input = rowsOf(page)[0].querySelector('input');
  input.value = 'वर्ष';
  input.dispatchEvent(new window.Event('change'));
  assert.equal($('out').value, 'वर्ष वर्ष। वर्षमा');
  assert.equal(rowsOf(page)[2].querySelector('input').value, 'वर्षमा');
  assert.equal($('flagbar').style.display, 'none');
  click($('wmsg'), 'Undo');
  assert.equal($('out').value, before);

  /* a word typed with a real breakage is still flagged; after another change there is no stale Undo */
  const again = rowsOf(page)[0].querySelector('input');
  again.value = 'वााष';
  again.dispatchEvent(new window.Event('change'));
  assert.match($('flagsum').textContent, /suspicious/);
  page.run('saveFx()');
  assert.equal($('wmsg').querySelector('button'), null);
});

test('flagged words are grouped by kind of error and fixed or accepted together', () => {
  const page = typed('बर्ष सुचना परिक्षा विद्यार्थीहरु गर्छन् महान् संसद्');
  const { $, run } = page;
  assert.equal($('flagsum').textContent, '⚠ 3 suspicious word(s) · ✎ 4 spelling suggestion(s)');
  $('onlyflag').checked = true;
  run('renderWords()');
  const group = name => [...$('words').querySelectorAll('.grp')].find(g => g.querySelector('.gtitle').textContent.includes(name));
  assert.deepEqual([...$('words').querySelectorAll('.gtitle')].map(b => b.textContent.slice(2)), [
    'Ends with a half letter (halant): check the spelling · 3',
    'Spelling: ह्रस्व / दीर्घ (short / long vowel) · 3',
    'Spelling: ब / व · 1',
  ]);

  click(group('short / long'), 'Correct all');
  assert.match($('out').value, /^बर्ष सूचना परीक्षा विद्यार्थीहरू /);
  assert.equal($('flagsum').textContent, '⚠ 3 suspicious word(s) · ✎ 1 spelling suggestion(s)');

  /* verbs ending in न् are accepted on their own, leaving the other endings */
  group('halant').querySelector('.gtitle').onclick();
  const verbs = [...group('halant').querySelectorAll('.sub')].find(s => s.textContent.startsWith('Ends in न्'));
  click(verbs, 'Mark correct');
  assert.equal($('flagsum').textContent, '⚠ 1 suspicious word(s) · ✎ 1 spelling suggestion(s)');
  assert.equal(JSON.parse(run('localStorage.getItem("npok")')).length, 2);

  /* "Correct all" must not overwrite a word just typed differently in the list */
  group('ब / व').querySelector('.gtitle').onclick();
  const own = group('ब / व').querySelector('.row input');
  own.value = 'वरष';
  own.dispatchEvent(new page.window.Event('change'));
  click(group('ब / व'), 'Correct all');
  assert.match($('out').value, /^वरष /);
});

test('opening a Unicode file keeps To = Unicode when both were already Unicode', async () => {
  const { run, $ } = load({ Blob });
  const docx = Buffer.from(await (await run("buildDocx('नेपाल', 'Mangal')")).arrayBuffer());
  $('from').value = $('to').value = 'uni';
  await run('openFile')({ name: 'u.docx', arrayBuffer: async () => docx });
  assert.deepEqual([$('from').value, $('to').value], ['uni', 'uni']);
});

/** A Word body with a paragraph for each list of [text, font] runs. */
const wordFile = async (...paragraphs) => {
  const run = ([text, font]) => `<w:r><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const body = paragraphs.map(p => `<w:p>${p.map(run).join('')}</w:p>`).join('');
  const zip = new JSZip();
  zip.file('word/document.xml', `<w:document xmlns:w="${WNS}"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
};
async function opened(name, buf) {
  const page = load({ Blob });
  await page.run('openFile')({ name, arrayBuffer: async () => buf });
  await fileRead(page);
  return page;
}

test('the preview of an opened file leaves English as it is, like the saved file', async () => {
  const docx = await opened('a.docx', await wordFile([['Annual Report ', 'Arial'], ['g]k', 'Preeti'], ['fn', 'Preeti']]));
  assert.equal(docx.$('in').value, 'Annual Report g]kfn');
  assert.equal(docx.$('out').value, 'Annual Report नेपाल');

  const S = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const book = new JSZip();
  book.file('xl/styles.xml', `<styleSheet ${S}><fonts><font><name val="Arial"/></font><font><name val="Preeti"/></font></fonts><cellXfs><xf fontId="0"/><xf fontId="1"/></cellXfs></styleSheet>`);
  book.file('xl/sharedStrings.xml', `<sst ${S}><si><t>Total</t></si><si><t>g]kfn</t></si><si><r><t xml:space="preserve">ljsf; </t></r><r><rPr><rFont val="Arial"/></rPr><t>(Office)</t></r></si></sst>`);
  book.file('xl/worksheets/sheet1.xml', `<worksheet ${S}><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" s="1" t="s"><v>1</v></c><c r="C1" s="1" t="s"><v>2</v></c></row></sheetData></worksheet>`);
  const xlsx = await opened('a.xlsx', await book.generateAsync({ type: 'nodebuffer' }));
  assert.equal(xlsx.$('out').value, 'Total\tनेपाल\tविकास (Office)');

  const A = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"';
  const r = (text, font) => `<a:r><a:rPr><a:latin typeface="${font}"/></a:rPr><a:t>${text}</a:t></a:r>`;
  const deck = new JSZip();
  deck.file('ppt/theme/theme1.xml', theme('Calibri'));
  deck.file('ppt/slides/slide1.xml', `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" ${A}><p:txBody><a:p>${r('Project Plan ', '+mn-lt')}${r('g]kfn', 'Preeti')}</a:p></p:txBody></p:sld>`);
  const pptx = await opened('a.pptx', await deck.generateAsync({ type: 'nodebuffer' }));
  assert.equal(pptx.$('out').value, 'Project Plan नेपाल');
});

test('editing the preview keeps English words, and new typing is converted', async () => {
  const page = await opened('a.docx', await wordFile([['Annual Report ', 'Arial'], ['g]kfn', 'Preeti']]));
  const { $, window } = page;
  const type = value => { $('in').value = value; $('in').dispatchEvent(new window.Event('input')); };
  const edit = value => { type(value); page.run('run()'); };
  /* two changes before the screen is redrawn, with English between them */
  type('g] Annual Report g]kfn');
  edit('g] Annual Report g]kfnL');
  assert.equal($('out').value, 'ने Annual Report नेपाली');
  type('Annual Report g]kfnL'); /* and both undone */
  edit('Annual Report g]kfn');
  assert.equal($('out').value, 'Annual Report नेपाल');
  edit('Annual Reports g]kfn'); /* a letter added to an English word */
  assert.equal($('out').value, 'Annual Reports नेपाल');
  edit('Annual Reports g]kfn\n');
  edit('Annual Reports g]kfn\nl');
  edit('Annual Reports g]kfn\nljsf;'); /* a new line */
  assert.equal($('out').value, 'Annual Reports नेपाल\nविकास');
  $('swap').onclick();
  assert.equal($('in').value, 'Annual Reports नेपाल\nविकास');
  $('clr').onclick();
  [$('from').value, $('to').value] = ['pre', 'uni'];
  edit('cd]l/sf');
  assert.equal($('out').value, 'अमेरिका');
});

test('a large file keeps English past the part shown', async () => {
  const paragraphs = Array(3000).fill([['Annual Report ', 'Arial'], ['g]kfn ;/sf/', 'Preeti']]);
  const page = await opened('big.docx', await wordFile(...paragraphs));
  assert.ok(page.$('in').readOnly, 'the preview is cut short');
  const whole = await page.run('outputText')();
  assert.equal(whole, Array(3000).fill('Annual Report नेपाल सरकार').join('\n'));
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

const WNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const partOf = async (blob, name = 'word/document.xml') =>
  (await JSZip.loadAsync(Buffer.from(await blob.arrayBuffer()))).file(name).async('string');

test('a large part converted in pieces gives the same XML as converted whole, tables included', async () => {
  const { run } = load({ Blob });
  const p = text => `<w:p><w:r><w:rPr><w:rFonts w:ascii="Preeti" w:hAnsi="Preeti"/></w:rPr><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;
  const row = (...cells) => `<w:tr>\n <w:trPr/>${cells.map(c => `<w:tc><w:tcPr/>${c}</w:tc>`).join('\n ')}\n</w:tr>`;
  const table = (...rows) => `<w:tbl><w:tblPr><w:tblStyle w:val="Grid"/></w:tblPr><w:tblGrid><w:gridCol/></w:tblGrid>${rows.join('<!-- > -->')}</w:tbl>`;
  const control = `<w:sdt><w:sdtPr><w:alias w:val="a>b"/></w:sdtPr><w:sdtContent>${p('g]kfn')}${p('ljsf;')}</w:sdtContent></w:sdt>`;
  const body = p('g]kfn') + table(row(p('ljsf;'), table(row(p('g]kfn'))) + p('e|d0f')), row(control, '<w:p/>')) + '<w:p/>' + p('/fi6«');
  const xml = `<?xml version="1.0"?><w:document xmlns:w="${WNS}"><w:body>${body}</w:body></w:document>`;
  const zip = new JSZip();
  zip.file('word/document.xml', xml);
  zip.file('word/styles.xml', `<w:styles xmlns:w="${WNS}"><w:style w:type="table" w:styleId="Grid"><w:rPr><w:sz w:val="40"/></w:rPr><w:tblStylePr w:type="firstRow"><w:rPr><w:b/></w:rPr></w:tblStylePr></w:style></w:styles>`);
  const docx = await zip.generateAsync({ type: 'nodebuffer' });
  const convert = async size => {
    run(`PART = ${size}`);
    const { blob } = await run('convertFile')(docx, 'docx', 'pre', 'uni');
    return run('s => xser(xparse(s))')(await partOf(blob));
  };
  const whole = await convert(1e9);
  assert.match(whole, /भ्रमण/);
  assert.match(whole, /<w:sz w:val="28"\/>/); /* the table style's 20 pt, fitted to Mangal */
  /* every way of cutting it: from one element per piece up to several paragraphs */
  for (let size = 1; size < xml.length; size += 23) assert.equal(await convert(size), whole, `piece size ${size}`);
  run('PART = 1');
  /* with the smallest pieces the tables really were cut, down to the paragraphs of a cell */
  const depths = await run('async s => (await splitXml(s, "body")).parts.map(p => p.before.length)')(xml);
  assert.ok(depths.length > 8 && Math.max(...depths) >= 4, String(depths));
});

test('a long job locks the app, shows its progress and can be cancelled', async () => {
  const { $, run } = load();
  const job = run(`runJob('Working…', async () => {
    for (let i = 0; i < 1000; i++) { await new Promise(r => setTimeout(r, 10)); await progress(i / 1000); }
  })`);
  assert.equal(run('busy()'), true);
  await new Promise(r => setTimeout(r, 600));
  assert.equal($('job').hidden, false);
  assert.equal($('jobname').textContent, 'Working…');
  assert.ok($('jobbar').value > 0);
  $('jobstop').onclick();
  await assert.rejects(job, e => e === run('CANCELLED'));
  assert.equal(run('busy()'), false);
  assert.equal($('job').hidden, true);
});

test('a change to a long word list is applied behind the progress bar', async () => {
  const page = typed('बिकास बिकासको');
  const { $, run } = page;
  run('BIG = 1');
  $('cwrong').value = 'बिकास';
  $('cright').value = 'विकास';
  $('cadd').onclick();
  assert.equal(run('busy()'), true);
  await run('chain');
  assert.equal($('out').value, 'विकास विकासको');
  assert.equal(rowsOf(page)[1].querySelector('input').value, 'विकासको');
  assert.match($('wmsg').textContent, /corrected 2 places/);
  assert.equal(run('busy()'), false);
});

test('a very long paste is handled like a file, and saved whole', async () => {
  const page = load({ Blob });
  const { $, run, window } = page;
  const saved = [];
  window.saveFile = async (name, blob) => saved.push({ name, blob });
  const paste = new window.Event('paste', { cancelable: true });
  const text = 'g]kfn ljsf;\n'.repeat(20000) + 'e|d0f';
  Object.defineProperty(paste, 'clipboardData', { value: { getData: () => text } });
  $('in').dispatchEvent(paste);
  assert.ok(paste.defaultPrevented);
  do await fileRead(page); while (run('busy() || reading()'));
  assert.ok($('in').value.length <= 50000 && $('in').readOnly);
  assert.equal($('incount').textContent, 'First part shown, of 40,001 words');
  assert.equal($('dllabel').textContent, 'Save as Word');
  assert.equal(rowsOf(page).length, 3);
  await $('dl').onclick();
  assert.equal(saved[0].name, 'nepali-text-uni.docx');
  const xml = await partOf(saved[0].blob);
  assert.equal(xml.split('<w:p>').length - 1, 20001);
  assert.match(xml, /भ्रमण<\/w:t>/);

  /* a file that cannot be read leaves the open text whole, not just the part in the boxes */
  const shown = $('in').value;
  await run('openFile(new File(["not a zip"], "broken.docx"))');
  assert.match($('st').textContent, /^Could not read that file/);
  assert.equal($('in').value, shown);
  await $('dl').onclick();
  assert.equal((await partOf(saved[1].blob)).split('<w:p>').length - 1, 20001);

  /* a short paste replaces it as ordinary text */
  const short = new window.Event('paste', { cancelable: true });
  Object.defineProperty(short, 'clipboardData', { value: { getData: () => 'e|d0f' } });
  $('in').dispatchEvent(short);
  assert.equal($('in').value, 'e|d0f');
  assert.equal($('out').value, 'भ्रमण');
  assert.ok(!$('in').readOnly);
  assert.doesNotMatch($('st').textContent, /very long/);
  $('clr').onclick();
  assert.ok(!$('in').readOnly && !$('in').value);
});
