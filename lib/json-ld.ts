/**
 * Serializes structured data for a <script type="application/ld+json"> tag.
 * Escapes "<" so a value containing "</script>" cannot break out of the tag.
 */
export function toJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
