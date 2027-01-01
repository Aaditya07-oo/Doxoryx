import { PDFDocument, StandardFonts, rgb } from '@cantoo/pdf-lib';

export async function generateSamplePdfFile(
  filename = 'Doxoryx-Sample-Report.pdf'
): Promise<File> {
  const doc = await PDFDocument.create();
  doc.setTitle('Doxoryx — Quarterly Operations Brief');
  doc.setAuthor('Doxoryx Demo Author');
  doc.setSubject('Sample multi-page vector PDF for testing Doxoryx tools');
  doc.setKeywords(['Doxoryx', 'Sample', 'Quarterly Brief', 'Client-Side']);
  doc.setCreator('Doxoryx Web Engine');
  doc.setProducer('Doxoryx (@cantoo/pdf-lib)');
  doc.setCreationDate(new Date());
  doc.setModificationDate(new Date());

  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const mono = await doc.embedFont(StandardFonts.Courier);

  const blue = rgb(0.145, 0.388, 0.922);
  const purple = rgb(0.486, 0.227, 0.929);
  const ink = rgb(0.059, 0.09, 0.165);
  const muted = rgb(0.392, 0.455, 0.545);
  const bgLight = rgb(0.973, 0.98, 0.988);
  const line = rgb(0.886, 0.91, 0.941);

  // Page 1 — Cover & Executive Summary
  const p1 = doc.addPage([595.28, 841.89]); // A4
  const { width: w, height: h } = p1.getSize();

  p1.drawRectangle({ x: 0, y: h - 10, width: w, height: 10, color: blue });
  p1.drawRectangle({ x: w * 0.65, y: h - 10, width: w * 0.35, height: 10, color: purple });

  p1.drawText('DOXORYX  |  SAMPLE DOCUMENT', {
    x: 48,
    y: h - 56,
    size: 9,
    font: sansBold,
    color: blue,
  });
  p1.drawText('Quarterly Operations Brief', {
    x: 48,
    y: h - 98,
    size: 28,
    font: sansBold,
    color: ink,
  });
  p1.drawText('Private Client-Side Document Architecture — Q4 Overview', {
    x: 48,
    y: h - 124,
    size: 13,
    font: sans,
    color: muted,
  });
  p1.drawLine({
    start: { x: 48, y: h - 146 },
    end: { x: w - 48, y: h - 146 },
    thickness: 1,
    color: line,
  });

  // KPI cards row
  const kpis = [
    { label: 'DOCUMENT TOOLS', value: '27 Tools', accent: blue },
    { label: 'SERVER UPLOADS', value: '0 Bytes', accent: purple },
    { label: 'ENCRYPTION SPEC', value: 'AES-256', accent: rgb(0.31, 0.275, 0.898) },
  ];
  kpis.forEach((k, idx) => {
    const cx = 48 + idx * 170;
    const cy = h - 246;
    p1.drawRectangle({
      x: cx,
      y: cy,
      width: 158,
      height: 74,
      color: bgLight,
      borderColor: line,
      borderWidth: 1,
    });
    p1.drawRectangle({ x: cx, y: cy + 71, width: 158, height: 3, color: k.accent });
    p1.drawText(k.label, { x: cx + 14, y: cy + 48, size: 7.5, font: sansBold, color: muted });
    p1.drawText(k.value, { x: cx + 14, y: cy + 20, size: 19, font: sansBold, color: ink });
  });

  p1.drawText('1. Executive Summary', {
    x: 48,
    y: h - 296,
    size: 15,
    font: sansBold,
    color: ink,
  });
  const body1 = [
    'This sample document demonstrates how Doxoryx processes multi-page documents',
    'entirely inside your browser without uploading sensitive data to remote servers.',
    'You can use this file to test merging, splitting, extracting pages, rotating, reordering,',
    'adding watermarks, inserting page numbers, highlighting text, signing, compressing,',
    'encrypting with AES-256 passwords, converting to images or DOCX, and scrubbing metadata.',
  ];
  body1.forEach((ln, i) => {
    p1.drawText(ln, { x: 48, y: h - 322 - i * 18, size: 10.5, font: sans, color: rgb(0.2, 0.25, 0.33) });
  });

  p1.drawText('2. Key Performance Notes', {
    x: 48,
    y: h - 446,
    size: 15,
    font: sansBold,
    color: ink,
  });

  const rows = [
    ['Workflow Category', 'Capabilities Included', 'Processing Mode'],
    ['Organize PDF', 'Merge, Split, Remove, Extract, Rotate, Reorder', '100% Local'],
    ['Edit PDF', 'Text, Highlight, Draw, Images, Sign, Watermark', '100% Local'],
    ['Convert PDF', 'JPG/PNG <-> PDF, Word (.docx) <-> PDF', '100% Local'],
    ['Optimize PDF', 'Compress, Repair xref, Flatten Forms', '100% Local'],
    ['PDF Security', 'AES-256 Protect, Unlock, Metadata Scrub', '100% Local'],
  ];

  rows.forEach((r, idx) => {
    const ry = h - 486 - idx * 30;
    p1.drawRectangle({
      x: 48,
      y: ry - 6,
      width: w - 96,
      height: 28,
      color: idx === 0 ? rgb(0.93, 0.95, 1) : idx % 2 === 0 ? bgLight : rgb(1, 1, 1),
      borderColor: line,
      borderWidth: 0.7,
    });
    const font = idx === 0 ? sansBold : sans;
    const color = idx === 0 ? ink : rgb(0.25, 0.3, 0.38);
    p1.drawText(r[0], { x: 58, y: ry + 4, size: 9.2, font, color });
    p1.drawText(r[1], { x: 185, y: ry + 4, size: 9.2, font, color });
    p1.drawText(r[2], { x: 462, y: ry + 4, size: 9.2, font: idx === 0 ? sansBold : mono, color: idx === 0 ? ink : blue });
  });

  p1.drawText('Test highlight or annotation tools on this sample page.', {
    x: 48,
    y: 120,
    size: 10,
    font: sansBold,
    color: purple,
  });
  p1.drawText('Sample PDF generated locally inside your browser session — Page 1 of 3', {
    x: 48,
    y: 38,
    size: 8.5,
    font: sans,
    color: muted,
  });

  // Page 2 — Technical Architecture & Checklist
  const p2 = doc.addPage([595.28, 841.89]);
  p2.drawRectangle({ x: 0, y: h - 6, width: w, height: 6, color: purple });
  p2.drawText('SECTION 02  —  PRIVACY & SECURITY SPECIFICATIONS', {
    x: 48,
    y: h - 54,
    size: 9,
    font: sansBold,
    color: purple,
  });
  p2.drawText('Zero-Upload Document Architecture', {
    x: 48,
    y: h - 88,
    size: 22,
    font: sansBold,
    color: ink,
  });
  p2.drawLine({
    start: { x: 48, y: h - 106 },
    end: { x: w - 48, y: h - 106 },
    thickness: 1,
    color: line,
  });

  const sections = [
    {
      heading: 'Local Rendering & Parsing',
      text: 'All preview thumbnails, interactive editor zooms, and page rasterizations are handled directly by Mozilla PDF.js running inside a dedicated Web Worker thread on your device.',
    },
    {
      heading: 'Standards-Compliant Manipulation',
      text: 'Structural edits — merging, splitting, rotating, reordering, watermarking, flattening, and AES-256 encryption — are executed using @cantoo/pdf-lib without altering visual fidelity.',
    },
    {
      heading: 'Metadata Transparency & Hygiene',
      text: 'Before stripping metadata, Doxoryx inspects Title, Author, Subject, Keywords, Creator, Producer, CreationDate, ModificationDate, and embedded XMP XML streams so you can verify removal.',
    },
    {
      heading: 'Mobile & Capacitor Readiness',
      text: 'Processing modules are cleanly separated from React UI components with zero server dependencies, making future Android packaging for Google Play straightforward.',
    },
  ];

  let curY = h - 150;
  sections.forEach((sec) => {
    p2.drawRectangle({ x: 48, y: curY - 58, width: 4, height: 68, color: blue });
    p2.drawText(sec.heading, { x: 64, y: curY - 2, size: 12.5, font: sansBold, color: ink });
    const words = sec.text.split(' ');
    const lines: string[] = [];
    let current = '';
    words.forEach((wd) => {
      if ((current + ' ' + wd).trim().length > 78) {
        lines.push(current.trim());
        current = wd;
      } else {
        current += ' ' + wd;
      }
    });
    if (current.trim()) lines.push(current.trim());
    lines.forEach((l, li) => {
      p2.drawText(l, { x: 64, y: curY - 22 - li * 16, size: 10, font: sans, color: rgb(0.25, 0.3, 0.38) });
    });
    curY -= 104;
  });

  p2.drawRectangle({
    x: 48,
    y: 120,
    width: w - 96,
    height: 112,
    color: bgLight,
    borderColor: line,
    borderWidth: 1,
  });
  p2.drawText('REVIEWER NOTES AREA (TRY ADD TEXT OR DRAW HERE)', {
    x: 64,
    y: 204,
    size: 8.5,
    font: sansBold,
    color: blue,
  });
  p2.drawLine({ start: { x: 64, y: 174 }, end: { x: w - 64, y: 174 }, thickness: 0.7, color: line });
  p2.drawLine({ start: { x: 64, y: 148 }, end: { x: w - 64, y: 148 }, thickness: 0.7, color: line });

  p2.drawText('Sample PDF generated locally inside your browser session — Page 2 of 3', {
    x: 48,
    y: 38,
    size: 8.5,
    font: sans,
    color: muted,
  });

  // Page 3 — Sign-off & Approval Form
  const p3 = doc.addPage([595.28, 841.89]);
  p3.drawRectangle({ x: 0, y: h - 6, width: w, height: 6, color: blue });
  p3.drawText('SECTION 03  —  APPROVAL & SIGNATURE PAGE', {
    x: 48,
    y: h - 54,
    size: 9,
    font: sansBold,
    color: blue,
  });
  p3.drawText('Document Sign-Off Sheet', {
    x: 48,
    y: h - 88,
    size: 22,
    font: sansBold,
    color: ink,
  });
  p3.drawText('Use the Sign PDF or Studio Editor tool to place a handwritten or typed signature below.', {
    x: 48,
    y: h - 114,
    size: 10.5,
    font: sans,
    color: muted,
  });

  p3.drawRectangle({
    x: 48,
    y: h - 340,
    width: w - 96,
    height: 190,
    color: rgb(1, 1, 1),
    borderColor: line,
    borderWidth: 1,
  });
  p3.drawText('Prepared By:', { x: 70, y: h - 188, size: 9, font: sansBold, color: muted });
  p3.drawText('Doxoryx Architecture Team', { x: 70, y: h - 208, size: 12, font: sansBold, color: ink });

  p3.drawText('Date:', { x: 350, y: h - 188, size: 9, font: sansBold, color: muted });
  p3.drawText(new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }), {
    x: 350,
    y: h - 208,
    size: 11,
    font: sans,
    color: ink,
  });

  p3.drawText('Authorized Signature', { x: 70, y: h - 252, size: 9, font: sansBold, color: muted });
  p3.drawLine({
    start: { x: 70, y: h - 310 },
    end: { x: 310, y: h - 310 },
    thickness: 1.2,
    color: ink,
  });
  p3.drawText('Sign above line', { x: 70, y: h - 324, size: 8, font: sans, color: muted });

  p3.drawText('Initials', { x: 350, y: h - 252, size: 9, font: sansBold, color: muted });
  p3.drawLine({
    start: { x: 350, y: h - 310 },
    end: { x: w - 70, y: h - 310 },
    thickness: 1.2,
    color: ink,
  });
  p3.drawText('Date / Initials', { x: 350, y: h - 324, size: 8, font: sans, color: muted });

  p3.drawText('Sample PDF generated locally inside your browser session — Page 3 of 3', {
    x: 48,
    y: 38,
    size: 8.5,
    font: sans,
    color: muted,
  });

  const bytes = await doc.save();
  return new File([bytes as BlobPart], filename, { type: 'application/pdf' });
}
