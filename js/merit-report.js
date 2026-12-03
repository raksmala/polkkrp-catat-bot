import { inferDate, dateLabel, layoutReport, reportFilename } from './merit-report-core.mjs';

const $ = id => document.getElementById(id);
const form = $('reportForm');
const list = $('screenshotList');
let entries = [];
let busy = false;
let previewTimer;
let previewRevision = 0;
let fontsPromise;
let ocrScriptPromise;
const loadedImages = new Map();

function message(text) { $('workStatus').textContent = text; }
function invalidate() { $('reviewed').checked = false; $('exportError').textContent = ''; }
function metadata() {
  return Object.fromEntries(['title', 'task', 'rank', 'name'].map(key => [key, form.elements[key].value.trim().toUpperCase()]));
}
function setBusy(value) {
  busy = value;
  form.querySelectorAll('fieldset')[1].disabled = value;
  for (const id of ['downloadDocx', 'downloadPdf']) $(id).disabled = value || !entries.length;
}
function element(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function field(label, input) {
  const wrap = element('div');
  const caption = element('label', '', label); caption.htmlFor = input.id;
  wrap.append(caption, input); return wrap;
}
function action(label, handler, disabled = false) {
  const button = element('button', '', label); button.type = 'button'; button.disabled = disabled;
  button.addEventListener('click', handler); return button;
}

function renderEntries() {
  list.replaceChildren();
  if (!entries.length) list.append(element('p', 'empty', 'Belum ada screenshot. Pilih file untuk mulai menyusun laporan.'));
  entries.forEach((entry, index) => {
    const card = element('article', 'screenshot-entry'); card.dataset.id = entry.id;
    card.append(element('h3', 'screenshot-name', `${index + 1}. ${entry.name}`));
    const image = element('img', 'screenshot-thumbnail'); image.src = entry.url;
    image.width = entry.width; image.height = entry.height; image.alt = `Bukti ${entry.name}`;
    card.append(image);
    const row = element('div', 'screenshot-fields');
    const date = element('input'); date.id = `date-${entry.id}`; date.type = 'date'; date.value = entry.date; date.required = true;
    date.addEventListener('input', () => { entry.date = date.value; entry.manual = true; invalidate(); updateSummary(); schedulePreview(); });
    const count = element('input'); count.id = `count-${entry.id}`; count.type = 'number'; count.min = '1'; count.step = '1'; count.max = '10000'; count.placeholder = 'Jumlah baris/data'; count.value = entry.count ?? '';
    count.addEventListener('input', () => { entry.count = count.value ? Number(count.value) : null; invalidate(); updateSummary(); });
    row.append(field('Tanggal laporan', date), field('Jumlah data (opsional)', count)); card.append(row);
    card.append(element('p', 'date-note', entry.note));
    const actions = element('div', 'row-actions');
    const move = delta => {
      const target = index + delta; [entries[index], entries[target]] = [entries[target], entries[index]];
      invalidate(); renderEntries(); schedulePreview();
      list.children[target]?.querySelector('button')?.focus();
    };
    actions.append(action('Naik', () => move(-1), index === 0), action('Turun', () => move(1), index === entries.length - 1), action('Hapus', () => {
      URL.revokeObjectURL(entry.url); loadedImages.delete(entry.id); entries.splice(index, 1);
      invalidate(); renderEntries(); updateSummary(); schedulePreview(); setBusy(false);
    }));
    card.append(actions);
    const details = element('details'); details.append(element('summary', '', 'Bagi screenshot menjadi dua bagian'));
    details.append(element('p', 'help', 'Gunakan jika terdapat beberapa tanggal atau screenshot terlalu panjang. Letakkan batas di ruang kosong antara data, lalu periksa tanggal kedua bagian.'));
    const split = element('input'); split.id = `split-${entry.id}`; split.type = 'number'; split.min = '1'; split.max = '99'; split.step = '0.1'; split.value = '50';
    const controls = element('div', 'split-controls');
    controls.append(field('Batas dari atas (%)', split), action('Bagi screenshot', () => splitEntry(entry, Number(split.value))));
    const error = element('p', 'row-error'); error.setAttribute('role', 'alert');
    details.append(controls, error); card.append(details); list.append(card);
  });
}

function updateSummary() {
  const countsKnown = entries.length && entries.every(e => Number.isInteger(e.count) && e.count > 0);
  const total = entries.reduce((sum, e) => sum + (e.count || 0), 0);
  const dates = new Set(entries.map(e => e.date).filter(Boolean)).size;
  const expected = form.elements.expected.value;
  $('reportSummary').textContent = `${entries.length} screenshot / bagian, ${dates} tanggal${countsKnown ? `, ${total} data` : ''}${expected ? ` / target ${expected} data` : ''}`;
  $('readDates').disabled = busy || !entries.length;
  $('sortDates').disabled = busy || !entries.length;
  $('clearScreenshots').disabled = busy || !entries.length;
}

async function loadFonts() {
  if (!fontsPromise) fontsPromise = (async () => {
    const [regular, bold] = await Promise.all(['Regular', 'Bold'].map(async style => {
      const response = await fetch(`vendor/fonts/NotoSans-${style}.ttf`);
      if (!response.ok) throw new Error('Font laporan gagal dimuat. Muat ulang halaman lalu coba lagi.');
      return new Uint8Array(await response.arrayBuffer());
    }));
    await Promise.all([[regular, '400'], [bold, '700']].map(async ([bytes, weight]) => {
      const face = new FontFace('Merit Report', bytes, { weight }); await face.load(); document.fonts.add(face);
    }));
    return { regular, bold };
  })().catch(error => { fontsPromise = null; throw error; });
  return fontsPromise;
}
async function imageFor(entry) {
  if (!loadedImages.has(entry.id)) loadedImages.set(entry.id, new Promise((resolve, reject) => {
    const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error(`Gambar gagal dibaca: ${entry.name}`)); img.src = entry.url;
  }));
  return loadedImages.get(entry.id);
}
async function pagesFor(meta = metadata(), snapshot = entries) {
  await loadFonts();
  const canvas = document.createElement('canvas'); const context = canvas.getContext('2d');
  const grouped = [...snapshot].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  return layoutReport(meta, grouped, (text, size, bold) => {
    context.font = `${bold ? 700 : 400} ${size}px "Merit Report"`; return context.measureText(text).width;
  });
}
function schedulePreview() { clearTimeout(previewTimer); previewTimer = setTimeout(renderPreview, 150); }
async function renderPreview() {
  const revision = ++previewRevision;
  if (!entries.length) { $('reportPages').replaceChildren(element('p', 'empty', 'Preview muncul setelah screenshot ditambahkan.')); return; }
  try {
    const pages = await pagesFor(); const fragment = document.createDocumentFragment();
    for (const [index, items] of pages.entries()) {
      const canvas = document.createElement('canvas'); canvas.width = 1224; canvas.height = 1584; canvas.className = 'report-page';
      canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `Preview halaman ${index + 1}`);
      const ctx = canvas.getContext('2d'); ctx.scale(2, 2); ctx.fillStyle = 'white'; ctx.fillRect(0, 0, 612, 792); ctx.fillStyle = 'black'; ctx.textBaseline = 'top';
      for (const item of items) {
        if (item.type === 'text') { ctx.font = `${item.bold ? 700 : 400} ${item.size}px "Merit Report"`; ctx.fillText(item.text, item.x, item.y); }
        else ctx.drawImage(await imageFor(item.entry), item.x, item.y, item.width, item.height);
      }
      fragment.append(canvas);
    }
    if (revision === previewRevision) $('reportPages').replaceChildren(fragment);
  } catch (error) { message(error.message); }
}
async function makeEntry(blob, name, inherited = {}) {
  const url = URL.createObjectURL(blob); const img = new Image();
  try { await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; }); }
  catch { URL.revokeObjectURL(url); throw new Error(`File bukan gambar yang dapat dibaca: ${name}`); }
  if (img.width * img.height > 40000000) { URL.revokeObjectURL(url); throw new Error(`${name}: resolusi terlalu besar. Gunakan screenshot di bawah 40 megapiksel.`); }
  return { id: crypto.randomUUID(), blob, name, url, width: img.width, height: img.height, count: null, ...inferDate('', name), ...inherited };
}
async function pngData(entry) {
  const img = await imageFor(entry); const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
  canvas.getContext('2d').drawImage(img, 0, 0);
  return new Uint8Array(await (await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Gambar gagal disiapkan.')), 'image/png'))).arrayBuffer());
}

async function addFiles(files) {
  if (busy || !files.length) return;
  setBusy(true); invalidate(); const added = []; const errors = [];
  try {
    for (const file of [...files].sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }))) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 40 * 1024 * 1024) { errors.push(`${file.name}: gunakan PNG, JPG, atau WebP maksimal 40 MB.`); continue; }
      try { const entry = await makeEntry(file, file.name); entries.push(entry); added.push(entry); }
      catch (error) { errors.push(error.message); }
    }
    renderEntries(); schedulePreview();
    if (added.length && $('autoRead').checked) await recognizeDates(added);
    else message(`${added.length} screenshot ditambahkan. Periksa tanggal laporan.`);
    if (errors.length) message(errors.join(' '));
  } finally { $('screenshots').value = ''; setBusy(false); updateSummary(); }
}
async function splitEntry(entry, percent) {
  if (busy) return;
  const error = list.querySelector(`[data-id="${entry.id}"] .row-error`);
  if (!Number.isFinite(percent) || percent < 1 || percent > 99) { error.textContent = 'Batas harus antara 1 dan 99 persen.'; return; }
  setBusy(true); invalidate();
  try {
    const img = await imageFor(entry); const cut = Math.round(img.height * percent / 100); const parts = [];
    for (const [label, top, height] of [['atas', 0, cut], ['bawah', cut, img.height - cut]]) {
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, top, img.width, height, 0, 0, img.width, height);
      const blob = await new Promise((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Bagian screenshot gagal dibuat.')), 'image/png'));
      parts.push(await makeEntry(blob, `${entry.name} (${label})`, { date: entry.date, note: 'Bagian screenshot: periksa kembali tanggal dan jumlah data.', manual: false }));
    }
    entries.splice(entries.indexOf(entry), 1, ...parts); URL.revokeObjectURL(entry.url); loadedImages.delete(entry.id);
    renderEntries(); schedulePreview();
    if ($('autoRead').checked) await recognizeDates(parts);
    else message('Screenshot dibagi. Isi tanggal dan jumlah data kedua bagian.');
  } catch (failure) { message(failure.message); }
  finally { setBusy(false); updateSummary(); }
}
function loadOcrScript() {
  if (!ocrScriptPromise) ocrScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script'); script.src = 'vendor/ocr/tesseract.min.js'; script.onload = resolve;
    script.onerror = () => { script.remove(); reject(new Error('Pembaca tanggal gagal dimuat. Coba lagi atau isi tanggal secara manual.')); }; document.head.append(script);
  }).catch(error => { ocrScriptPromise = null; throw error; });
  return ocrScriptPromise;
}
async function recognizeDates(targets) {
  let worker;
  let starting;
  let rejectWorker;
  const failure = new Promise((_, reject) => { rejectWorker = reject; });
  failure.catch(() => {});
  const waitFor = async (operation, milliseconds) => {
    let timer;
    try {
      return await Promise.race([operation, failure, new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Pembacaan terlalu lama. Coba gambar yang lebih kecil atau isi tanggal manual.')), milliseconds);
      })]);
    } finally { clearTimeout(timer); }
  };
  try {
    message('Menyiapkan pembaca tanggal...'); await loadOcrScript();
    const base = new URL('vendor/ocr/', document.baseURI).href;
    starting = window.Tesseract.createWorker('eng', 1, { workerPath: `${base}worker.min.js`, workerBlobURL: false, corePath: `${base}tesseract-core-lstm.js`, langPath: base, errorHandler: error => rejectWorker(new Error(String(error))) });
    worker = await waitFor(starting, 45000);
    for (const [index, entry] of targets.entries()) {
      message(`Membaca tanggal ${index + 1}/${targets.length}: ${entry.name}`);
      try {
        const { data } = await waitFor(worker.recognize(entry.url), 60000); const result = inferDate(data.text, entry.name);
        if (!entry.manual) Object.assign(entry, result);
      } catch { entry.note = 'Pembacaan gagal. Periksa atau isi tanggal secara manual.'; }
    }
    message('Pembacaan selesai. Periksa tanggal; gunakan Bagi screenshot jika ada beberapa tanggal.');
  } catch (error) { message(`Pembacaan tanggal tidak tersedia. Tanggal nama file tetap dipakai; Anda bisa mengubahnya. ${error?.message || 'Pembaca tanggal gagal dimuat.'}`); }
  finally {
    if (worker) await worker.terminate();
    else if (starting) starting.then(lateWorker => lateWorker.terminate()).catch(() => {});
    renderEntries(); updateSummary(); schedulePreview();
  }
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function exportDocx(meta, pages) {
  if (!window.docx) throw new Error('Pembuat DOCX belum siap. Muat ulang halaman lalu coba lagi.');
  const { Document, Paragraph, TextRun, ImageRun, Packer, SectionType } = window.docx;
  const sections = [];
  for (const items of pages) {
    const children = []; let cursor = 72;
    for (const item of items) {
      const before = Math.max(0, Math.round((item.y - cursor) * 20));
      if (item.type === 'text') {
        children.push(new Paragraph({ spacing: { before, after: 0, line: Math.round(item.height * 20), lineRule: 'exact' }, children: [new TextRun({ text: item.text, font: 'Noto Sans', size: item.size * 2, bold: item.bold, color: '000000' })] }));
        cursor = item.y + item.height;
      } else {
        children.push(new Paragraph({ style: 'Evidence', spacing: { before, after: 0, line: 20, lineRule: 'atLeast' }, children: [new ImageRun({ type: 'png', data: await pngData(item.entry), transformation: { width: item.width * 96 / 72, height: item.height * 96 / 72 }, altText: { title: item.entry.name, description: `Bukti tanggal ${dateLabel(item.entry.date)}`, name: item.entry.name } })] }));
        cursor = item.y + item.height + 1;
      }
    }
    sections.push({ properties: { type: SectionType.NEXT_PAGE, page: { size: { width: 12240, height: 15840 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 } } }, children });
  }
  const doc = new Document({ title: meta.title, creator: `${meta.rank} ${meta.name}`, styles: { default: { document: { run: { font: 'Noto Sans', size: 24, color: '000000' } } }, paragraphStyles: [{ id: 'Evidence', name: 'Evidence', run: { size: 2 }, paragraph: { spacing: { before: 0, after: 0 } } }] }, sections });
  saveBlob(await Packer.toBlob(doc), `${reportFilename(meta.title)}.docx`);
}
async function exportPdf(meta, pages) {
  if (!window.PDFLib || !window.fontkit) throw new Error('Pembuat PDF belum siap. Muat ulang halaman lalu coba lagi.');
  const pdf = await window.PDFLib.PDFDocument.create(); pdf.registerFontkit(window.fontkit);
  const bytes = await loadFonts(); const regular = await pdf.embedFont(bytes.regular); const bold = await pdf.embedFont(bytes.bold);
  pdf.setTitle(meta.title); pdf.setAuthor(`${meta.rank} ${meta.name}`);
  const images = new Map();
  for (const items of pages) {
    const page = pdf.addPage([612, 792]);
    for (const item of items) {
      if (item.type === 'text') page.drawText(item.text, { x: item.x, y: 792 - item.y - item.size, size: item.size, font: item.bold ? bold : regular });
      else {
        if (!images.has(item.entry.id)) images.set(item.entry.id, await pdf.embedPng(await pngData(item.entry)));
        page.drawImage(images.get(item.entry.id), { x: item.x, y: 792 - item.y - item.height, width: item.width, height: item.height });
      }
    }
  }
  saveBlob(new Blob([await pdf.save()], { type: 'application/pdf' }), `${reportFilename(meta.title)}.pdf`);
}
form.addEventListener('submit', async event => {
  event.preventDefault(); if (busy) return;
  $('exportError').textContent = '';
  if (!entries.length) { $('exportError').textContent = 'Tambahkan minimal satu screenshot.'; return; }
  if (!form.reportValidity()) return;
  if (Object.values(metadata()).some(value => !value)) { $('exportError').textContent = 'Judul, nama tugas, pangkat, dan nama wajib diisi.'; return; }
  const expected = Number(form.elements.expected.value);
  if (expected && (!entries.every(e => Number.isInteger(e.count) && e.count > 0) || entries.reduce((n, e) => n + e.count, 0) !== expected)) {
    $('exportError').textContent = `Isi jumlah data setiap screenshot dan pastikan totalnya tepat ${expected}.`; return;
  }
  if (!$('reviewed').checked) { $('exportError').textContent = 'Periksa tanggal, urutan, dan isi, lalu centang persetujuan pemeriksaan.'; $('reviewed').focus(); return; }
  setBusy(true);
  try {
    const meta = metadata(); const pages = await pagesFor(meta, [...entries]);
    const format = event.submitter?.dataset.format || 'docx';
    message(`Menyiapkan ${format.toUpperCase()}...`);
    await (format === 'pdf' ? exportPdf(meta, pages) : exportDocx(meta, pages)); message('Laporan selesai. File sudah diunduh.');
  } catch (error) { $('exportError').textContent = `Laporan gagal dibuat. ${error.message}`; }
  finally { setBusy(false); updateSummary(); }
});
form.addEventListener('input', event => {
  if (['title', 'task', 'rank', 'name', 'expected'].includes(event.target.name)) { invalidate(); updateSummary(); schedulePreview(); }
});
$('screenshots').addEventListener('change', event => addFiles(event.target.files));
$('readDates').addEventListener('click', async () => {
  if (busy) return; setBusy(true); invalidate();
  try { await recognizeDates(entries.filter(e => !e.manual)); }
  finally { setBusy(false); updateSummary(); }
});
$('sortDates').addEventListener('click', () => { entries.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')); invalidate(); renderEntries(); schedulePreview(); });
$('clearScreenshots').addEventListener('click', () => {
  for (const e of entries) URL.revokeObjectURL(e.url);
  entries = []; loadedImages.clear(); invalidate(); renderEntries(); updateSummary(); schedulePreview(); setBusy(false); message('Semua screenshot dihapus.');
});
form.querySelectorAll('fieldset').forEach(fieldset => { fieldset.disabled = false; });
setBusy(false); updateSummary(); message('Tambahkan screenshot untuk mulai.');
