// Only allow same-origin relative paths as post-login destinations to avoid
// open redirects (e.g. ?next=//evil.example or ?next=https://evil.example).
export function safeNextPath(next: string | null | undefined, fallback = "/app"): string {
  if (!next) return fallback;
  if (!next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\r\n]/.test(next)) return fallback;
  return next;
}
