/**
 * EditHistory — Undo/redo stack and edit operation persistence.
 *
 * Records every edit as a JSON entry with operation type,
 * page number, object ID, and before/after snapshots.
 */

export class EditHistory {
  constructor() {
    /** @type {Array<Object>} */
    this._undoStack = [];
    /** @type {Array<Object>} */
    this._redoStack = [];
    /** @type {Function|null} */
    this._onChange = null;
  }

  /**
   * Register a callback that fires when history changes.
   * @param {Function} fn
   */
  onChange(fn) {
    this._onChange = fn;
  }

  /**
   * Record a new edit operation.
   * Clears the redo stack (new edit = new branch).
   *
   * @param {Object} operation - The edit operation descriptor
   * @param {string} operation.type - e.g. 'replace_text', 'add_text', 'delete_text',
   *                                  'move_object', 'resize_object', 'replace_image', 'delete_image'
   * @param {number} operation.page - Page number
   * @param {string} operation.objectId - ID of the affected object
   * @param {Object} operation.oldValue - State before the edit
   * @param {Object} operation.newValue - State after the edit
   */
  record(operation) {
    this._undoStack.push({
      ...operation,
      timestamp: Date.now(),
    });
    this._redoStack = [];
    this._notify();
  }

  /**
   * Undo the last operation.
   * @returns {Object|null} The undone operation, or null if nothing to undo
   */
  undo() {
    if (this._undoStack.length === 0) return null;
    const op = this._undoStack.pop();
    this._redoStack.push(op);
    this._notify();
    return op;
  }

  /**
   * Redo the last undone operation.
   * @returns {Object|null} The redone operation, or null if nothing to redo
   */
  redo() {
    if (this._redoStack.length === 0) return null;
    const op = this._redoStack.pop();
    this._undoStack.push(op);
    this._notify();
    return op;
  }

  /** Can we undo? */
  canUndo() {
    return this._undoStack.length > 0;
  }

  /** Can we redo? */
  canRedo() {
    return this._redoStack.length > 0;
  }

  /** Full undo history */
  getHistory() {
    return [...this._undoStack];
  }

  /** Clear all history */
  clear() {
    this._undoStack = [];
    this._redoStack = [];
    this._notify();
  }

  /** @private */
  _notify() {
    if (this._onChange) this._onChange(this);
  }
}
