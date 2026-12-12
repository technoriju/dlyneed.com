import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { getAdminSession } from "@/lib/admin-session";
import { db } from "@/lib/db";
import { imagePathSchema, productWriteError } from "@/lib/admin-products";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  slug: z.string().trim().min(2).max(150).regex(/^[a-z0-9-]+$/).optional(),
  description: z.string().trim().min(5).optional(),
  categoryId: z.string().min(1).optional(),
  images: z.array(imagePathSchema).min(1).optional(),
  pricePaise: z.number().int().positive().optional(),
  mrpPaise: z.number().int().positive().optional(),
  optionName: z.string().max(60).optional().nullable(),
  isBestSeller: z.boolean().optional(),
  isActive: z.boolean().optional(),
  highlights: z.array(z.string()).optional(),
  // Stored as [{ label, value }], the shape the product page reads
  specs: z
    .array(z.tuple([z.string().max(100), z.string().max(300)]))
    .transform((rows) => rows.map(([label, value]) => ({ label, value })))
    .optional(),
  productType: z.enum(["DIRECT", "AFFILIATE"]).optional(),
  affiliateUrl: z
    .string()
    .trim()
    .url()
    .refine((u) => /^https?:\/\//i.test(u), "Affiliate URL must start with http:// or https://")
    .optional()
    .nullable(),
  affiliatePlatform: z.string().trim().max(60).optional().nullable(),
  affiliateButtonText: z.string().trim().max(60).optional().nullable(),
});

export async function GET(req: NextRequest, { params }: RouteContext) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const product = await db.product.findUnique({
      where: { id },
      include: {
        category: true,
        variants: true,
        _count: {
          select: { clicks: true },
        },
      },
    });

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    return NextResponse.json({ product });
  } catch (err) {
    console.error("GET /api/admin/products/[id] error:", err);
    return NextResponse.json({ error: "Failed to fetch product" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: RouteContext) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const json = await req.json();
    const parsed = updateProductSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
        { status: 400 }
      );
    }

    const { pricePaise, mrpPaise } = parsed.data;
    if (pricePaise !== undefined || mrpPaise !== undefined) {
      const current = await db.product.findUnique({
        where: { id },
        select: { pricePaise: true, mrpPaise: true },
      });
      if (!current) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 });
      }
      if ((mrpPaise ?? current.mrpPaise) < (pricePaise ?? current.pricePaise)) {
        return NextResponse.json(
          { error: "MRP cannot be lower than the selling price" },
          { status: 400 }
        );
      }
    }

    const product = await db.product.update({
      where: { id },
      data: parsed.data,
      include: {
        category: true,
        variants: true,
      },
    });

    try {
      // expire: 0 so the very next storefront request sees the change ("max" would serve stale once)
      revalidateTag("products", { expire: 0 });
    } catch {
      // Ignored outside cache context
    }

    return NextResponse.json({ success: true, product });
  } catch (err) {
    const known = productWriteError(err);
    if (known) return known;
    console.error("PATCH /api/admin/products/[id] error:", err);
    return NextResponse.json({ error: "Failed to update product" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: RouteContext) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    // Toggle active=false or delete if no order dependencies
    const productVariants = await db.variant.findMany({
      where: { productId: id },
      select: { id: true },
    });
    const variantIds = productVariants.map((v) => v.id);

    const orderItemsCount = await db.orderItem.count({
      where: { variantId: { in: variantIds } },
    });

    if (orderItemsCount > 0) {
      // Has order history: soft-deactivate to maintain integrity
      const product = await db.product.update({
        where: { id },
        data: { isActive: false },
      });
      try {
        revalidateTag("products", { expire: 0 });
      } catch {}
      return NextResponse.json({
        success: true,
        deactivated: true,
        message: "Product deactivated (has order history)",
        product,
      });
    }

    await db.product.delete({ where: { id } });
    try {
      revalidateTag("products", { expire: 0 });
    } catch {}

    return NextResponse.json({ success: true, deleted: true });
  } catch (err) {
    console.error("DELETE /api/admin/products/[id] error:", err);
    return NextResponse.json({ error: "Failed to delete product" }, { status: 500 });
  }
}
