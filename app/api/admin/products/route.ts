import { NextRequest, NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { getAdminSession } from "@/lib/admin-session";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import { imagePathSchema, productWriteError } from "@/lib/admin-products";

const createProductSchema = z
  .object({
    name: z.string().trim().min(2, "Product name must be at least 2 characters").max(150),
    slug: z.string().trim().min(2).max(150).regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric with hyphens"),
    description: z.string().trim().min(5, "Description must be at least 5 characters"),
    categoryId: z.string().min(1, "Category is required"),
    images: z.array(imagePathSchema).min(1, "At least one image is required"),
    pricePaise: z.number().int().positive("Price must be positive"),
    mrpPaise: z.number().int().positive("MRP must be positive"),
    optionName: z.string().max(60).optional().nullable(),
    isBestSeller: z.boolean().optional().default(false),
    isActive: z.boolean().optional().default(true),
    highlights: z.array(z.string()).optional().default([]),
    // Stored as [{ label, value }], the shape the product page reads
    specs: z
      .array(z.tuple([z.string().max(100), z.string().max(300)]))
      .transform((rows) => rows.map(([label, value]) => ({ label, value })))
      .optional()
      .default([]),
    productType: z.enum(["DIRECT", "AFFILIATE"]).default("DIRECT"),
    affiliateUrl: z.string().trim().url("Valid affiliate URL is required").refine((u) => /^https?:\/\//i.test(u), "Affiliate URL must start with http:// or https://").optional().nullable(),
    affiliatePlatform: z.string().trim().max(60).optional().nullable(),
    affiliateButtonText: z.string().trim().max(60).optional().nullable(),
    variants: z
      .array(
        z.object({
          value: z.string().min(1).max(100),
          sku: z.string().min(1).max(100),
          stock: z.number().int().min(0),
        })
      )
      .optional()
      .default([]),
  })
  .refine((data) => data.mrpPaise >= data.pricePaise, {
    message: "MRP cannot be lower than the selling price",
    path: ["mrpPaise"],
  })
  .refine(
    (data) => {
      if (data.productType === "AFFILIATE" && !data.affiliateUrl) {
        return false;
      }
      return true;
    },
    {
      message: "Affiliate URL is required for affiliate products",
      path: ["affiliateUrl"],
    }
  )
  .refine(
    (data) => {
      if (data.productType === "DIRECT" && (!data.variants || data.variants.length === 0)) {
        return false;
      }
      return true;
    },
    {
      message: "At least one variant/SKU is required for direct products",
      path: ["variants"],
    }
  );

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.toLowerCase();
    const category = searchParams.get("category");
    const status = searchParams.get("status"); // "active" | "inactive" | null
    const type = searchParams.get("type"); // "direct" | "affiliate" | null

    const where: Prisma.ProductWhereInput = {};
    if (category) {
      where.category = { slug: category };
    }
    if (status === "active") {
      where.isActive = true;
    } else if (status === "inactive") {
      where.isActive = false;
    }
    if (type === "direct") {
      where.productType = "DIRECT";
    } else if (type === "affiliate") {
      where.productType = "AFFILIATE";
    }

    let products = await db.product.findMany({
      where,
      include: {
        category: {
          select: { id: true, name: true, slug: true },
        },
        variants: true,
        _count: {
          select: { clicks: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    if (q) {
      products = products.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          p.category.name.toLowerCase().includes(q)
      );
    }

    const enriched = products.map((p) => {
      const totalStock = p.variants.reduce((sum, v) => sum + v.stock, 0);
      return {
        ...p,
        totalStock,
        clickCount: p._count?.clicks ?? 0,
      };
    });

    return NextResponse.json({ products: enriched });
  } catch (err) {
    console.error("GET /api/admin/products error:", err);
    return NextResponse.json({ error: "Failed to fetch products" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const json = await req.json();
    const parsed = createProductSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid product data" },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // Check slug uniqueness
    const existing = await db.product.findUnique({
      where: { slug: data.slug },
    });
    if (existing) {
      return NextResponse.json(
        { error: `Product with slug "${data.slug}" already exists.` },
        { status: 400 }
      );
    }

    const variantsToCreate =
      data.productType === "AFFILIATE" && (!data.variants || data.variants.length === 0)
        ? [
            {
              value: "Standard",
              sku: `AFF-${data.slug.slice(0, 30)}-${Date.now().toString().slice(-4)}`,
              stock: 9999,
            },
          ]
        : data.variants;

    const product = await db.product.create({
      data: {
        name: data.name,
        slug: data.slug,
        description: data.description,
        categoryId: data.categoryId,
        images: data.images,
        pricePaise: data.pricePaise,
        mrpPaise: data.mrpPaise,
        optionName: data.optionName || null,
        isBestSeller: data.isBestSeller,
        isActive: data.isActive,
        highlights: data.highlights,
        specs: data.specs,
        productType: data.productType,
        affiliateUrl: data.affiliateUrl || null,
        affiliatePlatform: data.affiliatePlatform || null,
        affiliateButtonText: data.affiliateButtonText || null,
        variants: {
          create: variantsToCreate.map((v) => ({
            value: v.value,
            sku: v.sku,
            stock: v.stock,
          })),
        },
      },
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
    console.error("POST /api/admin/products error:", err);
    return NextResponse.json({ error: "Failed to create product" }, { status: 500 });
  }
}
