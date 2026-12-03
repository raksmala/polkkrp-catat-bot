import test from 'node:test';
import assert from 'node:assert/strict';
import { filenameDate, inferDate, layoutReport, reportFilename } from '../js/merit-report-core.mjs';

test('explicit screenshot dates take priority over filenames', () => {
  assert.equal(inferDate('01/12/26, 21.40', 'Screenshot 2026-12-03.png').date, '2026-12-01');
  assert.equal(inferDate('31/10/2026 13:27 WIB', 'Screenshot_2026-11-01.png').date, '2026-10-31');
});
test('time-only uses filename, yesterday crosses month/year/leap boundaries', () => {
  assert.equal(inferDate('02.22', 'Screenshot 2026-11-01.png').date, '2026-11-01');
  assert.equal(inferDate('Yesterday at 14.58', 'Screenshot 2026-10-19.png').date, '2026-10-18');
  assert.equal(inferDate('Kemarin 10.30', 'Screenshot 2026-01-01.png').date, '2025-12-31');
  assert.equal(inferDate('Yesterday at 10.00', 'Screenshot 2024-03-01.png').date, '2024-02-29');
});
test('conflicting or missing dates are never silently assigned', () => {
  const result = inferDate('07/10/2026 01:19\n06/10/2026 22:02', 'Screenshot 2026-10-08.png');
  assert.equal(result.date, ''); assert.equal(result.multiple, true);
  assert.equal(inferDate('Yesterday at 10.00', 'untitled.png').date, '');
  assert.equal(filenameDate('Screenshot 2026-02-30.png'), '');
});
test('safe filenames and all images stay inside printable page bounds', () => {
  assert.equal(reportFilename('LAPORAN: WD/DP'), 'LAPORAN- WD-DP');
  const entries = Array.from({ length: 30 }, (_, i) => ({ date: '2026-12-01', id: i, width: 1000, height: i === 3 ? 14000 : 650 }));
  const pages = layoutReport({ title: 'A'.repeat(160), task: 'TUGAS MERIT', rank: 'ASERKA', name: 'MALA MORGENSTER' }, entries, (text, size) => text.length * size * .6);
  const images = pages.flat().filter(item => item.type === 'image');
  assert.equal(images.length, 30); assert.deepEqual(images.map(i => i.entry.id), entries.map(e => e.id));
  for (const image of images) { assert.ok(image.height > 0); assert.ok(image.y + image.height <= 720); assert.ok(image.x + image.width <= 540.01); }
  for (const page of pages.slice(1)) assert.equal(page[0].text, '1 DESEMBER 2026');
});
