import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

function renderChartImageBytes(): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 520;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  for (let y = 100; y <= 420; y += 80) {
    ctx.beginPath();
    ctx.moveTo(90, y);
    ctx.lineTo(890, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText('Quarterly Regional Throughput (Units)', 90, 58);

  const values = [42, 68, 55, 84, 73, 96];
  const labels = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'];
  const barWidth = 84;
  const gap = 46;

  values.forEach((v, idx) => {
    const x = 115 + idx * (barWidth + gap);
    const barH = (v / 100) * 300;
    const y = 420 - barH;
    ctx.fillStyle = idx === 5 ? '#1D4ED8' : '#3B82F6';
    ctx.fillRect(x, y, barWidth, barH);
    ctx.fillStyle = '#334155';
    ctx.font = '20px sans-serif';
    ctx.fillText(labels[idx], x + 28, 456);
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`${v}k`, x + 24, y - 12);
  });

  return canvasToPngBytes(canvas);
}

function renderArchitecturalPhotoBytes(
  palette: [string, string, string],
  label: string
): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 420);
  grad.addColorStop(0, palette[0]);
  grad.addColorStop(1, palette[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 640, 420);

  // Geometric skyline / ridge silhouettes
  ctx.fillStyle = palette[2];
  ctx.beginPath();
  ctx.moveTo(0, 420);
  ctx.lineTo(0, 260);
  ctx.lineTo(130, 175);
  ctx.lineTo(250, 240);
  ctx.lineTo(390, 130);
  ctx.lineTo(520, 215);
  ctx.lineTo(640, 165);
  ctx.lineTo(640, 420);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.arc(495, 92, 34, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(15,23,42,0.72)';
  ctx.fillRect(0, 362, 640, 58);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '20px sans-serif';
  ctx.fillText(label, 24, 398);

  return canvasToPngBytes(canvas);
}

function renderFullPageScanBytes(): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1160;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#F3F1EA';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#94A3B8';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, 804, 1064);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(72, 72, 756, 1016);

  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 34px serif';
  ctx.fillText('ARCHIVAL SITE ELEVATION — SHEET 06', 110, 145);

  ctx.fillStyle = '#475569';
  ctx.font = '20px sans-serif';
  ctx.fillText('Scanned Raster Reference Plate (Full-Page Embedded Image)', 110, 185);

  // Blueprint grid
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  for (let x = 110; x <= 790; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 240);
    ctx.lineTo(x, 820);
    ctx.stroke();
  }
  for (let y = 240; y <= 820; y += 40) {
    ctx.beginPath();
    ctx.moveTo(110, y);
    ctx.lineTo(790, y);
    ctx.stroke();
  }

  // Elevation drawing
  ctx.strokeStyle = '#1E3A8A';
  ctx.lineWidth = 5;
  ctx.strokeRect(180, 380, 540, 360);
  ctx.beginPath();
  ctx.moveTo(150, 380);
  ctx.lineTo(450, 270);
  ctx.lineTo(750, 380);
  ctx.stroke();

  for (let col = 0; col < 4; col++) {
    ctx.fillStyle = '#DBEAFE';
    ctx.fillRect(225 + col * 120, 445, 76, 120);
    ctx.strokeStyle = '#1E40AF';
    ctx.lineWidth = 3;
    ctx.strokeRect(225 + col * 120, 445, 76, 120);
  }

  ctx.fillStyle = '#1E293B';
  ctx.fillRect(408, 610, 84, 130);

  ctx.fillStyle = '#334155';
  ctx.font = '18px monospace';
  ctx.fillText('SCALE 1:100   |   NORTH FACADE   |   REV B', 110, 920);
  ctx.fillText('VERIFIED ARCHIVE COPY — NO OCR TEXT LAYER', 110, 956);

  return canvasToPngBytes(canvas);
}

function canvasToPngBytes(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error('Failed to encode canvas image'));
        return;
      }
      const buffer = await blob.arrayBuffer();
      resolve(new Uint8Array(buffer));
    }, 'image/png');
  });
}

/**
 * Generates a realistic 6-page PDF in memory where:
 *   - Pages 1, 3, 5 contain only text and vector rules (no images)
 *   - Page 2 contains 1 embedded chart image
 *   - Page 4 contains 2 embedded photo illustrations
 *   - Page 6 is a full-page scanned reference plate
 */
export async function generateSamplePdf(): Promise<{ bytes: Uint8Array; fileName: string }> {
  const doc = await PDFDocument.create();
  doc.setTitle('Field Operations Quarterly Report (Sample)');
  doc.setAuthor('PageLens Sample Generator');

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const [chartBytes, photoABytes, photoBBytes, scanBytes] = await Promise.all([
    renderChartImageBytes(),
    renderArchitecturalPhotoBytes(['#1E3A8A', '#60A5FA', '#0F172A'], 'Figure 4A — Northern Ridge Survey'),
    renderArchitecturalPhotoBytes(['#065F46', '#6EE7B7', '#064E3B'], 'Figure 4B — Coastal Corridor Overview'),
    renderFullPageScanBytes(),
  ]);

  const chartImg = await doc.embedPng(chartBytes);
  const photoAImg = await doc.embedPng(photoABytes);
  const photoBImg = await doc.embedPng(photoBBytes);
  const scanImg = await doc.embedPng(scanBytes);

  const pageWidth = 612;
  const pageHeight = 792;

  // Page 1: Cover (Text + vector divider only)
  const p1 = doc.addPage([pageWidth, pageHeight]);
  p1.drawRectangle({ x: 56, y: 690, width: 88, height: 4, color: rgb(0.11, 0.31, 0.85) });
  p1.drawText('Field Operations Report', { x: 56, y: 632, size: 34, font: bold, color: rgb(0.06, 0.09, 0.16) });
  p1.drawText('Quarterly Performance & Site Survey Summary', { x: 56, y: 598, size: 16, font: regular, color: rgb(0.39, 0.45, 0.55) });
  p1.drawText('This sample PDF contains 6 pages designed to demonstrate PageLens detection:', { x: 56, y: 490, size: 12, font: regular, color: rgb(0.2, 0.25, 0.33) });
  const bullets = [
    'Pages 1, 3, and 5 contain text and vector lines only (no raster images).',
    'Page 2 includes 1 embedded throughput chart image.',
    'Page 4 includes 2 side-by-side field survey images.',
    'Page 6 is a full-page scanned elevation drawing.',
  ];
  bullets.forEach((line, idx) => {
    p1.drawText(`-  ${line}`, { x: 72, y: 454 - idx * 24, size: 11, font: regular, color: rgb(0.2, 0.25, 0.33) });
  });
  p1.drawText('Page 1 of 6  |  Text only', { x: 56, y: 48, size: 9, font: regular, color: rgb(0.55, 0.6, 0.68) });

  // Page 2: Executive Overview + 1 embedded chart image
  const p2 = doc.addPage([pageWidth, pageHeight]);
  p2.drawText('2. Executive Throughput Overview', { x: 56, y: 720, size: 22, font: bold, color: rgb(0.06, 0.09, 0.16) });
  p2.drawText('Regional delivery volume climbed steadily across the last six operating cycles, reaching', { x: 56, y: 682, size: 11.5, font: regular, color: rgb(0.2, 0.25, 0.33) });
  p2.drawText('a record peak of 96,000 units in Q6 following warehouse routing upgrades.', { x: 56, y: 664, size: 11.5, font: regular, color: rgb(0.2, 0.25, 0.33) });
  p2.drawImage(chartImg, { x: 56, y: 340, width: 500, height: 271 });
  p2.drawText('Figure 2.1: Embedded raster bar chart showing quarterly throughput progression.', { x: 56, y: 316, size: 9.5, font: regular, color: rgb(0.45, 0.5, 0.58) });
  p2.drawText('Page 2 of 6  |  Contains 1 image', { x: 56, y: 48, size: 9, font: regular, color: rgb(0.55, 0.6, 0.68) });

  // Page 3: Methodology (Text only)
  const p3 = doc.addPage([pageWidth, pageHeight]);
  p3.drawText('3. Inspection Methodology', { x: 56, y: 720, size: 22, font: bold, color: rgb(0.06, 0.09, 0.16) });
  const bodyP3 = [
    'All site assessments were conducted using standardized surveying instruments calibrated',
    'prior to departure. Data logs were collected in overlapping 4-hour intervals to eliminate',
    'weather-induced drift and cross-checked against historical baseline records.',
    '',
    'Key parameters recorded during every inspection cycle:',
    '  1. Ambient temperature and wind speed variance across ridge stations.',
    '  2. Surface grading deviation measured in millimeters per 10-meter span.',
    '  3. Acoustic reflectance across concrete structural supports.',
    '  4. Drainage runoff clearance after simulated rainfall testing.',
    '',
    'Note: This page intentionally contains only selectable text and vector rules with zero',
    'embedded raster images so you can confirm accurate negative detection.',
  ];
  bodyP3.forEach((line, idx) => {
    p3.drawText(line, { x: 56, y: 676 - idx * 22, size: 11.5, font: regular, color: rgb(0.2, 0.25, 0.33) });
  });
  p3.drawLine({ start: { x: 56, y: 380 }, end: { x: 556, y: 380 }, thickness: 1, color: rgb(0.85, 0.88, 0.92) });
  p3.drawText('Page 3 of 6  |  Text only', { x: 56, y: 48, size: 9, font: regular, color: rgb(0.55, 0.6, 0.68) });

  // Page 4: Field Findings + 2 images
  const p4 = doc.addPage([pageWidth, pageHeight]);
  p4.drawText('4. Field Survey Findings', { x: 56, y: 720, size: 22, font: bold, color: rgb(0.06, 0.09, 0.16) });
  p4.drawText('Visual records captured along both primary access corridors confirm stable grading', { x: 56, y: 682, size: 11.5, font: regular, color: rgb(0.2, 0.25, 0.33) });
  p4.drawText('conditions with no unexpected erosion along retaining embankments.', { x: 56, y: 664, size: 11.5, font: regular, color: rgb(0.2, 0.25, 0.33) });
  p4.drawImage(photoAImg, { x: 56, y: 455, width: 240, height: 158 });
  p4.drawImage(photoBImg, { x: 316, y: 455, width: 240, height: 158 });
  p4.drawText('Northern sector vista captured at dusk.', { x: 56, y: 432, size: 9.5, font: regular, color: rgb(0.45, 0.5, 0.58) });
  p4.drawText('Coastal corridor embankment survey.', { x: 316, y: 432, size: 9.5, font: regular, color: rgb(0.45, 0.5, 0.58) });
  p4.drawText('Page 4 of 6  |  Contains 2 images', { x: 56, y: 48, size: 9, font: regular, color: rgb(0.55, 0.6, 0.68) });

  // Page 5: Appendix Table (Pure vector lines + text, no images)
  const p5 = doc.addPage([pageWidth, pageHeight]);
  p5.drawText('5. Appendix: Station Summary Table', { x: 56, y: 720, size: 22, font: bold, color: rgb(0.06, 0.09, 0.16) });
  p5.drawText('Vector-drawn table below contains zero embedded images.', { x: 56, y: 688, size: 11, font: regular, color: rgb(0.45, 0.5, 0.58) });
  const tableRows = [
    ['Station', 'Region', 'Readings', 'Variance'],
    ['ST-01', 'North Ridge', '142', '+0.4 mm'],
    ['ST-02', 'West Basin', '138', '-0.2 mm'],
    ['ST-03', 'Harbor East', '156', '+0.1 mm'],
    ['ST-04', 'South Crest', '129', '+0.6 mm'],
    ['ST-05', 'Central Hub', '164', '0.0 mm'],
  ];
  tableRows.forEach((row, rIdx) => {
    const y = 635 - rIdx * 36;
    if (rIdx === 0) {
      p5.drawRectangle({ x: 56, y: y - 10, width: 500, height: 32, color: rgb(0.95, 0.96, 0.98) });
    }
    p5.drawLine({ start: { x: 56, y: y - 10 }, end: { x: 556, y: y - 10 }, thickness: 0.75, color: rgb(0.85, 0.88, 0.92) });
    row.forEach((cell, cIdx) => {
      p5.drawText(cell, {
        x: 72 + cIdx * 124,
        y: y + 2,
        size: 11,
        font: rIdx === 0 ? bold : regular,
        color: rgb(0.06, 0.09, 0.16),
      });
    });
  });
  p5.drawText('Page 5 of 6  |  Text & vector table only', { x: 56, y: 48, size: 9, font: regular, color: rgb(0.55, 0.6, 0.68) });

  // Page 6: Full-page scanned reference plate (1 large image, no text layer)
  const p6 = doc.addPage([pageWidth, pageHeight]);
  p6.drawImage(scanImg, { x: 18, y: 20, width: 576, height: 752 });

  const bytes = await doc.save();
  return {
    bytes,
    fileName: 'field-operations-sample.pdf',
  };
}
