import type { NextRequest } from "next/server";

/**
 * Best-effort client IP for rate limiting. Prefers x-real-ip (set by the reverse
 * proxy, e.g. nginx or Vercel), otherwise the LAST x-forwarded-for hop, which is
 * appended by the nearest proxy. The first hop is client-controlled, so never use it.
 */
export function getClientIp(req: NextRequest): string | undefined {
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const hops = req.headers
    .get("x-forwarded-for")
    ?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return hops?.at(-1);
}
