import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-session";
import { db } from "@/lib/db";
import { OrderStatus, type Prisma } from "@/lib/generated/prisma/client";
import type { AddressSnapshot } from "@/lib/order-types";

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdminSession(req);
    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const q = searchParams.get("q")?.toLowerCase();

    const where: Prisma.OrderWhereInput = {};
    // Ignore unknown values instead of letting Prisma throw a 500
    if (status && (Object.values(OrderStatus) as string[]).includes(status)) {
      where.status = status as OrderStatus;
    }

    let orders = await db.order.findMany({
      where,
      include: {
        user: {
          select: { id: true, name: true, phone: true, email: true },
        },
        items: true,
        events: {
          orderBy: { at: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    if (q) {
      orders = orders.filter((o) => {
        const addr = (o.addressSnapshot ?? {}) as AddressSnapshot;
        return (
          o.id.toLowerCase().includes(q) ||
          o.user.name.toLowerCase().includes(q) ||
          o.user.phone.includes(q) ||
          (addr.name && addr.name.toLowerCase().includes(q)) ||
          (o.awb && o.awb.toLowerCase().includes(q))
        );
      });
    }

    return NextResponse.json({ orders });
  } catch (err) {
    console.error("GET /api/admin/orders error:", err);
    return NextResponse.json({ error: "Failed to fetch orders" }, { status: 500 });
  }
}
