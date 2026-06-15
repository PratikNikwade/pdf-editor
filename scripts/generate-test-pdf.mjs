// Generate a test PDF using pdf-lib
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import * as fs from 'fs';

async function createTestPDF() {
  const pdfDoc = await PDFDocument.create();
  const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const helveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const timesRoman = await pdfDoc.embedFont(StandardFonts.TimesRoman);

  // Page 1
  const page1 = pdfDoc.addPage([612, 792]);
  
  page1.drawText('Certificate of Achievement', {
    x: 130,
    y: 700,
    size: 28,
    font: helveticaBold,
    color: rgb(0.1, 0.1, 0.5),
  });

  page1.drawText('This certifies that', {
    x: 220,
    y: 620,
    size: 16,
    font: timesRoman,
    color: rgb(0.2, 0.2, 0.2),
  });

  page1.drawText('John Doe', {
    x: 240,
    y: 570,
    size: 24,
    font: helveticaBold,
    color: rgb(0, 0, 0),
  });

  page1.drawText('has successfully completed the course:', {
    x: 180,
    y: 520,
    size: 14,
    font: timesRoman,
    color: rgb(0.3, 0.3, 0.3),
  });

  page1.drawText('Advanced JavaScript Programming', {
    x: 150,
    y: 480,
    size: 18,
    font: helveticaBold,
    color: rgb(0.1, 0.3, 0.6),
  });

  page1.drawText('Date: January 15, 2025', {
    x: 50,
    y: 100,
    size: 12,
    font: helvetica,
    color: rgb(0.4, 0.4, 0.4),
  });

  page1.drawText('Instructor: Dr. Jane Smith', {
    x: 380,
    y: 100,
    size: 12,
    font: helvetica,
    color: rgb(0.4, 0.4, 0.4),
  });

  page1.drawText('Certificate ID: CERT-2025-0042', {
    x: 50,
    y: 70,
    size: 10,
    font: helvetica,
    color: rgb(0.5, 0.5, 0.5),
  });

  // Page 2
  const page2 = pdfDoc.addPage([612, 792]);

  page2.drawText('Course Details', {
    x: 220,
    y: 700,
    size: 24,
    font: helveticaBold,
    color: rgb(0.1, 0.1, 0.5),
  });

  const details = [
    'Duration: 12 weeks (120 hours)',
    'Format: Online / Self-paced',
    'Level: Advanced',
    'Grade: A (95%)',
    '',
    'Topics Covered:',
    '  - ES6+ Features and Syntax',
    '  - Asynchronous Programming',
    '  - Design Patterns',
    '  - Performance Optimization',
    '  - Testing and Debugging',
    '  - Build Tools and Bundlers',
  ];

  let yPos = 640;
  for (const line of details) {
    if (line === '') { yPos -= 15; continue; }
    page2.drawText(line, {
      x: 80,
      y: yPos,
      size: 13,
      font: line.startsWith('  ') ? helvetica : helveticaBold,
      color: rgb(0.2, 0.2, 0.2),
    });
    yPos -= 25;
  }

  const pdfBytes = await pdfDoc.save();
  fs.writeFileSync('public/test.pdf', pdfBytes);
  console.log('Test PDF created at public/test.pdf');
}

createTestPDF().catch(console.error);
