/**
 * TextExtractor — Extracts text elements with metadata from PDF pages.
 *
 * Uses PDF.js getTextContent() to pull text items with coordinates,
 * font names, and estimated sizes. Transforms coordinates from
 * PDF space (bottom-left origin) to canvas space (top-left origin).
 */

import { pdfFontToWebFont, isBold, isItalic } from '../utils/fontMapper.js';

let _idCounter = 0;

/**
 * Reset the ID counter (useful between PDF loads).
 */
export function resetIdCounter() {
  _idCounter = 0;
}

/**
 * Generate a unique element ID.
 */
function nextId() {
  _idCounter++;
  return `txt_${String(_idCounter).padStart(4, '0')}`;
}

/**
 * Extract text elements from a single PDF page.
 *
 * @param {import('pdfjs-dist').PDFPageProxy} page - The PDF page proxy
 * @param {number} pageNum   - 1-indexed page number
 * @param {number} scale     - Rendering scale
 * @returns {Promise<Array<Object>>} Array of extracted text element objects
 */
export async function extractTextFromPage(page, pageNum, scale) {
  const viewport = page.getViewport({ scale });
  const textContent = await page.getTextContent();

  const elements = [];

  for (const item of textContent.items) {
    // Skip empty strings
    if (!item.str || item.str.trim() === '') continue;

    const tx = item.transform;

    // transform is [scaleX, skewX, skewY, scaleY, translateX, translateY]
    // tx[4] = X position in PDF units, tx[5] = Y position in PDF units
    // tx[0] = scaleX (can approximate font size), tx[3] = scaleY

    // Font size estimation from the transform matrix
    const fontSize = Math.abs(tx[3]) || Math.abs(tx[0]) || 12;

    // Convert PDF coordinates (bottom-left) to canvas coordinates (top-left)
    const pdfX = tx[4];
    const pdfY = tx[5];
    const canvasX = pdfX * scale;
    const canvasY = (viewport.height / scale - pdfY) * scale - fontSize * scale;

    // Get font metadata from styles
    const fontName = item.fontName || '';
    const styleEntry = textContent.styles?.[fontName];
    const fontFamily = styleEntry?.fontFamily || fontName;

    const element = {
      id: nextId(),
      type: 'text',
      content: item.str,
      x: canvasX,
      y: canvasY,
      width: item.width * scale,
      height: fontSize * scale * 1.2, // approximate line height
      font: pdfFontToWebFont(fontFamily),
      fontRaw: fontFamily,
      size: fontSize * scale,
      color: '#000000', // PDF.js doesn't expose color in getTextContent
      page: pageNum,
      bold: isBold(fontFamily),
      italic: isItalic(fontFamily),
      // Store original PDF-unit values for export
      _pdfX: pdfX,
      _pdfY: pdfY,
      _pdfFontSize: fontSize,
      _pdfWidth: item.width,
    };

    elements.push(element);
  }

  return elements;
}

/**
 * Group nearby text elements into logical blocks.
 *
 * Text items on the same line (similar Y) with small X gaps
 * are merged into a single block for easier editing.
 *
 * @param {Array<Object>} elements
 * @param {number} [lineThreshold=4]  - Max Y-difference to consider same line
 * @param {number} [gapThreshold=8]   - Max X-gap to consider continuous text
 * @returns {Array<Object>}
 */
export function groupTextElements(elements, lineThreshold = 4, gapThreshold = 8) {
  if (elements.length === 0) return [];

  // Sort by Y (top to bottom), then X (left to right)
  const sorted = [...elements].sort((a, b) => {
    const dy = a.y - b.y;
    if (Math.abs(dy) > lineThreshold) return dy;
    return a.x - b.x;
  });

  const groups = [];
  let currentGroup = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const prev = currentGroup[currentGroup.length - 1];
    const curr = sorted[i];

    const sameLineY = Math.abs(curr.y - prev.y) <= lineThreshold;
    const closeX = curr.x <= prev.x + prev.width + gapThreshold;
    const sameFont = curr.size === prev.size;

    if (sameLineY && closeX && sameFont) {
      currentGroup.push(curr);
    } else {
      groups.push(currentGroup);
      currentGroup = [curr];
    }
  }
  groups.push(currentGroup);

  // Merge each group into a single element
  return groups.map((group) => {
    if (group.length === 1) return group[0];

    const first = group[0];
    const last = group[group.length - 1];
    const content = group.map((el) => el.content).join('');

    return {
      ...first,
      id: first.id,
      content,
      width: last.x + last.width - first.x,
      _pdfWidth: last._pdfX + last._pdfWidth - first._pdfX,
    };
  });
}
