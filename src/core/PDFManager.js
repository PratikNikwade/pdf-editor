/**
 * PDFManager — Handles PDF loading, rendering, and page management.
 *
 * Uses pdfjs-dist for parsing and rendering PDF pages to canvas elements.
 * Stores the original PDF bytes for later reconstruction via pdf-lib.
 */

import * as pdfjsLib from 'pdfjs-dist';

// Configure the PDF.js worker.
// Use the bundled worker from pdfjs-dist.
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.mjs',
  import.meta.url,
).toString();

export class PDFManager {
  constructor() {
    /** @type {pdfjsLib.PDFDocumentProxy | null} */
    this._doc = null;
    /** @type {ArrayBuffer | null} */
    this._originalBytes = null;
    /** @type {number} */
    this._pageCount = 0;
    /** @type {number} */
    this._currentPage = 1;
    /** @type {number} */
    this._scale = 1.5;
    /** @type {Map<number, { width: number, height: number }>} */
    this._pageSizes = new Map();
  }

  /**
   * Load a PDF from an ArrayBuffer.
   * @param {ArrayBuffer} arrayBuffer
   */
  async loadPDF(arrayBuffer) {
    this._originalBytes = arrayBuffer.slice(0); // keep a copy
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
    this._doc = await loadingTask.promise;
    this._pageCount = this._doc.numPages;
    this._currentPage = 1;

    // Pre-fetch page sizes
    for (let i = 1; i <= this._pageCount; i++) {
      const page = await this._doc.getPage(i);
      const vp = page.getViewport({ scale: 1 });
      this._pageSizes.set(i, { width: vp.width, height: vp.height });
    }
  }

  /**
   * Render a specific page onto a canvas element.
   * @param {number} pageNum  - 1-indexed page number
   * @param {HTMLCanvasElement} canvas
   * @param {number} [scale]  - optional override scale
   * @returns {{ width: number, height: number, viewport: object }}
   */
  async renderPage(pageNum, canvas, scale) {
    if (!this._doc) throw new Error('No PDF loaded');
    const s = scale ?? this._scale;
    const page = await this._doc.getPage(pageNum);
    const viewport = page.getViewport({ scale: s });

    canvas.width = viewport.width;
    canvas.height = viewport.height;

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport }).promise;

    return {
      width: viewport.width,
      height: viewport.height,
      viewport,
    };
  }

  /**
   * Get the internal PDFPageProxy for text extraction.
   * @param {number} pageNum
   */
  async getPage(pageNum) {
    if (!this._doc) throw new Error('No PDF loaded');
    return this._doc.getPage(pageNum);
  }

  /** Total number of pages */
  getPageCount() {
    return this._pageCount;
  }

  /** Currently active page (1-indexed) */
  getCurrentPage() {
    return this._currentPage;
  }

  setCurrentPage(num) {
    this._currentPage = Math.max(1, Math.min(num, this._pageCount));
  }

  /** Current rendering scale */
  getScale() {
    return this._scale;
  }

  setScale(s) {
    this._scale = s;
  }

  /** Page size in PDF units (unscaled) */
  getPageSize(pageNum) {
    return this._pageSizes.get(pageNum) || { width: 612, height: 792 };
  }

  /** Original PDF bytes for pdf-lib reconstruction */
  getOriginalBytes() {
    return this._originalBytes;
  }

  /** Whether a PDF is currently loaded */
  isLoaded() {
    return this._doc !== null;
  }

  /** Clean up */
  destroy() {
    if (this._doc) {
      this._doc.destroy();
      this._doc = null;
    }
    this._originalBytes = null;
    this._pageCount = 0;
    this._pageSizes.clear();
  }
}
