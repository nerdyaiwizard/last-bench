/** Escape text for safe insertion into HTML templates and attribute values. */
export function esc(raw: string): string {
  return raw
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/** Trim, strip control/bidi-override chars, and clamp a display name for scoreboard/UI safety. */
export function cleanName(raw: string, fallback: string): string {
  const sanitized = raw.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, "");
  const trimmed = sanitized.replace(/\s+/g, " ").trim().slice(0, 16);
  return trimmed.length > 0 ? trimmed : fallback;
}
