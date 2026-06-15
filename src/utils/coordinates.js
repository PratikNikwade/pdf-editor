/**
 * Coordinate transformation utilities.
 *
 * PDF uses a bottom-left origin coordinate system.
 * Canvas / Fabric.js uses a top-left origin coordinate system.
 * These helpers convert between the two.
 */

/**
 * Convert PDF coordinates to canvas (Fabric.js) coordinates.
 * @param {number} pdfX   - X in PDF space
 * @param {number} pdfY   - Y in PDF space
 * @param {number} pageHeight - Height of the PDF page in PDF units
 * @param {number} scale  - Viewport scale factor
 * @returns {{ x: number, y: number }}
 */
export function pdfToCanvas(pdfX, pdfY, pageHeight, scale = 1) {
  return {
    x: pdfX * scale,
    y: (pageHeight - pdfY) * scale,
  };
}

/**
 * Convert canvas (Fabric.js) coordinates to PDF coordinates.
 * @param {number} canvasX - X in canvas space
 * @param {number} canvasY - Y in canvas space
 * @param {number} pageHeight - Height of the PDF page in PDF units
 * @param {number} scale  - Viewport scale factor
 * @returns {{ x: number, y: number }}
 */
export function canvasToPdf(canvasX, canvasY, pageHeight, scale = 1) {
  return {
    x: canvasX / scale,
    y: pageHeight - canvasY / scale,
  };
}

/**
 * Scale a dimension from PDF units to canvas pixels.
 */
export function scaleToPx(value, scale = 1) {
  return value * scale;
}

/**
 * Scale a dimension from canvas pixels to PDF units.
 */
export function pxToScale(value, scale = 1) {
  return value / scale;
}
