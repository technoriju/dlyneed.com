// SMS Provider interface (spec §1, §6, §7)
// Demo mode (lib/demo.ts): no SMS is sent; the code is logged and returned so
// the login screen can show it. Proper flow: sent via MSG91.
import { isDemoMode } from "@/lib/demo";

export interface SendSmsParams {
  phone: string;
  code: string;
}

export interface SendSmsResult {
  success: boolean;
  messageId?: string;
  mockCode?: string;
}

export async function sendOtpSms({ phone, code }: SendSmsParams): Promise<SendSmsResult> {
  const isDemo = isDemoMode();
  const msg91Key = process.env.MSG91_AUTH_KEY;

  if (msg91Key && !isDemo) {
    // Production MSG91 integration placeholder
    try {
      const templateId = process.env.MSG91_OTP_TEMPLATE_ID || "";
      const res = await fetch(`https://control.msg91.com/api/v5/otp?template_id=${templateId}&mobile=${phone.replace(/\D/g, "")}&otp=${code}`, {
        headers: { authkey: msg91Key },
      });
      const data = await res.json();
      if (!res.ok || data.type !== "success") {
        console.error("MSG91 SMS send failed:", res.status, data);
        return { success: false };
      }
      return { success: true, messageId: data.request_id };
    } catch (err) {
      console.error("MSG91 SMS send error:", err);
      return { success: false };
    }
  }

  if (!isDemo) {
    // Proper flow without a provider: fail instead of silently "sending" nothing.
    console.error("No SMS provider configured: set MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID");
    return { success: false };
  }

  // Demo SMS provider
  console.log(`\n========================================`);
  console.log(`📱 [SMS SIMULATOR]`);
  console.log(`   To: ${phone}`);
  console.log(`   Code: ${code}`);
  console.log(`   Valid for: 5 minutes`);
  console.log(`========================================\n`);

  return {
    success: true,
    messageId: `mock_${Date.now()}`,
    mockCode: code,
  };
}
