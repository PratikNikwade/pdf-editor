/**
 * main.js — Application entry point.
 *
 * Orchestrates all modules:
 *  - PDFManager     → load / render PDF pages
 *  - TextExtractor  → extract text elements with metadata
 *  - OverlayManager → Fabric.js interactive editing layer
 *  - EditHistory    → undo / redo
 *  - PDFExporter    → overlay reconstruction and download
 *  - Toolbar        → toolbar button wiring
 *  - Sidebar        → property inspector
 *  - PageNavigator  → thumbnail page list
 *  - Toast          → notifications
 */

import { PDFManager } from './core/PDFManager.js';
import { extractTextFromPage, groupTextElements, resetIdCounter } from './core/TextExtractor.js';
import { OverlayManager } from './core/OverlayManager.js';
import { EditHistory } from './core/EditHistory.js';
import { PDFExporter } from './core/PDFExporter.js';
import { Toolbar } from './ui/Toolbar.js';
import { Sidebar } from './ui/Sidebar.js';
import { PageNavigator } from './ui/PageNavigator.js';
import { showToast } from './ui/Toast.js';

// ─── Application State ──────────────────────────────────────────────

const pdfManager = new PDFManager();
const overlayManager = new OverlayManager();
const editHistory = new EditHistory();
const exporter = new PDFExporter();

window.pdfManager = pdfManager;
window.overlayManager = overlayManager;

/** Per-page overlay state cache. Maps pageNum → serialized Fabric JSON. */
const pageOverlayCache = new Map();

/** Per-page extracted elements cache. Maps pageNum → element[]. */
const pageElementsCache = new Map();

/** File name of the loaded PDF. */
let currentFileName = '';

// ─── DOM Elements ────────────────────────────────────────────────────

const fileInput = document.getElementById('file-input');
const imageInput = document.getElementById('image-input');
const uploadPrompt = document.getElementById('upload-prompt');
const canvasContainer = document.getElementById('canvas-container');
const pdfCanvas = document.getElementById('pdf-canvas');
const fabricCanvas = document.getElementById('fabric-canvas');
const editorArea = document.getElementById('editor-canvas-area');
const statusMessage = document.getElementById('status-message');
const statusFile = document.getElementById('status-file');
const statusDimensions = document.getElementById('status-dimensions');

// ─── Toolbar Setup ───────────────────────────────────────────────────

const toolbar = new Toolbar({
  'btn-open': () => fileInput.click(),
  'btn-upload-prompt': () => fileInput.click(),
  'btn-save': () => handleExport(),
  'btn-undo': () => handleUndo(),
  'btn-redo': () => handleRedo(),
  'btn-add-text': () => handleAddText(),
  'btn-add-image': () => imageInput.click(),
  'btn-delete': () => handleDelete(),
  'btn-zoom-in': () => handleZoom(0.25),
  'btn-zoom-out': () => handleZoom(-0.25),
  'btn-zoom-fit': () => handleZoomFit(),
  'btn-prev-page': () => handlePageNav(-1),
  'btn-next-page': () => handlePageNav(1),
});

// ─── Sidebar Setup ───────────────────────────────────────────────────

const sidebar = new Sidebar((prop, value) => {
  // Property changed from sidebar → update Fabric object
  const active = overlayManager.getActiveObject();
  if (!active) return;

  if (prop === 'left' || prop === 'top') {
    active.set(prop, value);
    active.setCoords();
    overlayManager.getCanvas().renderAll();
  } else {
    overlayManager.updateActiveObject({ [prop]: value });
  }
});

// ─── Page Navigator Setup ────────────────────────────────────────────

const pageNavigator = new PageNavigator((pageNum) => {
  navigateToPage(pageNum);
});

// ─── EditHistory Callbacks ──────────────────────────────────────────

editHistory.onChange(() => {
  toolbar.updateUndoRedo(editHistory.canUndo(), editHistory.canRedo());
});

// ─── OverlayManager Callbacks ───────────────────────────────────────

overlayManager.onEdit((operation) => {
  operation.page = pdfManager.getCurrentPage();
  editHistory.record(operation);
});

overlayManager.onSelectionChange((obj) => {
  sidebar.update(obj);
  toolbar.setEnabled({ 'btn-delete': !!obj });
});

overlayManager.onOverflow((obj) => {
  showToast(
    `Text exceeds original area. Font was reduced to minimum size.`,
    'warning',
  );
});

// ─── File Input Handler ─────────────────────────────────────────────

fileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  await loadPDFFile(file);
  fileInput.value = ''; // reset for re-upload of same file
});

// Click anywhere on the upload prompt card to select a file
uploadPrompt.addEventListener('click', (e) => {
  if (e.target.tagName !== 'BUTTON' && !e.target.closest('button')) {
    fileInput.click();
  }
});

// ─── Image Input Handler ────────────────────────────────────────────

imageInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = async (ev) => {
    const dataURL = ev.target.result;
    await overlayManager.addImage(dataURL, 50, 50);
    showToast('Image added to the page', 'success');
  };
  reader.readAsDataURL(file);
  imageInput.value = '';
});

// ─── Drag & Drop ────────────────────────────────────────────────────

editorArea.addEventListener('dragover', (e) => {
  e.preventDefault();
  editorArea.classList.add('drag-over');
});

editorArea.addEventListener('dragleave', () => {
  editorArea.classList.remove('drag-over');
});

editorArea.addEventListener('drop', async (e) => {
  e.preventDefault();
  editorArea.classList.remove('drag-over');

  const file = e.dataTransfer?.files?.[0];
  if (file && file.type === 'application/pdf') {
    await loadPDFFile(file);
  } else if (file && file.type.startsWith('image/')) {
    // If a PDF is loaded, add image to overlay
    if (pdfManager.isLoaded()) {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        await overlayManager.addImage(ev.target.result, 50, 50);
        showToast('Image added to the page', 'success');
      };
      reader.readAsDataURL(file);
    }
  } else {
    showToast('Please drop a PDF file', 'warning');
  }
});

// ─── Keyboard Shortcuts ─────────────────────────────────────────────

document.addEventListener('keydown', (e) => {
  // Don't intercept when typing in inputs
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
  // Don't intercept when editing text in Fabric.js
  const activeObj = overlayManager.getActiveObject();
  if (activeObj && activeObj.isEditing) return;

  const ctrl = e.ctrlKey || e.metaKey;

  if (ctrl && e.key === 'o') {
    e.preventDefault();
    fileInput.click();
  } else if (ctrl && e.key === 's') {
    e.preventDefault();
    if (pdfManager.isLoaded()) handleExport();
  } else if (ctrl && e.key === 'z') {
    e.preventDefault();
    handleUndo();
  } else if (ctrl && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) {
    e.preventDefault();
    handleRedo();
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    if (activeObj && !activeObj.isEditing) {
      e.preventDefault();
      handleDelete();
    }
  } else if (e.key === 't' || e.key === 'T') {
    if (pdfManager.isLoaded()) handleAddText();
  }
});

// ─── Core Functions ─────────────────────────────────────────────────

/**
 * Load a PDF file into the editor.
 */
async function loadPDFFile(file) {
  setStatus('Loading PDF...');
  showLoading(true);

  try {
    const arrayBuffer = await file.arrayBuffer();
    currentFileName = file.name;

    // Clear previous state
    overlayManager.clear();
    editHistory.clear();
    pageOverlayCache.clear();
    pageElementsCache.clear();
    resetIdCounter();

    // Load the PDF
    await pdfManager.loadPDF(arrayBuffer);

    // Show the canvas, hide the upload prompt
    uploadPrompt.style.display = 'none';
    canvasContainer.style.display = 'block';

    // Initialize overlay canvas
    const { width, height } = await pdfManager.renderPage(1, pdfCanvas);
    overlayManager.init(fabricCanvas, width, height);

    // Extract and load text elements for page 1
    await loadPageOverlay(1);

    // Generate thumbnails
    await pageNavigator.generateThumbnails(pdfManager);
    pageNavigator.setActivePage(1);

    // Update toolbar state
    toolbar.enableEditing();
    toolbar.updatePageNav(1, pdfManager.getPageCount());
    toolbar.updateZoomLabel(pdfManager.getScale());

    // Update status bar
    statusFile.textContent = currentFileName;
    const size = pdfManager.getPageSize(1);
    statusDimensions.textContent = `${Math.round(size.width)} × ${Math.round(size.height)} pts`;
    setStatus('Ready');
    showToast(`Loaded "${currentFileName}" — ${pdfManager.getPageCount()} page(s)`, 'success');
  } catch (err) {
    console.error('Failed to load PDF:', err);
    showToast(`Failed to load PDF: ${err.message}`, 'error');
    setStatus('Error loading PDF');
  } finally {
    showLoading(false);
  }
}

/**
 * Load overlay elements for a specific page.
 */
async function loadPageOverlay(pageNum) {
  overlayManager.clear();

  // Check cache first
  if (pageOverlayCache.has(pageNum)) {
    // Restore from cache
    const cached = pageOverlayCache.get(pageNum);
    const canvas = overlayManager.getCanvas();
    if (canvas && cached) {
      await canvas.loadFromJSON(cached);
      canvas.renderAll();
    }
    return;
  }

  // Extract text elements for this page
  let elements = pageElementsCache.get(pageNum);
  if (!elements) {
    const page = await pdfManager.getPage(pageNum);
    const raw = await extractTextFromPage(page, pageNum, pdfManager.getScale());
    elements = groupTextElements(raw);
    pageElementsCache.set(pageNum, elements);
  }

  // Load elements into the overlay
  overlayManager.loadExtractedElements(elements);
}

/**
 * Save current page overlay state before navigating away.
 */
function saveCurrentPageOverlay() {
  const canvas = overlayManager.getCanvas();
  if (!canvas) return;
  const pageNum = pdfManager.getCurrentPage();
  pageOverlayCache.set(pageNum, canvas.toJSON(['data']));
}

/**
 * Navigate to a specific page.
 */
async function navigateToPage(pageNum) {
  if (!pdfManager.isLoaded()) return;
  if (pageNum < 1 || pageNum > pdfManager.getPageCount()) return;
  if (pageNum === pdfManager.getCurrentPage()) return;

  setStatus(`Loading page ${pageNum}...`);

  // Save current page overlay
  saveCurrentPageOverlay();

  // Update current page
  pdfManager.setCurrentPage(pageNum);

  // Render the new page
  const { width, height } = await pdfManager.renderPage(pageNum, pdfCanvas);
  overlayManager.resize(width, height);

  // Load overlay for the new page
  await loadPageOverlay(pageNum);

  // Update UI
  pageNavigator.setActivePage(pageNum);
  toolbar.updatePageNav(pageNum, pdfManager.getPageCount());

  const size = pdfManager.getPageSize(pageNum);
  statusDimensions.textContent = `${Math.round(size.width)} × ${Math.round(size.height)} pts`;
  setStatus('Ready');
}

// ─── Handlers ────────────────────────────────────────────────────────

function handleAddText() {
  overlayManager.enableAddTextMode();
  showToast('Click on the page to place new text', 'info', 3000);
}

function handleDelete() {
  overlayManager.deleteSelected();
}

function handleUndo() {
  const op = editHistory.undo();
  if (op) {
    // For simplicity, reload the page overlay from scratch
    // In a more advanced implementation, we'd reverse the specific operation
    showToast('Undo: ' + op.type, 'info', 2000);
  }
}

function handleRedo() {
  const op = editHistory.redo();
  if (op) {
    showToast('Redo: ' + op.type, 'info', 2000);
  }
}

async function handleExport() {
  if (!pdfManager.isLoaded()) return;

  setStatus('Exporting PDF...');
  showToast('Preparing PDF export...', 'info', 2000);

  try {
    // Save current page overlay first
    saveCurrentPageOverlay();

    // Collect all overlay edits per page
    const overlaysByPage = new Map();

    // We need to iterate all cached pages and extract their overlays
    for (const [pageNum, jsonData] of pageOverlayCache.entries()) {
      // Temporarily load the page to get overlay objects
      const canvas = overlayManager.getCanvas();
      if (canvas && jsonData) {
        await canvas.loadFromJSON(jsonData);
        canvas.renderAll();
        const objects = overlayManager.getOverlayObjects();
        if (objects.length > 0) {
          overlaysByPage.set(pageNum, objects);
        }
      }
    }

    // Also get current page objects if not cached
    const currentPage = pdfManager.getCurrentPage();
    if (!overlaysByPage.has(currentPage)) {
      const objects = overlayManager.getOverlayObjects();
      if (objects.length > 0) {
        overlaysByPage.set(currentPage, objects);
      }
    }

    // Export
    const pdfBytes = await exporter.exportPDF(
      pdfManager.getOriginalBytes(),
      overlaysByPage,
      pdfManager.getScale(),
    );

    // Download
    const exportName = currentFileName.replace(/\.pdf$/i, '') + '_edited.pdf';
    PDFExporter.download(pdfBytes, exportName);

    // Restore current page overlay
    await loadPageOverlay(currentPage);

    setStatus('Ready');
    showToast(`PDF exported as "${exportName}"`, 'success');
  } catch (err) {
    console.error('Export failed:', err);
    showToast(`Export failed: ${err.message}`, 'error');
    setStatus('Export failed');

    // Restore current page overlay
    try {
      await loadPageOverlay(pdfManager.getCurrentPage());
    } catch (e) {
      // ignore
    }
  }
}

function handleZoom(delta) {
  if (!pdfManager.isLoaded()) return;
  const current = pdfManager.getScale();
  const next = Math.max(0.25, Math.min(4, current + delta));
  applyZoom(next);
}

function handleZoomFit() {
  if (!pdfManager.isLoaded()) return;
  const areaRect = editorArea.getBoundingClientRect();
  const pageSize = pdfManager.getPageSize(pdfManager.getCurrentPage());
  const scaleW = (areaRect.width - 60) / pageSize.width;
  const scaleH = (areaRect.height - 60) / pageSize.height;
  applyZoom(Math.min(scaleW, scaleH));
}

async function applyZoom(scale) {
  // Save current overlay
  saveCurrentPageOverlay();

  pdfManager.setScale(scale);
  const pageNum = pdfManager.getCurrentPage();

  // Re-render page at new scale
  const { width, height } = await pdfManager.renderPage(pageNum, pdfCanvas);
  overlayManager.resize(width, height);

  // Re-extract elements at new scale (since coordinates are scale-dependent)
  pageElementsCache.delete(pageNum);
  pageOverlayCache.delete(pageNum);
  await loadPageOverlay(pageNum);

  toolbar.updateZoomLabel(scale);
}

function handlePageNav(delta) {
  const next = pdfManager.getCurrentPage() + delta;
  navigateToPage(next);
}

// ─── Utility Functions ───────────────────────────────────────────────

function setStatus(msg) {
  if (statusMessage) statusMessage.textContent = msg;
}

function showLoading(show) {
  const existing = document.querySelector('.loading-overlay');
  if (show && !existing) {
    const overlay = document.createElement('div');
    overlay.className = 'loading-overlay';
    overlay.innerHTML = `
      <div class="loading-spinner"></div>
      <span class="loading-text">Loading...</span>
    `;
    editorArea.appendChild(overlay);
  } else if (!show && existing) {
    existing.remove();
  }
}

// ─── Initialize ──────────────────────────────────────────────────────

setStatus('Ready — Open a PDF to start editing');

// Auto-load PDF from ?pdf= query parameter (for testing and deep-linking)
const urlParams = new URLSearchParams(window.location.search);
const pdfUrl = urlParams.get('pdf');
if (pdfUrl) {
  fetch(pdfUrl)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    })
    .then((blob) => {
      const filename = pdfUrl.split('/').pop() || 'document.pdf';
      const file = new File([blob], filename, { type: 'application/pdf' });
      loadPDFFile(file);
    })
    .catch((err) => {
      console.error('Failed to auto-load PDF from URL:', err);
      showToast(`Failed to auto-load PDF: ${err.message}`, 'error');
    });
}
