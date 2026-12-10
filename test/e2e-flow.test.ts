import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  cacheLife: () => {},
  cacheTag: () => {},
  revalidateTag: () => {},
}));

import { NextRequest, type NextResponse } from "next/server";
// Admin
import { POST as AdminLoginPOST } from "../app/api/admin/auth/login/route";
import { POST as AdminProductsPOST } from "../app/api/admin/products/route";
import { PATCH as AdminProductPATCH } from "../app/api/admin/products/[id]/route";
import { GET as AdminOrdersGET } from "../app/api/admin/orders/route";
import { GET as AdminOrderGET } from "../app/api/admin/orders/[id]/route";
import { PATCH as AdminStatusPATCH } from "../app/api/admin/orders/[id]/status/route";
import { POST as AdminRefundPOST } from "../app/api/admin/orders/[id]/refund/route";
// Storefront
import { GET as ProductsGET } from "../app/api/products/route";
import { POST as OtpSendPOST } from "../app/api/auth/otp/send/route";
import { POST as OtpVerifyPOST } from "../app/api/auth/otp/verify/route";
import { POST as ProfilePOST } from "../app/api/auth/profile/route";
import { POST as AddressesPOST } from "../app/api/addresses/route";
import { POST as CartPOST } from "../app/api/cart/route";
import { POST as CreateOrderPOST } from "../app/api/checkout/create-order/route";
import { POST as VerifyPOST } from "../app/api/checkout/verify/route";
import { GET as MyOrdersGET } from "../app/api/orders/route";
import { GET as MyOrderGET } from "../app/api/orders/[id]/route";
import { POST as CancelPOST } from "../app/api/orders/[id]/cancel/route";
import { POST as ReturnPOST } from "../app/api/orders/[id]/return/route";
import { ADMIN_COOKIE_NAME, getAdminPasscode } from "../lib/admin-session";
import { getProductBySlug } from "../lib/catalog";
import { db } from "../lib/db";
import { isDemoMode } from "../lib/demo";
import { PENDING_COOKIE_NAME, SESSION_COOKIE_NAME } from "../lib/session";

/**
 * End-to-end through the real route handlers and database:
 * admin adds a product -> it shows on the storefront -> a customer signs up
 * and orders it -> the order shows in the admin -> the admin fulfils it ->
 * the customer sees each status -> return, refund and cancel keep stock right.
 */
const BASE = "http://localhost:3000";
const RUN = Date.now().toString().slice(-6);
const SLUG = `e2e-flow-product-${RUN}`;
const SKU = `E2E-${RUN}`;
const PHONE = `98${RUN}11`; // 10 digits, starts with 9

let adminCookie = "";
let userCookie = "";
let productId = "";
let variantId = "";
let userId = "";
let addressId = "";
let codOrderId = "";
let paidOrderId = "";

const req = (path: string, method = "GET", body?: unknown, cookie = "") =>
  new NextRequest(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const cookieFrom = (res: NextResponse, name: string) => {
  const value = res.cookies.get(name)?.value;
  expect(value, `${name} cookie`).toBeTruthy();
  return `${name}=${value}`;
};

const stockOf = async () => (await db.variant.findUnique({ where: { id: variantId } }))!.stock;

describe("E2E: admin product -> storefront -> order -> admin fulfilment", () => {
  it("runs in demo mode (OTP on screen, simulated payments)", () => {
    expect(isDemoMode()).toBe(true);
  });

  it("admin logs in", async () => {
    const res = await AdminLoginPOST(req("/api/admin/auth/login", "POST", { passcode: getAdminPasscode() }));
    expect(res.status).toBe(200);
    adminCookie = cookieFrom(res, ADMIN_COOKIE_NAME);
  });

  it("admin creates a product", async () => {
    const category = await db.category.findFirstOrThrow({ where: { slug: "electronics" } });
    const res = await AdminProductsPOST(
      req("/api/admin/products", "POST", {
        name: `E2E Flow Speaker ${RUN}`,
        slug: SLUG,
        description: "Portable speaker created by the end-to-end test.",
        categoryId: category.id,
        images: ["/images/products/headphones.jpg"],
        pricePaise: 149900,
        mrpPaise: 199900,
        optionName: "Colour",
        isActive: true,
        variants: [{ value: "Black", sku: SKU, stock: 10 }],
      }, adminCookie)
    );
    expect(res.status).toBe(200);
    const { product } = await res.json();
    productId = product.id;
    variantId = product.variants[0].id;
    expect(product.variants[0].stock).toBe(10);
  });

  it("storefront shows the new product (product page + shop search API)", async () => {
    const detail = await getProductBySlug(SLUG);
    expect(detail).not.toBeNull();
    expect(detail!.name).toBe(`E2E Flow Speaker ${RUN}`);
    expect(detail!.pricePaise).toBe(149900);

    const res = await ProductsGET(req(`/api/products?q=${encodeURIComponent(`E2E Flow Speaker ${RUN}`)}`));
    expect(res.status).toBe(200);
    const body = await res.json();
    const list = body.products ?? body;
    expect(list.some((p: { slug: string }) => p.slug === SLUG)).toBe(true);
  });

  it("deactivating in admin hides it from the storefront; reactivating shows it again", async () => {
    const off = await AdminProductPATCH(req(`/api/admin/products/${productId}`, "PATCH", { isActive: false }, adminCookie), ctx(productId));
    expect(off.status).toBe(200);
    expect(await getProductBySlug(SLUG)).toBeNull();

    const on = await AdminProductPATCH(req(`/api/admin/products/${productId}`, "PATCH", { isActive: true }, adminCookie), ctx(productId));
    expect(on.status).toBe(200);
    expect(await getProductBySlug(SLUG)).not.toBeNull();
  });

  it("customer signs up with OTP and completes profile", async () => {
    const send = await OtpSendPOST(req("/api/auth/otp/send", "POST", { phone: PHONE }));
    expect(send.status).toBe(200);
    const { devOtp } = await send.json();
    expect(devOtp).toMatch(/^\d{6}$/);

    const verify = await OtpVerifyPOST(req("/api/auth/otp/verify", "POST", { phone: PHONE, code: devOtp }));
    expect(verify.status).toBe(200);
    expect((await verify.json()).isNew).toBe(true);
    const pending = cookieFrom(verify, PENDING_COOKIE_NAME);

    const profile = await ProfilePOST(req("/api/auth/profile", "POST", { name: "E2E Customer", email: "e2e@shopmate.test" }, pending));
    expect(profile.status).toBe(200);
    userCookie = cookieFrom(profile, SESSION_COOKIE_NAME);
    const { user } = await profile.json();
    userId = user.id;
    // Stored normalized, so the next login finds the same account
    expect(user.phone).toBe(`+91${PHONE}`);
  });

  it("returning customer logs in straight to their account (no re-signup)", async () => {
    const send = await OtpSendPOST(req("/api/auth/otp/send", "POST", { phone: PHONE }));
    const { devOtp } = await send.json();
    const verify = await OtpVerifyPOST(req("/api/auth/otp/verify", "POST", { phone: PHONE, code: devOtp }));
    expect(verify.status).toBe(200);
    const body = await verify.json();
    expect(body.isNew).toBe(false);
    expect(body.user.id).toBe(userId);
    userCookie = cookieFrom(verify, SESSION_COOKIE_NAME);
  });

  it("customer adds an address", async () => {
    const res = await AddressesPOST(
      req("/api/addresses", "POST", {
        name: "E2E Customer",
        phone: PHONE,
        line1: "42 Test Street, Andheri",
        city: "Mumbai",
        state: "Maharashtra",
        pincode: "400053",
        type: "Home",
      }, userCookie)
    );
    expect(res.status).toBe(200);
    addressId = (await res.json()).address.id;
  });

  it("customer places a COD order for 2 units -> stock 10 -> 8", async () => {
    const cart = await CartPOST(req("/api/cart", "POST", { variantId, qty: 2 }, userCookie));
    expect(cart.status).toBe(200);

    const res = await CreateOrderPOST(
      req("/api/checkout/create-order", "POST", { addressId, delivery: "standard", paymentMethod: "cod" }, userCookie)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("CONFIRMED");
    codOrderId = body.orderId;
    expect(await stockOf()).toBe(8);
  });

  it("customer places a prepaid (UPI) order and pays -> stock 8 -> 7", async () => {
    await CartPOST(req("/api/cart", "POST", { variantId, qty: 1 }, userCookie));
    const res = await CreateOrderPOST(
      req("/api/checkout/create-order", "POST", { addressId, delivery: "standard", paymentMethod: "upi" }, userCookie)
    );
    expect(res.status).toBe(200);
    const created = await res.json();
    paidOrderId = created.orderId;
    expect(created.isMock).toBe(true);
    // Stock is only taken once payment succeeds
    expect(await stockOf()).toBe(8);

    const verify = await VerifyPOST(
      req("/api/checkout/verify", "POST", {
        orderId: paidOrderId,
        razorpay_order_id: created.razorpayOrderId,
        razorpay_payment_id: `pay_e2e_${RUN}`,
        razorpay_signature: "simulated_success",
      }, userCookie)
    );
    expect(verify.status).toBe(200);
    expect(await stockOf()).toBe(7);
  });

  it("customer sees both orders in My Orders", async () => {
    const res = await MyOrdersGET(req("/api/orders", "GET", undefined, userCookie));
    expect(res.status).toBe(200);
    const { orders } = await res.json();
    const ids = orders.map((o: { id: string }) => o.id);
    expect(ids).toContain(codOrderId);
    expect(ids).toContain(paidOrderId);
  });

  it("admin sees both orders with customer, items and address", async () => {
    const list = await AdminOrdersGET(req(`/api/admin/orders?q=${encodeURIComponent("E2E Customer")}`, "GET", undefined, adminCookie));
    expect(list.status).toBe(200);
    const { orders } = await list.json();
    const byId = new Map(orders.map((o: { id: string }) => [o.id, o]));
    expect(byId.has(codOrderId)).toBe(true);
    expect(byId.has(paidOrderId)).toBe(true);

    const detail = await AdminOrderGET(req(`/api/admin/orders/${codOrderId}`, "GET", undefined, adminCookie), ctx(codOrderId));
    const { order } = await detail.json();
    expect(order.status).toBe("CONFIRMED");
    expect(order.paymentMethod).toBe("cod");
    expect(order.user.name).toBe("E2E Customer");
    expect(order.addressSnapshot.city).toBe("Mumbai");
    expect(order.items[0]).toMatchObject({ variantId, qty: 2, unitPaise: 149900 });
    expect(order.totalPaise).toBeGreaterThanOrEqual(2 * 149900);

    const paid = await AdminOrderGET(req(`/api/admin/orders/${paidOrderId}`, "GET", undefined, adminCookie), ctx(paidOrderId));
    const paidOrder = (await paid.json()).order;
    expect(paidOrder.status).toBe("CONFIRMED");
    expect(paidOrder.razorpayPaymentId).toBe(`pay_e2e_${RUN}`);
  });

  it("admin fulfils the COD order and the customer sees each step", async () => {
    const steps: Array<{ status: string; awb?: string }> = [
      { status: "PACKED" },
      { status: "SHIPPED", awb: `AWB${RUN}` },
      { status: "OUT_FOR_DELIVERY" },
      { status: "DELIVERED" },
    ];
    for (const step of steps) {
      const res = await AdminStatusPATCH(
        req(`/api/admin/orders/${codOrderId}/status`, "PATCH", step, adminCookie),
        ctx(codOrderId)
      );
      expect(res.status, `admin -> ${step.status}`).toBe(200);
      // The admin order screen re-renders from this response, customer included
      expect((await res.json()).order.user.name).toBe("E2E Customer");

      const mine = await MyOrderGET(req(`/api/orders/${codOrderId}`, "GET", undefined, userCookie), ctx(codOrderId));
      const { order } = await mine.json();
      expect(order.status).toBe(step.status);
    }

    const mine = await MyOrderGET(req(`/api/orders/${codOrderId}`, "GET", undefined, userCookie), ctx(codOrderId));
    const { order } = await mine.json();
    expect(order.awb).toBe(`AWB${RUN}`);
    expect(order.events.map((e: { status: string }) => e.status)).toEqual([
      "CONFIRMED",
      "PACKED",
      "SHIPPED",
      "OUT_FOR_DELIVERY",
      "DELIVERED",
    ]);
  });

  it("customer requests a return -> admin sees it -> admin refunds -> stock 7 -> 9", async () => {
    const ret = await ReturnPOST(req(`/api/orders/${codOrderId}/return`, "POST", { reason: "E2E return" }, userCookie), ctx(codOrderId));
    expect(ret.status).toBe(200);

    const pending = await AdminOrdersGET(req("/api/admin/orders?status=RETURN_REQUESTED", "GET", undefined, adminCookie));
    const { orders } = await pending.json();
    expect(orders.some((o: { id: string }) => o.id === codOrderId)).toBe(true);

    const refund = await AdminRefundPOST(req(`/api/admin/orders/${codOrderId}/refund`, "POST", undefined, adminCookie), ctx(codOrderId));
    expect(refund.status).toBe(200);
    expect((await refund.json()).order.user.name).toBe("E2E Customer");
    expect(await stockOf()).toBe(9);

    const mine = await MyOrderGET(req(`/api/orders/${codOrderId}`, "GET", undefined, userCookie), ctx(codOrderId));
    expect((await mine.json()).order.status).toBe("REFUNDED");
  });

  it("customer cancels the paid order -> auto refund -> admin sees it cancelled -> stock 9 -> 10", async () => {
    const res = await CancelPOST(req(`/api/orders/${paidOrderId}/cancel`, "POST", { reason: "E2E cancel" }, userCookie), ctx(paidOrderId));
    expect(res.status).toBe(200);
    expect(await stockOf()).toBe(10);

    const detail = await AdminOrderGET(req(`/api/admin/orders/${paidOrderId}`, "GET", undefined, adminCookie), ctx(paidOrderId));
    const { order } = await detail.json();
    expect(order.status).toBe("CANCELLED");
    const notes = order.events.map((e: { note: string | null }) => e.note ?? "").join(" | ");
    expect(notes).toMatch(/refund/i);
    expect(notes).not.toMatch(/Refund failed/);

    // Auto-refunded, so the admin refund endpoint must not refund it twice
    const again = await AdminRefundPOST(req(`/api/admin/orders/${paidOrderId}/refund`, "POST", undefined, adminCookie), ctx(paidOrderId));
    expect(again.status).toBe(400);
  });

  afterAll(async () => {
    if (userId) {
      await db.order.deleteMany({ where: { userId } });
      await db.user.deleteMany({ where: { id: userId } });
    }
    await db.otpVerification.deleteMany({ where: { phone: `+91${PHONE}` } });
    await db.product.deleteMany({ where: { slug: { startsWith: "e2e-flow-product-" } } });
  });
});
