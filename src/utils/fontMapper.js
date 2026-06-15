/**
 * Font mapper — maps PDF internal font names to web-safe font families
 * and pdf-lib standard fonts for export.
 *
 * Fallback hierarchy: Original Font → Similar Font → Arial/Helvetica
 */

import { StandardFonts } from 'pdf-lib';

/**
 * Common mappings from PDF font names to web-safe CSS font families.
 */
const PDF_TO_WEB_MAP = {
  // Times variants
  'Times-Roman':      'Times New Roman, Times, serif',
  'Times-Bold':       'Times New Roman, Times, serif',
  'Times-Italic':     'Times New Roman, Times, serif',
  'Times-BoldItalic': 'Times New Roman, Times, serif',
  'TimesNewRomanPSMT':'Times New Roman, Times, serif',
  'TimesNewRomanPS-BoldMT': 'Times New Roman, Times, serif',
  'TimesNewRomanPS-ItalicMT': 'Times New Roman, Times, serif',

  // Helvetica / Arial variants
  'Helvetica':           'Helvetica, Arial, sans-serif',
  'Helvetica-Bold':      'Helvetica, Arial, sans-serif',
  'Helvetica-Oblique':   'Helvetica, Arial, sans-serif',
  'Helvetica-BoldOblique':'Helvetica, Arial, sans-serif',
  'ArialMT':             'Arial, Helvetica, sans-serif',
  'Arial-BoldMT':        'Arial, Helvetica, sans-serif',
  'Arial-ItalicMT':      'Arial, Helvetica, sans-serif',

  // Courier variants
  'Courier':              'Courier New, Courier, monospace',
  'Courier-Bold':         'Courier New, Courier, monospace',
  'Courier-Oblique':      'Courier New, Courier, monospace',
  'Courier-BoldOblique':  'Courier New, Courier, monospace',

  // Symbol
  'Symbol':              'Symbol, serif',
  'ZapfDingbats':        'ZapfDingbats, serif',

  // Calibri (common in Office-generated PDFs)
  'Calibri':      'Calibri, Arial, sans-serif',
  'Calibri-Bold': 'Calibri, Arial, sans-serif',

  // Cambria
  'Cambria':      'Cambria, Times New Roman, serif',
  'Cambria-Bold': 'Cambria, Times New Roman, serif',

  // Georgia
  'Georgia':      'Georgia, Times New Roman, serif',
  'Georgia-Bold': 'Georgia, Times New Roman, serif',

  // Verdana
  'Verdana':      'Verdana, Arial, sans-serif',
  'Verdana-Bold': 'Verdana, Arial, sans-serif',
};

/**
 * Map a PDF font name to a web-safe CSS font-family string.
 */
export function pdfFontToWebFont(pdfFontName) {
  if (!pdfFontName) return 'Arial, Helvetica, sans-serif';

  // Direct match
  if (PDF_TO_WEB_MAP[pdfFontName]) return PDF_TO_WEB_MAP[pdfFontName];

  // Fuzzy match: strip common prefixes/suffixes added by PDF generators
  const cleaned = pdfFontName.replace(/^[A-Z]{6}\+/, ''); // strip ABCDEF+ prefix
  if (PDF_TO_WEB_MAP[cleaned]) return PDF_TO_WEB_MAP[cleaned];

  // Try partial matching
  const lower = cleaned.toLowerCase();
  if (lower.includes('times'))     return 'Times New Roman, Times, serif';
  if (lower.includes('helvetica')) return 'Helvetica, Arial, sans-serif';
  if (lower.includes('arial'))     return 'Arial, Helvetica, sans-serif';
  if (lower.includes('courier'))   return 'Courier New, Courier, monospace';
  if (lower.includes('calibri'))   return 'Calibri, Arial, sans-serif';
  if (lower.includes('cambria'))   return 'Cambria, Times New Roman, serif';
  if (lower.includes('georgia'))   return 'Georgia, Times New Roman, serif';
  if (lower.includes('verdana'))   return 'Verdana, Arial, sans-serif';
  if (lower.includes('garamond'))  return 'Garamond, Times New Roman, serif';
  if (lower.includes('tahoma'))    return 'Tahoma, Arial, sans-serif';

  // Default fallback
  return 'Arial, Helvetica, sans-serif';
}

/**
 * Detect if a PDF font is bold.
 */
export function isBold(pdfFontName) {
  if (!pdfFontName) return false;
  const lower = pdfFontName.toLowerCase();
  return lower.includes('bold') || lower.includes('heavy') || lower.includes('black');
}

/**
 * Detect if a PDF font is italic.
 */
export function isItalic(pdfFontName) {
  if (!pdfFontName) return false;
  const lower = pdfFontName.toLowerCase();
  return lower.includes('italic') || lower.includes('oblique');
}

/**
 * Map a CSS/web font family to the closest pdf-lib StandardFont for export.
 */
export function webFontToPdfLibFont(fontFamily, bold = false, italic = false) {
  const lower = (fontFamily || '').toLowerCase();

  if (lower.includes('times') || lower.includes('serif') && !lower.includes('sans')) {
    if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
    if (bold)           return StandardFonts.TimesRomanBold;
    if (italic)         return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }

  if (lower.includes('courier') || lower.includes('mono')) {
    if (bold && italic) return StandardFonts.CourierBoldOblique;
    if (bold)           return StandardFonts.CourierBold;
    if (italic)         return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }

  // Default to Helvetica
  if (bold && italic) return StandardFonts.HelveticaBoldOblique;
  if (bold)           return StandardFonts.HelveticaBold;
  if (italic)         return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}
