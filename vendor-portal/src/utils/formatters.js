/**
 * Standardizes ASN numbers across the entire UI to purely numeric values.
 * Examples:
 * "ASN-95" -> "000095"
 * "ASN-2026-000091" -> "000091"
 * "ASN-2026-00091" -> "000091"
 * 91 -> "000091"
 *
 * @param {string|number} asnOrId - Raw ASN string or numeric ID
 * @returns {string} 6-digit zero-padded numeric string (e.g. "000091", "000095")
 */
export const formatAsnNumber = (asnOrId) => {
  if (asnOrId == null || asnOrId === '') {
    return '';
  }

  const s = String(asnOrId).trim();

  // If already exactly 6 digits
  if (/^\d{6}$/.test(s)) {
    return s;
  }

  // Extract the trailing numeric ID
  const match = s.match(/(\d+)$/);
  if (match) {
    const num = parseInt(match[1], 10);
    if (!isNaN(num)) {
      return String(num).padStart(6, '0');
    }
  }

  return s;
};
