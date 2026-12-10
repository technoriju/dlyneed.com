import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  ADMIN_COOKIE_NAME,
  isValidAdminPasscode,
  setAdminCookie,
  signAdminSession,
} from "@/lib/admin-session";
import { checkRateLimit } from "@/lib/auth-service";
import { getClientIp } from "@/lib/client-ip";

const ADMIN_LOGIN_MAX_ATTEMPTS = 5;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60 * 1000;

const loginSchema = z.object({
  passcode: z.string().min(1, "Passcode is required"),
  username: z.string().optional().default("admin"),
});

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req) ?? "unknown";
    if (!checkRateLimit(`admin-login:${ip}`, ADMIN_LOGIN_MAX_ATTEMPTS, ADMIN_LOGIN_WINDOW_MS)) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait 15 minutes." },
        { status: 429 }
      );
    }

    const json = await req.json();
    const parsed = loginSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ error: "Passcode is required" }, { status: 400 });
    }

    const { passcode, username } = parsed.data;

    if (!isValidAdminPasscode(passcode)) {
      return NextResponse.json({ error: "Invalid admin passcode" }, { status: 401 });
    }

    const token = await signAdminSession(username);
    await setAdminCookie(token);

    const res = NextResponse.json({ success: true, username });
    res.cookies.set(ADMIN_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });

    return res;
  } catch (err) {
    console.error("Admin login error:", err);
    return NextResponse.json({ error: "Failed to login" }, { status: 500 });
  }
}
