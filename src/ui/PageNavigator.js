/**
 * PageNavigator — Left sidebar with page thumbnails.
 *
 * Renders small thumbnail previews of each PDF page.
 * Highlights the active page and allows click-to-navigate.
 */

export class PageNavigator {
  /**
   * @param {Function} onPageSelect - Called with (pageNum) when user clicks a thumbnail
   */
  constructor(onPageSelect) {
    this._container = document.getElementById('page-thumbs-container');
    this._onPageSelect = onPageSelect;
    this._thumbs = [];
    this._activePage = 1;
  }

  /**
   * Generate thumbnails for all pages.
   * @param {import('../core/PDFManager.js').PDFManager} pdfManager
   */
  async generateThumbnails(pdfManager) {
    if (!this._container) return;
    this._container.innerHTML = '';
    this._thumbs = [];

    const totalPages = pdfManager.getPageCount();
    const thumbScale = 0.3; // Small scale for thumbnails

    for (let i = 1; i <= totalPages; i++) {
      const wrapper = document.createElement('div');
      wrapper.className = `page-thumb ${i === 1 ? 'page-thumb--active' : ''}`;
      wrapper.dataset.page = i;

      const canvas = document.createElement('canvas');
      wrapper.appendChild(canvas);

      const label = document.createElement('span');
      label.className = 'page-thumb__label';
      label.textContent = i;
      wrapper.appendChild(label);

      // Click handler
      wrapper.addEventListener('click', () => {
        if (this._onPageSelect) this._onPageSelect(i);
      });

      this._container.appendChild(wrapper);
      this._thumbs.push(wrapper);

      // Render thumbnail
      try {
        await pdfManager.renderPage(i, canvas, thumbScale);
      } catch (err) {
        console.warn(`Failed to render thumbnail for page ${i}:`, err);
      }
    }
  }

  /**
   * Set the active page (highlight the thumbnail).
   * @param {number} pageNum
   */
  setActivePage(pageNum) {
    this._activePage = pageNum;
    for (const thumb of this._thumbs) {
      const p = parseInt(thumb.dataset.page);
      thumb.classList.toggle('page-thumb--active', p === pageNum);
    }

    // Scroll the active thumbnail into view
    const activeThumb = this._thumbs[pageNum - 1];
    if (activeThumb) {
      activeThumb.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }
}
