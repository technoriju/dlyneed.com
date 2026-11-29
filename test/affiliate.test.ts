import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  cacheLife: () => {},
  cacheTag: () => {},
  revalidateTag: () => {},
}));

import { NextRequest } from "next/server";
import { POST as ProductsPOST, GET as ProductsGET } from "../app/api/admin/products/route";
import { GET as AffiliateRedirectGET } from "../app/api/affiliate/redirect/route";
import { POST as CartPOST } from "../app/api/cart/route";
import { db } from "../lib/db";
import { signAdminSession, ADMIN_SESSION_COOKIE } from "../lib/admin-session";

describe("Affiliate and Dual-Model Product System", () => {
  let adminCookie: string;
  let testCategoryId: string;
  let affiliateProductId: string;
  let affiliateVariantId: string;
  const affiliateSlug = `test-affiliate-watch-${Date.now()}`;
  const targetUrl = "https://www.amazon.in/dp/B08N5WRWNW?tag=shopmate-21";

  beforeAll(async () => {
    const token = await signAdminSession("test-admin");
    adminCookie = `${ADMIN_SESSION_COOKIE}=${token}`;

    const cat = await db.category.findFirst();
    if (!cat) throw new Error("No category found");
    testCategoryId = cat.id;
  });

  afterAll(async () => {
    if (affiliateProductId) {
      await db.affiliateClick.deleteMany({ where: { productId: affiliateProductId } });
      await db.variant.deleteMany({ where: { productId: affiliateProductId } });
      await db.product.deleteMany({ where: { id: affiliateProductId } });
    }
  });

  it("creates an affiliate product with auto-generated variant and affiliate metadata", async () => {
    const req = new NextRequest("http://localhost:3000/api/admin/products", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: adminCookie,
      },
      body: JSON.stringify({
        name: "Test Smart Fitness Tracker",
        slug: affiliateSlug,
        description: "A top rated affiliate fitness band with AMOLED display",
        categoryId: testCategoryId,
        images: ["/images/products/smart-watch.jpg"],
        pricePaise: 249900,
        mrpPaise: 499900,
        productType: "AFFILIATE",
        affiliateUrl: targetUrl,
        affiliatePlatform: "Amazon",
        affiliateButtonText: "Buy on Amazon",
      }),
    });

    const res = await ProductsPOST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.product.productType).toBe("AFFILIATE");
    expect(data.product.affiliateUrl).toBe(targetUrl);
    expect(data.product.affiliatePlatform).toBe("Amazon");
    expect(data.product.affiliateButtonText).toBe("Buy on Amazon");
    expect(data.product.variants.length).toBe(1);

    affiliateProductId = data.product.id;
    affiliateVariantId = data.product.variants[0].id;
  });

  it("blocks customers from adding affiliate products to the internal store cart", async () => {
    const req = new NextRequest("http://localhost:3000/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        variantId: affiliateVariantId,
        qty: 1,
      }),
    });

    const res = await CartPOST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.error).toContain("Affiliate products are purchased directly from partner websites");
  });

  it("redirects customer to the affiliate destination and logs an outbound click", async () => {
    const initialClicks = await db.affiliateClick.count({
      where: { productId: affiliateProductId },
    });
    expect(initialClicks).toBe(0);

    const redirectReq = new NextRequest(
      `http://localhost:3000/api/affiliate/redirect?productId=${affiliateProductId}`,
      {
        headers: {
          referer: "https://shopmate.com/product/" + affiliateSlug,
        },
      }
    );

    const res = await AffiliateRedirectGET(redirectReq);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(targetUrl);

    // Verify click was persisted in DB
    const updatedClicks = await db.affiliateClick.count({
      where: { productId: affiliateProductId },
    });
    expect(updatedClicks).toBe(1);
  });

  it("admin products listing returns affiliate indicators and click count", async () => {
    const req = new NextRequest(
      `http://localhost:3000/api/admin/products?q=${encodeURIComponent(affiliateSlug)}`,
      {
        headers: { Cookie: adminCookie },
      }
    );

    const res = await ProductsGET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.products.length).toBe(1);
    const prod = data.products[0];
    expect(prod.productType).toBe("AFFILIATE");
    expect(prod.affiliatePlatform).toBe("Amazon");
    expect(prod.clickCount).toBe(1);
  });
});
