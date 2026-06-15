/**
 * OverlayManager — Manages the Fabric.js canvas overlay on top of the PDF render.
 *
 * Responsibilities:
 * - Creates a Fabric.js canvas matching the PDF viewport
 * - Populates extracted text as interactive Textbox objects
 * - Implements white-rectangle masking for edited text
 * - Handles text fitting / auto font-size reduction
 * - Supports add, delete, move, resize text
 * - Supports image replacement
 * - Emits edit events for EditHistory
 */

import { Canvas, Textbox, Rect, FabricImage } from 'fabric';

export class OverlayManager {
  constructor() {
    /** @type {Canvas|null} */
    this._canvas = null;
    /** @type {number} */
    this._width = 0;
    /** @type {number} */
    this._height = 0;
    /** @type {Map<string, Object>} */
    this._originalElements = new Map();
    /** @type {Map<string, Rect>} */
    this._masks = new Map();
    /** @type {Function|null} */
    this._onEdit = null;
    /** @type {Function|null} */
    this._onSelectionChange = null;
    /** @type {boolean} */
    this._addingText = false;
    /** @type {boolean} */
    this._suppressHistory = false;
  }

  /**
   * Initialize the Fabric.js canvas.
   * @param {HTMLCanvasElement} canvasEl
   * @param {number} width
   * @param {number} height
   */
  init(canvasEl, width, height) {
    if (this._canvas) {
      try {
        this._canvas.dispose();
      } catch (e) {
        console.warn('Error disposing old canvas:', e);
      }
    }

    this._width = width;
    this._height = height;

    this._canvas = new Canvas(canvasEl, {
      width,
      height,
      selection: true,
      preserveObjectStacking: true,
      renderOnAddRemove: true,
    });

    // Recalculate canvas offset to ensure mouse coordinates are accurate
    this._canvas.calcOffset();

    // Selection events
    this._canvas.on('selection:created', (e) => this._handleSelection(e));
    this._canvas.on('selection:updated', (e) => this._handleSelection(e));
    this._canvas.on('selection:cleared', (e) => {
      // Hide deselected extracted text if unmodified
      if (e.deselected) {
        for (const obj of e.deselected) {
          if (obj.data?.type === 'extracted_text') {
            const original = this._originalElements.get(obj.data.id);
            if (original && !this._isObjectModified(obj, original)) {
              obj.set({ opacity: 0.0001, selectable: true, evented: true });
              // Remove mask if it was added during preview
              const mask = this._masks.get(obj.data.id);
              if (mask) {
                this._canvas.remove(mask);
                this._masks.delete(obj.data.id);
              }
            }
          }
        }
        this._canvas.renderAll();
      }
      if (this._onSelectionChange) this._onSelectionChange(null);
    });

    // Object modification events
    this._canvas.on('object:modified', (e) => this._handleModified(e));

    // Text editing events
    this._canvas.on('text:changed', (e) => this._handleTextChanged(e));

    // When user starts editing text, ensure it's visible
    this._canvas.on('text:editing:entered', (e) => {
      const obj = e.target;
      if (obj?.data?.type === 'extracted_text') {
        obj.set({ opacity: 1 });
        this._ensureMask(obj);
        this._canvas.renderAll();
      }
    });

    // Double-click event to guarantee editing mode is entered
    this._canvas.on('mouse:dblclick', (options) => {
      const obj = options.target;
      if (obj && (obj.type === 'textbox' || obj.type === 'i-text')) {
        if (obj.data?.type === 'extracted_text') {
          obj.set({ opacity: 1 });
          this._ensureMask(obj);
        }
        obj.enterEditing();
        this._canvas.renderAll();
      }
    });
  }

  /**
   * Register edit event handler (used by EditHistory).
   * @param {Function} fn - Called with (editOperation)
   */
  onEdit(fn) {
    this._onEdit = fn;
  }

  /**
   * Register selection change handler (used by Sidebar properties).
   * @param {Function} fn - Called with (selectedObject | null)
   */
  onSelectionChange(fn) {
    this._onSelectionChange = fn;
  }

  /**
   * Populate the overlay with extracted text elements.
   * @param {Array<Object>} elements - From TextExtractor
   */
  loadExtractedElements(elements) {
    if (!this._canvas) return;

    for (const el of elements) {
      // Store original element for masking reference
      this._originalElements.set(el.id, { ...el });

      // Create a Fabric.js Textbox — starts transparent so the original
      // PDF-rendered text shows through. Becomes visible on selection/edit.
      const textbox = new Textbox(el.content, {
        left: el.x,
        top: el.y,
        width: Math.max(el.width, 30),
        fontSize: el.size,
        fontFamily: el.font,
        fontWeight: el.bold ? 'bold' : 'normal',
        fontStyle: el.italic ? 'italic' : 'normal',
        fill: el.color || '#000000',
        opacity: 0.0001, // Virtually invisible but hit-testable — original PDF text shows through
        // Custom data
        data: {
          id: el.id,
          type: 'extracted_text',
          originalContent: el.content,
          _pdfX: el._pdfX,
          _pdfY: el._pdfY,
          _pdfFontSize: el._pdfFontSize,
          _pdfWidth: el._pdfWidth,
        },
        // Styling
        editable: true,
        hasControls: true,
        hasBorders: true,
        borderColor: 'rgba(99, 102, 241, 0.6)',
        cornerColor: 'rgba(99, 102, 241, 0.8)',
        cornerStyle: 'circle',
        cornerSize: 8,
        transparentCorners: false,
        padding: 2,
        splitByGrapheme: false,
      });

      this._canvas.add(textbox);
    }

    this._canvas.renderAll();
  }

  /**
   * Add a new text element at the specified position.
   * @param {number} x
   * @param {number} y
   * @param {string} content
   * @param {Object} [options]
   * @returns {fabric.Textbox}
   */
  addText(x, y, content = 'New Text', options = {}) {
    const textbox = new Textbox(content, {
      left: x,
      top: y,
      width: 150,
      fontSize: options.fontSize || 16,
      fontFamily: options.fontFamily || 'Arial, Helvetica, sans-serif',
      fontWeight: options.bold ? 'bold' : 'normal',
      fontStyle: options.italic ? 'italic' : 'normal',
      fill: options.color || '#000000',
      data: {
        id: `new_${Date.now()}`,
        type: 'added_text',
        originalContent: null, // new element, no original
      },
      editable: true,
      hasControls: true,
      hasBorders: true,
      borderColor: 'rgba(99, 102, 241, 0.6)',
      cornerColor: 'rgba(99, 102, 241, 0.8)',
      cornerStyle: 'circle',
      cornerSize: 8,
      transparentCorners: false,
      padding: 2,
    });

    this._canvas.add(textbox);
    this._canvas.setActiveObject(textbox);
    this._canvas.renderAll();

    // Record the edit
    if (this._onEdit) {
      this._onEdit({
        type: 'add_text',
        objectId: textbox.data.id,
        oldValue: null,
        newValue: {
          content,
          x,
          y,
          fontSize: textbox.fontSize,
          fontFamily: textbox.fontFamily,
        },
      });
    }

    return textbox;
  }

  /**
   * Delete the currently selected object(s).
   */
  deleteSelected() {
    const active = this._canvas.getActiveObject();
    if (!active) return;

    if (active.type === 'activeSelection') {
      // Multiple selected objects
      const objects = active.getObjects();
      this._canvas.discardActiveObject();
      for (const obj of objects) {
        this._deleteObject(obj);
      }
    } else {
      this._deleteObject(active);
    }

    this._canvas.renderAll();
  }

  /**
   * Replace an image object with a new image.
   * @param {fabric.Object} fabricObj
   * @param {string} newImageURL
   */
  async replaceImage(fabricObj, newImageURL) {
    const oldLeft = fabricObj.left;
    const oldTop = fabricObj.top;
    const oldWidth = fabricObj.getScaledWidth();
    const oldHeight = fabricObj.getScaledHeight();

    const img = await FabricImage.fromURL(newImageURL);
    img.set({
      left: oldLeft,
      top: oldTop,
      scaleX: oldWidth / img.width,
      scaleY: oldHeight / img.height,
      data: {
        id: fabricObj.data?.id || `img_${Date.now()}`,
        type: 'replaced_image',
      },
      hasControls: true,
      hasBorders: true,
      borderColor: 'rgba(99, 102, 241, 0.6)',
      cornerColor: 'rgba(99, 102, 241, 0.8)',
      cornerStyle: 'circle',
      cornerSize: 8,
      transparentCorners: false,
    });

    this._canvas.remove(fabricObj);
    this._canvas.add(img);
    this._canvas.setActiveObject(img);
    this._canvas.renderAll();

    if (this._onEdit) {
      this._onEdit({
        type: 'replace_image',
        objectId: img.data.id,
        oldValue: { left: oldLeft, top: oldTop, width: oldWidth, height: oldHeight },
        newValue: { left: oldLeft, top: oldTop, width: oldWidth, height: oldHeight, src: newImageURL },
      });
    }
  }

  /**
   * Add an image to the canvas.
   * @param {string} imageURL
   * @param {number} x
   * @param {number} y
   */
  async addImage(imageURL, x = 50, y = 50) {
    const img = await FabricImage.fromURL(imageURL);

    // Scale down if image is larger than half the canvas
    let scale = 1;
    if (img.width > this._width * 0.5) scale = (this._width * 0.4) / img.width;
    if (img.height * scale > this._height * 0.5) scale = (this._height * 0.4) / img.height;

    img.set({
      left: x,
      top: y,
      scaleX: scale,
      scaleY: scale,
      data: {
        id: `img_${Date.now()}`,
        type: 'added_image',
      },
      hasControls: true,
      hasBorders: true,
      borderColor: 'rgba(99, 102, 241, 0.6)',
      cornerColor: 'rgba(99, 102, 241, 0.8)',
      cornerStyle: 'circle',
      cornerSize: 8,
      transparentCorners: false,
    });

    this._canvas.add(img);
    this._canvas.setActiveObject(img);
    this._canvas.renderAll();

    if (this._onEdit) {
      this._onEdit({
        type: 'add_image',
        objectId: img.data.id,
        oldValue: null,
        newValue: { x, y, src: imageURL },
      });
    }
  }

  /**
   * Get all overlay objects for PDF export.
   * Returns only objects that have been modified or newly added.
   * @returns {Array<Object>}
   */
  getOverlayObjects() {
    if (!this._canvas) return [];

    const objects = this._canvas.getObjects();
    const result = [];

    for (const obj of objects) {
      // Skip mask rectangles
      if (obj.data?.type === 'mask') continue;

      const id = obj.data?.id;
      const original = this._originalElements.get(id);
      const isNew = obj.data?.type === 'added_text' || obj.data?.type === 'added_image';
      const isModified = original && this._isObjectModified(obj, original);

      if (isNew || isModified) {
        result.push(this._serializeObject(obj, original));
      }
    }

    return result;
  }

  /**
   * Get the Fabric.js canvas instance.
   */
  getCanvas() {
    return this._canvas;
  }

  /**
   * Get the currently selected object.
   */
  getActiveObject() {
    return this._canvas?.getActiveObject() || null;
  }

  /**
   * Update properties of the currently selected object.
   * @param {Object} props
   */
  updateActiveObject(props) {
    const active = this._canvas?.getActiveObject();
    if (!active) return;

    this._suppressHistory = true;

    if (props.fontSize !== undefined) active.set('fontSize', parseFloat(props.fontSize));
    if (props.fontFamily !== undefined) active.set('fontFamily', props.fontFamily);
    if (props.fill !== undefined) active.set('fill', props.fill);
    if (props.fontWeight !== undefined) active.set('fontWeight', props.fontWeight);
    if (props.fontStyle !== undefined) active.set('fontStyle', props.fontStyle);

    this._canvas.renderAll();
    this._suppressHistory = false;

    // Ensure mask is created for modified extracted text
    if (active.data?.type === 'extracted_text') {
      this._ensureMask(active);
    }
  }

  /**
   * Enable "add text" mode — next click on canvas creates a new text.
   */
  enableAddTextMode() {
    this._addingText = true;
    const wrapper = this._canvas.wrapperEl;
    if (wrapper) wrapper.classList.add('adding-text');

    const handler = (e) => {
      if (!this._addingText) return;
      this._addingText = false;
      if (wrapper) wrapper.classList.remove('adding-text');
      this._canvas.off('mouse:down', handler);

      const pointer = this._canvas.getScenePoint(e.e);
      const textbox = this.addText(pointer.x, pointer.y, 'New Text');
      // Enter editing mode
      this._canvas.setActiveObject(textbox);
      textbox.enterEditing();
      textbox.selectAll();
    };

    this._canvas.on('mouse:down', handler);
  }

  /**
   * Clear all overlay objects (for page change).
   */
  clear() {
    if (!this._canvas) return;
    this._canvas.clear();
    this._originalElements.clear();
    this._masks.clear();
  }

  /**
   * Resize the canvas.
   */
  resize(width, height) {
    if (!this._canvas) return;
    this._width = width;
    this._height = height;
    this._canvas.setDimensions({ width, height });
    this._canvas.calcOffset();
    this._canvas.renderAll();
  }

  /**
   * Destroy the canvas.
   */
  destroy() {
    if (this._canvas) {
      this._canvas.dispose();
      this._canvas = null;
    }
    this._originalElements.clear();
    this._masks.clear();
  }

  // ─── Private Methods ──────────────────────────────────────────────

  /** @private */
  _deleteObject(obj) {
    const id = obj.data?.id;

    // Record the deletion
    if (this._onEdit && id) {
      this._onEdit({
        type: obj.data?.type?.includes('image') ? 'delete_image' : 'delete_text',
        objectId: id,
        oldValue: this._serializeObject(obj, this._originalElements.get(id)),
        newValue: null,
      });
    }

    // If it was an extracted element, leave the mask (white rect covers original)
    if (obj.data?.type === 'extracted_text') {
      this._ensureMask(obj);
    }

    // Remove any associated mask
    const mask = this._masks.get(id);
    if (mask && obj.data?.type !== 'extracted_text') {
      this._canvas.remove(mask);
      this._masks.delete(id);
    }

    this._canvas.remove(obj);
  }

  /**
   * Ensure a white mask rectangle exists behind a modified text element.
   * @private
   */
  _ensureMask(obj) {
    const id = obj.data?.id;
    if (!id) return;

    const original = this._originalElements.get(id);
    if (!original) return; // Only mask extracted text

    // Remove existing mask
    if (this._masks.has(id)) {
      this._canvas.remove(this._masks.get(id));
    }

    // Create white rect at original position
    const rect = new Rect({
      left: original.x - 1,
      top: original.y - 1,
      width: original.width + 2,
      height: original.height + 2,
      fill: '#ffffff',
      selectable: false,
      evented: false,
      data: { id: `mask_${id}`, type: 'mask' },
    });

    this._canvas.add(rect);
    // Send mask to back, but keep it above other masks
    rect.sendToBack();
    this._masks.set(id, rect);
    this._canvas.renderAll();
  }

  /**
   * Handle object modification (move, resize).
   * @private
   */
  _handleModified(e) {
    const obj = e.target;
    if (!obj || !obj.data || this._suppressHistory) return;

    const id = obj.data.id;
    const original = this._originalElements.get(id);

    // For extracted text, create/update the mask
    if (obj.data.type === 'extracted_text') {
      this._ensureMask(obj);
    }

    if (this._onEdit) {
      this._onEdit({
        type: 'move_object',
        objectId: id,
        oldValue: original ? { x: original.x, y: original.y, width: original.width } : null,
        newValue: {
          x: obj.left,
          y: obj.top,
          width: obj.getScaledWidth(),
          height: obj.getScaledHeight(),
        },
      });
    }
  }

  /**
   * Handle text content changes during editing.
   * @private
   */
  _handleTextChanged(e) {
    const obj = e.target;
    if (!obj || !obj.data || this._suppressHistory) return;

    const id = obj.data.id;
    const original = this._originalElements.get(id);

    // Auto-fit: reduce font size if text overflows
    if (original && obj.data.type === 'extracted_text') {
      this._autoFitText(obj, original);
      this._ensureMask(obj);
    }

    if (this._onEdit) {
      this._onEdit({
        type: 'replace_text',
        objectId: id,
        oldValue: { content: obj.data.originalContent || '' },
        newValue: { content: obj.text },
      });
    }
  }

  /**
   * Auto-fit text into the original bounding box by reducing font size.
   * @private
   */
  _autoFitText(obj, original) {
    const maxWidth = original.width;
    const minFontSize = 6;
    let currentSize = obj.fontSize;

    // Measure the text at current size
    while (currentSize > minFontSize) {
      obj.set('fontSize', currentSize);
      // Force layout recalculation
      obj.initDimensions();

      const textWidth = obj.calcTextWidth();
      if (textWidth <= maxWidth + 5) break; // 5px tolerance

      currentSize -= 0.5;
    }

    if (currentSize <= minFontSize) {
      // Still overflows — emit warning
      obj.set('fontSize', minFontSize);
      // The caller (main.js) should show a toast
      if (this._onOverflow) this._onOverflow(obj);
    }

    obj.setCoords();
  }

  /**
   * Register overflow warning handler.
   */
  onOverflow(fn) {
    this._onOverflow = fn;
  }

  /** @private */
  _handleSelection(e) {
    const obj = e.selected?.[0] || this._canvas.getActiveObject();

    // Make extracted text visible when selected, with mask behind it
    if (obj?.data?.type === 'extracted_text' && obj.opacity < 0.01) {
      obj.set({ opacity: 1 });
      this._ensureMask(obj);
      this._canvas.renderAll();
    }

    if (this._onSelectionChange) this._onSelectionChange(obj);
  }

  /**
   * Check if a Fabric object has been modified from its original.
   * @private
   */
  _isObjectModified(obj, original) {
    if (!original) return true;
    const contentChanged = obj.text !== original.content;
    const posChanged = Math.abs(obj.left - original.x) > 1 || Math.abs(obj.top - original.y) > 1;
    const sizeChanged = Math.abs(obj.fontSize - original.size) > 0.5;
    return contentChanged || posChanged || sizeChanged;
  }

  /**
   * Serialize a Fabric object for export or history.
   * @private
   */
  _serializeObject(obj, original) {
    const base = {
      id: obj.data?.id,
      type: obj.data?.type,
      left: obj.left,
      top: obj.top,
      width: obj.getScaledWidth(),
      height: obj.getScaledHeight(),
    };

    if (obj.type === 'textbox' || obj.type === 'i-text') {
      return {
        ...base,
        objectType: 'text',
        content: obj.text,
        fontSize: obj.fontSize,
        fontFamily: obj.fontFamily,
        fontWeight: obj.fontWeight,
        fontStyle: obj.fontStyle,
        fill: obj.fill,
        original: original
          ? { x: original.x, y: original.y, width: original.width, height: original.height }
          : null,
        _pdfX: obj.data?._pdfX,
        _pdfY: obj.data?._pdfY,
        _pdfFontSize: obj.data?._pdfFontSize,
      };
    }

    if (obj.type === 'image') {
      return {
        ...base,
        objectType: 'image',
        src: obj.getSrc?.() || obj._element?.src,
        original: original
          ? { x: original.x, y: original.y, width: original.width, height: original.height }
          : null,
      };
    }

    return base;
  }
}
