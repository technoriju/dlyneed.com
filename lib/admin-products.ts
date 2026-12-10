import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { Prisma } from "@/lib/generated/prisma/client";

// next/image only serves local files (no remotePatterns configured), so a remote URL would break the page
export const imagePathSchema = z
  .string()
  .trim()
  .regex(/^\/(?!\/)/, "Image must be a site path starting with / (e.g. /images/products/x.jpg)");

/** Maps Prisma constraint errors on product writes to a client error, or null for anything else. */
export function productWriteError(err: unknown): NextResponse | null {
  if (!(err instanceof Prisma.PrismaClientKnownRequestError)) return null;
  if (err.code === "P2002") {
    return NextResponse.json({ error: "That slug or SKU is already in use." }, { status: 409 });
  }
  if (err.code === "P2003") {
    return NextResponse.json({ error: "Selected category does not exist." }, { status: 400 });
  }
  if (err.code === "P2025") {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }
  return null;
}
