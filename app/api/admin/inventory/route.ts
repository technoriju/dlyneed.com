import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { getAdminSession } from "@/lib/admin-session";
import { db } from "@/lib/db";

const patchInventorySchema = z.object({
  variantId: z.string().min(1),
  stock: z.number().int().min(0).optional(),
  delta: z.number().int().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const lowStockOnly = searchParams.get("lowStock") === "true";
    const q = searchParams.get("q")?.toLowerCase();

    const variants = await db.variant.findMany({
      where: {
        product: { productType: "DIRECT" },
        ...(lowStockOnly ? { stock: { lte: 5 } } : {}),
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            slug: true,
            images: true,
            isActive: true,
            productType: true,
            category: { select: { name: true } },
          },
        },
      },
      orderBy: [{ stock: "asc" }, { sku: "asc" }],
    });

    let filtered = variants;
    if (q) {
      filtered = variants.filter(
        (v) =>
          v.sku.toLowerCase().includes(q) ||
          v.value.toLowerCase().includes(q) ||
          v.product.name.toLowerCase().includes(q)
      );
    }

    return NextResponse.json({ variants: filtered });
  } catch (err) {
    console.error("GET /api/admin/inventory error:", err);
    return NextResponse.json({ error: "Failed to fetch inventory" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const json = await req.json();
    const parsed = patchInventorySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid stock update" },
        { status: 400 }
      );
    }

    const { variantId, stock, delta } = parsed.data;

    // Single conditional writes, so concurrent adjustments (or orders) are not lost
    let res;
    if (typeof stock === "number") {
      res = await db.variant.updateMany({ where: { id: variantId }, data: { stock } });
    } else if (typeof delta !== "number") {
      return NextResponse.json({ error: "Provide either stock or delta" }, { status: 400 });
    } else if (delta >= 0) {
      res = await db.variant.updateMany({
        where: { id: variantId },
        data: { stock: { increment: delta } },
      });
    } else {
      res = await db.variant.updateMany({
        where: { id: variantId, stock: { gte: -delta } },
        data: { stock: { decrement: -delta } },
      });
      if (res.count === 0) {
        // Not enough stock to subtract: clamp to zero
        res = await db.variant.updateMany({ where: { id: variantId }, data: { stock: 0 } });
      }
    }
    if (res.count === 0) {
      return NextResponse.json({ error: "Variant not found" }, { status: 404 });
    }

    const updated = await db.variant.findUnique({
      where: { id: variantId },
      include: { product: true },
    });

    try {
      // expire: 0 so the very next storefront request sees the change ("max" would serve stale once)
      revalidateTag("products", { expire: 0 });
    } catch {
      // Ignored outside cache context
    }

    return NextResponse.json({ success: true, variant: updated });
  } catch (err) {
    console.error("PATCH /api/admin/inventory error:", err);
    return NextResponse.json({ error: "Failed to update stock" }, { status: 500 });
  }
}
