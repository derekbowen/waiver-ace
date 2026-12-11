/**
 * Escapes text for use inside email HTML. Already-escaped entities are left alone, so text that
 * was escaped once by a caller is not escaped a second time.
 */
export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&(?!(?:amp|lt|gt|quot|nbsp|#39|#x27);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Removes anything that is not an email address shape from a log line. */
export function maskEmail(value: unknown): string {
  const text = String(value ?? '');
  const at = text.lastIndexOf('@');
  if (at < 1) return text ? '[redacted]' : '';
  return `${text[0]}***@${text.slice(at + 1)}`;
}
