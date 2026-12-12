import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/admin-session";
import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";

const expiresAtSchema = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), "Invalid expiry date")
  .optional()
  .nullable();

const PERCENT_TOO_HIGH = "A percentage discount cannot exceed 100%";

const isNotFound = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025";

const createCouponSchema = z.object({
  code: z
    .string()
    .trim()
    .min(3, "Coupon code must be at least 3 characters")
    .max(30, "Coupon code must be at most 30 characters")
    .toUpperCase(),
  type: z.enum(["percent", "flat"]),
  value: z.number().int().positive("Value must be positive"),
  maxDiscountPaise: z.number().int().positive().optional().nullable(),
  minOrderPaise: z.number().int().min(0).optional().default(0),
  isActive: z.boolean().optional().default(true),
  expiresAt: expiresAtSchema,
  perUserLimit: z.number().int().positive().optional().default(1),
}).refine((d) => d.type !== "percent" || d.value <= 100, {
  message: PERCENT_TOO_HIGH,
  path: ["value"],
});

const patchCouponSchema = z.object({
  code: z.string().toUpperCase(),
  type: z.enum(["percent", "flat"]).optional(),
  value: z.number().int().positive().optional(),
  maxDiscountPaise: z.number().int().positive().optional().nullable(),
  minOrderPaise: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
  expiresAt: expiresAtSchema,
  perUserLimit: z.number().int().positive().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const coupons = await db.coupon.findMany({
      orderBy: { code: "asc" },
    });

    return NextResponse.json({ coupons });
  } catch (err) {
    console.error("GET /api/admin/coupons error:", err);
    return NextResponse.json({ error: "Failed to fetch coupons" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const json = await req.json();
    const parsed = createCouponSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid coupon data" },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const existing = await db.coupon.findUnique({
      where: { code: data.code },
    });
    if (existing) {
      return NextResponse.json(
        { error: `Coupon code "${data.code}" already exists` },
        { status: 400 }
      );
    }

    const coupon = await db.coupon.create({
      data: {
        code: data.code,
        type: data.type,
        value: data.value,
        maxDiscountPaise: data.maxDiscountPaise || null,
        minOrderPaise: data.minOrderPaise,
        isActive: data.isActive,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        perUserLimit: data.perUserLimit,
      },
    });

    return NextResponse.json({ success: true, coupon });
  } catch (err) {
    console.error("POST /api/admin/coupons error:", err);
    return NextResponse.json({ error: "Failed to create coupon" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const json = await req.json();
    const parsed = patchCouponSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update data" },
        { status: 400 }
      );
    }

    const { code, expiresAt, ...rest } = parsed.data;

    if (rest.type !== undefined || rest.value !== undefined) {
      const current = await db.coupon.findUnique({ where: { code } });
      if (!current) {
        return NextResponse.json({ error: "Coupon not found" }, { status: 404 });
      }
      if ((rest.type ?? current.type) === "percent" && (rest.value ?? current.value) > 100) {
        return NextResponse.json({ error: PERCENT_TOO_HIGH }, { status: 400 });
      }
    }

    const coupon = await db.coupon.update({
      where: { code },
      data: {
        ...rest,
        ...(expiresAt !== undefined
          ? { expiresAt: expiresAt ? new Date(expiresAt) : null }
          : {}),
      },
    });

    return NextResponse.json({ success: true, coupon });
  } catch (err) {
    if (isNotFound(err)) {
      return NextResponse.json({ error: "Coupon not found" }, { status: 404 });
    }
    console.error("PATCH /api/admin/coupons error:", err);
    return NextResponse.json({ error: "Failed to update coupon" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const code = searchParams.get("code")?.toUpperCase();
    if (!code) {
      return NextResponse.json({ error: "Coupon code required" }, { status: 400 });
    }

    await db.coupon.delete({ where: { code } });

    return NextResponse.json({ success: true });
  } catch (err) {
    if (isNotFound(err)) {
      return NextResponse.json({ error: "Coupon not found" }, { status: 404 });
    }
    console.error("DELETE /api/admin/coupons error:", err);
    return NextResponse.json({ error: "Failed to delete coupon" }, { status: 500 });
  }
}
