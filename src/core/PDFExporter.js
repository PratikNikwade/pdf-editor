/**
 * PDFExporter — Reconstructs the final PDF using the overlay strategy.
 *
 * Process:
 * 1. Load original PDF bytes via pdf-lib
 * 2. For each page with edits:
 *    a. Draw white rectangles over original text regions that were modified
 *    b. Draw new/replacement text at correct coordinates
 *    c. Embed replacement images at original coords/dimensions
 * 3. Preserve all unedited pages untouched
 * 4. Trigger browser download
 *
 * Coordinate conversion:
 *   Fabric.js uses top-left origin (screen coords)
 *   pdf-lib uses bottom-left origin (PDF coords)
 *   pdfY = pageHeight - fabricY - objectHeight
 */

import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { webFontToPdfLibFont } from '../utils/fontMapper.js';

export class PDFExporter {
  /**
   * Export the final PDF with overlays.
   *
   * @param {ArrayBuffer} originalBytes  - Original PDF bytes
   * @param {Map<number, Array<Object>>} overlaysByPage - Map of page number → overlay objects
   * @param {number} scale - Rendering scale used in the editor
   * @returns {Promise<Uint8Array>} Final PDF bytes
   */
  async exportPDF(originalBytes, overlaysByPage, scale) {
    const pdfDoc = await PDFDocument.load(originalBytes, { ignoreEncryption: true });
    const pages = pdfDoc.getPages();

    // Pre-embed standard fonts we might need
    const fonts = {
      [StandardFonts.Helvetica]: await pdfDoc.embedFont(StandardFonts.Helvetica),
      [StandardFonts.HelveticaBold]: await pdfDoc.embedFont(StandardFonts.HelveticaBold),
      [StandardFonts.HelveticaOblique]: await pdfDoc.embedFont(StandardFonts.HelveticaOblique),
      [StandardFonts.HelveticaBoldOblique]: await pdfDoc.embedFont(StandardFonts.HelveticaBoldOblique),
      [StandardFonts.TimesRoman]: await pdfDoc.embedFont(StandardFonts.TimesRoman),
      [StandardFonts.TimesRomanBold]: await pdfDoc.embedFont(StandardFonts.TimesRomanBold),
      [StandardFonts.TimesRomanItalic]: await pdfDoc.embedFont(StandardFonts.TimesRomanItalic),
      [StandardFonts.TimesRomanBoldItalic]: await pdfDoc.embedFont(StandardFonts.TimesRomanBoldItalic),
      [StandardFonts.Courier]: await pdfDoc.embedFont(StandardFonts.Courier),
      [StandardFonts.CourierBold]: await pdfDoc.embedFont(StandardFonts.CourierBold),
      [StandardFonts.CourierOblique]: await pdfDoc.embedFont(StandardFonts.CourierOblique),
      [StandardFonts.CourierBoldOblique]: await pdfDoc.embedFont(StandardFonts.CourierBoldOblique),
    };

    for (const [pageNum, overlays] of overlaysByPage.entries()) {
      if (pageNum < 1 || pageNum > pages.length) continue;

      const page = pages[pageNum - 1];
      const { width: pageWidth, height: pageHeight } = page.getSize();

      for (const overlay of overlays) {
        if (overlay.objectType === 'text') {
          await this._drawTextOverlay(page, overlay, pageHeight, scale, fonts, pdfDoc);
        } else if (overlay.objectType === 'image') {
          await this._drawImageOverlay(page, overlay, pageHeight, scale, pdfDoc);
        }
      }
    }

    return pdfDoc.save();
  }

  /**
   * Draw a text overlay onto a PDF page.
   * - First covers the original area with a white rectangle
   * - Then draws the new text
   * @private
   */
  async _drawTextOverlay(page, overlay, pageHeight, scale, fonts, pdfDoc) {
    // If this is a modified extracted text, cover the original area first
    if (overlay.original) {
      const maskX = overlay.original.x / scale;
      const maskWidth = overlay.original.width / scale;
      const maskHeight = overlay.original.height / scale;
      const maskY = pageHeight - overlay.original.y / scale - maskHeight;

      page.drawRectangle({
        x: maskX - 1,
        y: maskY - 1,
        width: maskWidth + 2,
        height: maskHeight + 2,
        color: rgb(1, 1, 1), // white
        borderWidth: 0,
      });
    }

    // Determine the font
    const isBold = overlay.fontWeight === 'bold' || overlay.fontWeight >= 700;
    const isItalic = overlay.fontStyle === 'italic';
    const fontKey = webFontToPdfLibFont(overlay.fontFamily, isBold, isItalic);
    const font = fonts[fontKey] || fonts[StandardFonts.Helvetica];

    // Convert canvas coordinates to PDF coordinates
    const textX = overlay.left / scale;
    const fontSize = (overlay.fontSize || 12) / scale;
    const textY = pageHeight - overlay.top / scale - fontSize;

    // Parse fill color
    const color = this._parseColor(overlay.fill || '#000000');

    // Handle multi-line text
    const lines = (overlay.content || '').split('\n');
    const lineHeight = fontSize * 1.2;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim()) continue;

      // Filter out characters not supported by the standard font
      const safeText = this._sanitizeText(line, font);

      try {
        page.drawText(safeText, {
          x: textX,
          y: textY - i * lineHeight,
          size: fontSize,
          font,
          color,
        });
      } catch (err) {
        console.warn(`Failed to draw text "${safeText}":`, err);
        // Fallback: try with basic Helvetica and simple text
        try {
          page.drawText(line.replace(/[^\x20-\x7E]/g, '?'), {
            x: textX,
            y: textY - i * lineHeight,
            size: fontSize,
            font: fonts[StandardFonts.Helvetica],
            color,
          });
        } catch (e2) {
          console.warn('Fallback text draw also failed:', e2);
        }
      }
    }
  }

  /**
   * Draw an image overlay onto a PDF page.
   * @private
   */
  async _drawImageOverlay(page, overlay, pageHeight, scale, pdfDoc) {
    // Cover original area with white if this is a replacement
    if (overlay.original) {
      const maskX = overlay.original.x / scale;
      const maskWidth = overlay.original.width / scale;
      const maskHeight = overlay.original.height / scale;
      const maskY = pageHeight - overlay.original.y / scale - maskHeight;

      page.drawRectangle({
        x: maskX - 1,
        y: maskY - 1,
        width: maskWidth + 2,
        height: maskHeight + 2,
        color: rgb(1, 1, 1),
        borderWidth: 0,
      });
    }

    if (!overlay.src) return;

    try {
      // Fetch the image data
      const response = await fetch(overlay.src);
      const imageBytes = new Uint8Array(await response.arrayBuffer());

      // Determine image type and embed
      let image;
      const src = overlay.src.toLowerCase();
      if (src.includes('png') || src.startsWith('data:image/png')) {
        image = await pdfDoc.embedPng(imageBytes);
      } else {
        image = await pdfDoc.embedJpg(imageBytes);
      }

      const imgWidth = overlay.width / scale;
      const imgHeight = overlay.height / scale;
      const imgX = overlay.left / scale;
      const imgY = pageHeight - overlay.top / scale - imgHeight;

      page.drawImage(image, {
        x: imgX,
        y: imgY,
        width: imgWidth,
        height: imgHeight,
      });
    } catch (err) {
      console.warn('Failed to embed image:', err);
    }
  }

  /**
   * Parse a CSS color string to pdf-lib rgb().
   * @private
   */
  _parseColor(colorStr) {
    if (!colorStr || colorStr === 'transparent') return rgb(0, 0, 0);

    // Hex color
    if (colorStr.startsWith('#')) {
      const hex = colorStr.slice(1);
      const r = parseInt(hex.substring(0, 2), 16) / 255;
      const g = parseInt(hex.substring(2, 4), 16) / 255;
      const b = parseInt(hex.substring(4, 6), 16) / 255;
      return rgb(r, g, b);
    }

    // rgb() / rgba()
    const match = colorStr.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
    if (match) {
      return rgb(
        parseInt(match[1]) / 255,
        parseInt(match[2]) / 255,
        parseInt(match[3]) / 255,
      );
    }

    return rgb(0, 0, 0);
  }

  /**
   * Remove characters that the standard font cannot encode.
   * @private
   */
  _sanitizeText(text, font) {
    // Try to encode each character; replace unsupported ones
    let result = '';
    for (const char of text) {
      try {
        font.encodeText(char);
        result += char;
      } catch {
        result += '?';
      }
    }
    return result;
  }

  /**
   * Trigger a browser download of the PDF bytes.
   * @param {Uint8Array} pdfBytes
   * @param {string} [filename='edited.pdf']
   */
  static download(pdfBytes, filename = 'edited.pdf') {
    const blob = new Blob([pdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
