/**
 * Best-effort parse of displayed INR-style prices into a finite number for totals.
 * @param {string | undefined | null} s
 * @returns {number | null}
 */
function wlParseInrNumeric(s) {
  if (s == null || typeof s !== 'string') return null;
  const t = s.replace(/\u00a0/g, ' ').trim();
  if (!t) return null;
  if (/save\s*-?\s*\d/i.test(t) || (/\bsave\b/i.test(t) && /%/.test(t) && !/\brs\.?\s*\d/i.test(t) && !/₹/.test(t))) {
    return null;
  }
  const lead = t.replace(/^(?:Rs\.?|₹|INR|RS\.)\s*/i, '');
  const noComma = lead.replace(/,/g, '');
  const num = parseFloat(noComma.replace(/[^\d.]/g, ''));
  return Number.isFinite(num) ? num : null;
}
