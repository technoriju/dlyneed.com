import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { Prisma } from "@/lib/generated/prisma/client";
import { getCheckoutPricing } from "@/lib/checkout-pricing";
import { decrementStock, OutOfStockError } from "@/lib/orders";
import { createRazorpayOrder } from "@/lib/razorpay";
import { getSessionUser } from "@/lib/session";

const createOrderSchema = z.object({
  addressId: z.string().min(1, "Delivery address is required"),
  delivery: z.enum(["standard", "express"]).default("standard"),
  paymentMethod: z.enum(["upi", "card", "netbanking", "wallet", "cod"]).default("upi"),
  couponCode: z.string().nullable().optional(),
});

/**
 * Generates the next sequential Order ID in the format SM10440+ (spec §4, §5).
 */
async function generateNextOrderId(): Promise<string> {
  const count = await db.order.count();
  let candidateNum = 10440 + count;
  let candidateId = `SM${candidateNum}`;

  while (await db.order.findUnique({ where: { id: candidateId } })) {
    candidateNum++;
    candidateId = `SM${candidateNum}`;
  }

  return candidateId;
}

/**
 * Runs `create` with the next order ID, retrying when a concurrent checkout
 * took the same ID (unique constraint violation).
 */
async function createWithOrderId<T>(create: (orderId: string) => Promise<T>): Promise<T> {
  const maxAttempts = 5;
  for (let attempt = 1; ; attempt++) {
    const orderId = await generateNextOrderId();
    try {
      return await create(orderId);
    } catch (err) {
      const isIdCollision =
        err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
      if (!isIdCollision || attempt >= maxAttempts) throw err;
    }
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getSessionUser(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const json = await req.json();
    const parsed = createOrderSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid order parameters" },
        { status: 400 }
      );
    }

    const { addressId, delivery, paymentMethod, couponCode } = parsed.data;

    // Verify address belongs to user
    const address = await db.address.findFirst({
      where: { id: addressId, userId: user.id },
    });
    if (!address) {
      return NextResponse.json({ error: "Selected address not found" }, { status: 400 });
    }

    const pricing = await getCheckoutPricing(user.id, { delivery, paymentMethod, couponCode });
    const { items } = pricing;
    if (items.length === 0) {
      return NextResponse.json({ error: "Cart is empty" }, { status: 400 });
    }

    // Cart lines are already capped at available stock; this catches sold-out items
    const unavailable = items.find((item) => item.stock < item.qty);
    if (unavailable) {
      return NextResponse.json(
        { error: `${unavailable.name} is out of stock. Please remove it from your cart.` },
        { status: 409 }
      );
    }

    const isCod = paymentMethod === "cod";
    if (isCod && !pricing.codAvailable) {
      return NextResponse.json(
        { error: "Cash on delivery is not available for orders over ₹10,000" },
        { status: 400 }
      );
    }

    const { subtotalPaise, shippingPaise, feesPaise, totalPaise } = pricing;
    const validCouponCode = pricing.couponCode;
    const discountPaise = pricing.totalSavingsPaise;

    const addressSnapshot = {
      name: address.name,
      phone: address.phone,
      line1: address.line1,
      line2: address.line2 || "",
      city: address.city,
      state: address.state,
      pincode: address.pincode,
      type: address.type,
    };

    const orderData = (orderId: string) => ({
      id: orderId,
      userId: user.id,
      addressSnapshot,
      delivery,
      paymentMethod,
      subtotalPaise,
      discountPaise,
      couponCode: validCouponCode,
      shippingPaise,
      feesPaise,
      totalPaise,
      items: {
        create: items.map((item) => ({
          variantId: item.variantId,
          name: item.name,
          option: item.optionValue || null,
          image: item.image,
          unitPaise: item.pricePaise,
          qty: item.qty,
        })),
      },
    });

    if (isCod) {
      // Direct confirmation for COD orders (spec §6)
      let orderId: string;
      try {
        orderId = await createWithOrderId((id) =>
          db.$transaction(async (tx) => {
            await tx.order.create({
              data: {
                ...orderData(id),
                status: "CONFIRMED",
                events: {
                  create: { status: "CONFIRMED", note: "Order placed via Cash on Delivery" },
                },
              },
            });

            // Decrement stock only if still available (another order may have taken it)
            const shortItems = await decrementStock(tx, items);
            if (shortItems.length > 0) {
              throw new OutOfStockError(shortItems);
            }

            await tx.cartItem.deleteMany({ where: { userId: user.id } });
            return id;
          })
        );
      } catch (err) {
        if (err instanceof OutOfStockError) {
          return NextResponse.json(
            { error: `${err.items.join(", ")} just went out of stock. Please update your cart.` },
            { status: 409 }
          );
        }
        throw err;
      }

      return NextResponse.json({
        success: true,
        orderId,
        isCod: true,
        status: "CONFIRMED",
        redirectUrl: `/order/${orderId}/confirmed`,
      });
    }

    // Online payment flow: reserve the order row first (so the ID is final),
    // then create the Razorpay order for it.
    const orderId = await createWithOrderId(async (id) => {
      await db.order.create({
        data: {
          ...orderData(id),
          status: "PENDING_PAYMENT",
          events: {
            create: {
              status: "PENDING_PAYMENT",
              note: `Order initiated, awaiting ${paymentMethod.toUpperCase()} payment via Razorpay`,
            },
          },
        },
      });
      return id;
    });

    let rzpOrder;
    try {
      rzpOrder = await createRazorpayOrder({
        amountPaise: totalPaise,
        receipt: orderId,
        notes: { orderId, userId: user.id },
      });
    } catch (err) {
      console.error(`Razorpay order creation failed for ${orderId}:`, err);
      await db.order.delete({ where: { id: orderId } });
      return NextResponse.json(
        { error: "Payment gateway is unavailable. Please try again in a moment." },
        { status: 502 }
      );
    }

    await db.order.update({
      where: { id: orderId },
      data: { razorpayOrderId: rzpOrder.id },
    });

    return NextResponse.json({
      success: true,
      orderId,
      isCod: false,
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: "INR",
      keyId: rzpOrder.keyId,
      isMock: rzpOrder.isMock ?? false,
      prefill: {
        name: address.name,
        contact: address.phone,
        email: user.email || undefined,
      },
    });
  } catch (err) {
    console.error("POST /api/checkout/create-order error:", err);
    return NextResponse.json({ error: "Failed to create order" }, { status: 500 });
  }
}
