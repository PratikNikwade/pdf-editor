/**
 * Sidebar — Properties panel for the selected Fabric.js object.
 *
 * Shows and allows editing of: position, dimensions, font, size, color.
 */

export class Sidebar {
  /**
   * @param {Function} onPropertyChange - Called with (propertyName, value) when user changes a property
   */
  constructor(onPropertyChange) {
    this._contentEl = document.getElementById('properties-content');
    this._onPropertyChange = onPropertyChange;
    this._currentObject = null;
  }

  /**
   * Update the sidebar to reflect the selected object.
   * @param {fabric.Object|null} obj
   */
  update(obj) {
    this._currentObject = obj;
    if (!this._contentEl) return;

    if (!obj) {
      this._contentEl.innerHTML = `
        <div class="properties-panel__empty">
          <p>Select an element to view its properties</p>
        </div>
      `;
      return;
    }

    const isText = obj.type === 'textbox' || obj.type === 'i-text' || obj.type === 'text';

    let html = '';

    // Position group
    html += `
      <div class="prop-group">
        <div class="prop-group__title">Position</div>
        <div class="prop-row">
          <label>X</label>
          <input type="number" id="prop-x" value="${Math.round(obj.left)}" step="1" />
        </div>
        <div class="prop-row">
          <label>Y</label>
          <input type="number" id="prop-y" value="${Math.round(obj.top)}" step="1" />
        </div>
      </div>
    `;

    // Dimensions group
    html += `
      <div class="prop-group">
        <div class="prop-group__title">Dimensions</div>
        <div class="prop-row">
          <label>W</label>
          <input type="number" id="prop-width" value="${Math.round(obj.getScaledWidth())}" step="1" />
        </div>
        <div class="prop-row">
          <label>H</label>
          <input type="number" id="prop-height" value="${Math.round(obj.getScaledHeight())}" step="1" />
        </div>
      </div>
    `;

    // Text properties
    if (isText) {
      html += `
        <div class="prop-group">
          <div class="prop-group__title">Typography</div>
          <div class="prop-row">
            <label>Font</label>
            <select id="prop-font">
              ${this._fontOptions(obj.fontFamily)}
            </select>
          </div>
          <div class="prop-row">
            <label>Size</label>
            <input type="number" id="prop-size" value="${Math.round(obj.fontSize)}" min="1" max="200" step="1" />
          </div>
          <div class="prop-row">
            <label>Color</label>
            <input type="color" id="prop-color" value="${this._toHex(obj.fill)}" />
          </div>
          <div class="prop-row">
            <label>Bold</label>
            <select id="prop-bold">
              <option value="normal" ${obj.fontWeight === 'normal' ? 'selected' : ''}>Normal</option>
              <option value="bold" ${obj.fontWeight === 'bold' ? 'selected' : ''}>Bold</option>
            </select>
          </div>
          <div class="prop-row">
            <label>Style</label>
            <select id="prop-italic">
              <option value="normal" ${obj.fontStyle === 'normal' ? 'selected' : ''}>Normal</option>
              <option value="italic" ${obj.fontStyle === 'italic' ? 'selected' : ''}>Italic</option>
            </select>
          </div>
        </div>
      `;
    }

    // Object info
    html += `
      <div class="prop-group">
        <div class="prop-group__title">Info</div>
        <div class="prop-row">
          <label>Type</label>
          <input type="text" value="${obj.data?.type || obj.type}" readonly style="opacity:0.6" />
        </div>
        <div class="prop-row">
          <label>ID</label>
          <input type="text" value="${obj.data?.id || '—'}" readonly style="opacity:0.6" />
        </div>
      </div>
    `;

    this._contentEl.innerHTML = html;
    this._bindEvents();
  }

  /** @private */
  _bindEvents() {
    const bind = (id, prop, parse) => {
      const el = document.getElementById(id);
      if (el) {
        el.addEventListener('change', () => {
          const val = parse ? parse(el.value) : el.value;
          if (this._onPropertyChange) this._onPropertyChange(prop, val);
        });
      }
    };

    bind('prop-x', 'left', parseFloat);
    bind('prop-y', 'top', parseFloat);
    bind('prop-font', 'fontFamily');
    bind('prop-size', 'fontSize', parseFloat);
    bind('prop-color', 'fill');
    bind('prop-bold', 'fontWeight');
    bind('prop-italic', 'fontStyle');
  }

  /** @private */
  _fontOptions(currentFont) {
    const fonts = [
      'Arial, Helvetica, sans-serif',
      'Times New Roman, Times, serif',
      'Courier New, Courier, monospace',
      'Georgia, Times New Roman, serif',
      'Verdana, Arial, sans-serif',
      'Calibri, Arial, sans-serif',
      'Tahoma, Arial, sans-serif',
    ];

    // Ensure current font is in the list
    const lower = (currentFont || '').toLowerCase();
    const isInList = fonts.some(f => f.toLowerCase().startsWith(lower.split(',')[0].trim()));
    if (!isInList && currentFont) fonts.unshift(currentFont);

    return fonts.map(f => {
      const name = f.split(',')[0].trim();
      const selected = currentFont && currentFont.includes(name) ? 'selected' : '';
      return `<option value="${f}" ${selected}>${name}</option>`;
    }).join('');
  }

  /** @private */
  _toHex(color) {
    if (!color) return '#000000';
    if (color.startsWith('#') && color.length === 7) return color;
    // Try to parse rgb()
    const match = color.match(/rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)/);
    if (match) {
      const r = parseInt(match[1]).toString(16).padStart(2, '0');
      const g = parseInt(match[2]).toString(16).padStart(2, '0');
      const b = parseInt(match[3]).toString(16).padStart(2, '0');
      return `#${r}${g}${b}`;
    }
    return '#000000';
  }
}
