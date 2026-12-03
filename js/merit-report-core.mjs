const MONTHS = ['JANUARI', 'FEBRUARI', 'MARET', 'APRIL', 'MEI', 'JUNI', 'JULI', 'AGUSTUS', 'SEPTEMBER', 'OKTOBER', 'NOVEMBER', 'DESEMBER'];

export function isoDate(year, month, day) {
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return '';
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function filenameDate(name) {
  const match = String(name).match(/(20\d{2})[-_](\d{2})[-_](\d{2})/);
  return match ? isoDate(match[1], match[2], match[3]) : '';
}

export function inferDate(text, filename) {
  const fallback = filenameDate(filename);
  const dates = [...String(text).matchAll(/\b(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(20\d{2}|\d{2})\b/g)]
    .map(m => isoDate(m[3].length === 2 ? `20${m[3]}` : m[3], m[2], m[1])).filter(Boolean);
  const unique = [...new Set(dates)].sort();
  if (unique.length > 1) return { date: '', note: 'Ada beberapa tanggal di screenshot. Bagi screenshot atau isi tanggal secara manual.', multiple: true, dates: unique };
  if (unique.length) return { date: unique[0], note: 'Tanggal terbaca dari screenshot.', dates: unique };
  if (/\b(yesterday|kemarin)\b/i.test(text)) {
    if (!fallback) return { date: '', note: 'Kemarin terbaca, tetapi tanggal nama file tidak ditemukan.', dates: [] };
    const d = new Date(`${fallback}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - 1);
    return { date: d.toISOString().slice(0, 10), note: 'Kemarin: tanggal nama file dikurangi satu hari.', dates: [] };
  }
  return { date: fallback, note: fallback ? 'Menggunakan tanggal nama file. Periksa apakah screenshot menampilkan tanggal lain.' : 'Tanggal belum ditemukan. Isi tanggal secara manual.', dates: [] };
}

export function dateLabel(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

export function reportFilename(title) {
  return title.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/\.+$/g, '').slice(0, 120) || 'LAPORAN MERIT';
}

export function wrapText(text, size, measure, maxWidth = 468) {
  const lines = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate, size) <= maxWidth) { line = candidate; continue; }
    if (line) { lines.push(line); line = ''; }
    for (const char of word) {
      if (line && measure(line + char, size) > maxWidth) { lines.push(line); line = ''; }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

export function layoutReport(meta, entries, measure) {
  const pages = [[]];
  let page = pages[0];
  let y = 72;
  const addText = (text, size, bold = false, gap = 0) => {
    for (const line of wrapText(text, size, (t, s) => measure(t, s, bold))) {
      if (y + size * 1.25 > 720) { page = []; pages.push(page); y = 72; }
      page.push({ type: 'text', text: line, size, bold, x: 72, y, height: size * 1.25 });
      y += size * 1.25;
    }
    y += gap;
  };
  addText(meta.title, 18, true, 24);
  addText(meta.task, 14);
  addText(`${meta.rank} - ${meta.name}`, 14, false, 20);
  let previousDate = '';
  for (const entry of entries) {
    if (!entry.date) continue;
    const needsHeading = entry.date !== previousDate;
    const fullHeight = 468 * entry.height / entry.width;
    const headingSpace = needsHeading ? 23 : 0;
    // Start a fresh page when a normal-sized image would otherwise be cramped.
    if (y + headingSpace + Math.min(fullHeight, 180) > 720) {
      page = []; pages.push(page); y = 72; previousDate = '';
    }
    if (entry.date !== previousDate) addText(dateLabel(entry.date), 14, true, 5);
    const height = Math.min(fullHeight, 720 - y - 4);
    const width = height * entry.width / entry.height;
    page.push({ type: 'image', entry, x: 72, y, width, height });
    y += height + 4;
    previousDate = entry.date;
  }
  return pages;
}
