/**
 * Toolbar — Manages toolbar button state and event binding.
 */

export class Toolbar {
  /**
   * @param {Object} handlers - Map of button IDs to click handlers
   */
  constructor(handlers = {}) {
    this._handlers = handlers;
    this._buttons = {};
    this._init();
  }

  /** @private */
  _init() {
    const buttonIds = [
      'btn-open', 'btn-save',
      'btn-undo', 'btn-redo',
      'btn-add-text', 'btn-add-image', 'btn-delete',
      'btn-zoom-in', 'btn-zoom-out', 'btn-zoom-fit',
      'btn-prev-page', 'btn-next-page',
      'btn-upload-prompt',
    ];

    for (const id of buttonIds) {
      const el = document.getElementById(id);
      if (el) {
        this._buttons[id] = el;
        if (this._handlers[id]) {
          el.addEventListener('click', this._handlers[id]);
        }
      }
    }
  }

  /**
   * Enable or disable specific buttons.
   * @param {Object<string, boolean>} stateMap - { buttonId: enabled }
   */
  setEnabled(stateMap) {
    for (const [id, enabled] of Object.entries(stateMap)) {
      const btn = this._buttons[id];
      if (btn) btn.disabled = !enabled;
    }
  }

  /**
   * Enable all editing buttons (called after PDF loads).
   */
  enableEditing() {
    this.setEnabled({
      'btn-save': true,
      'btn-add-text': true,
      'btn-add-image': true,
      'btn-delete': true,
      'btn-zoom-in': true,
      'btn-zoom-out': true,
      'btn-zoom-fit': true,
      'btn-prev-page': true,
      'btn-next-page': true,
    });
  }

  /**
   * Update undo/redo button state.
   */
  updateUndoRedo(canUndo, canRedo) {
    this.setEnabled({
      'btn-undo': canUndo,
      'btn-redo': canRedo,
    });
  }

  /**
   * Update page navigation label and buttons.
   */
  updatePageNav(currentPage, totalPages) {
    const label = document.getElementById('page-label');
    if (label) label.textContent = `Page ${currentPage} / ${totalPages}`;

    this.setEnabled({
      'btn-prev-page': currentPage > 1,
      'btn-next-page': currentPage < totalPages,
    });
  }

  /**
   * Update zoom label.
   */
  updateZoomLabel(scale) {
    const label = document.getElementById('zoom-label');
    if (label) label.textContent = `${Math.round(scale * 100)}%`;
  }
}
