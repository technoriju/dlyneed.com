/**
 * Returns `next` only if it is a same-site path, so a crafted `?next=` cannot
 * send users to another site after login.
 */
export function safeNextPath(next: string | null | undefined, fallback: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) {
    return fallback;
  }
  return next;
}
