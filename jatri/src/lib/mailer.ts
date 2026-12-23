import { Resend } from "resend";

export interface MailResult {
  success: boolean;
  messageId?: string;
  error?: string;
  isSimulated?: boolean;
}

export function isMailConfigured(): boolean {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const sender = process.env.RESEND_FROM_EMAIL?.trim();
  return Boolean(apiKey && !apiKey.includes("your_") && !apiKey.startsWith("re_your") && sender);
}

export const sendMail = async (
  to: string,
  subject: string,
  html: string,
  text?: string
): Promise<MailResult> => {
  if (!isMailConfigured()) {
    // Local development can exercise the UI without sending real email.
    // Never simulate delivery or log a verification code in production.
    if (process.env.NODE_ENV === "development") {
      return { success: true, isSimulated: true };
    }
    console.warn("Email delivery is not configured.");
    return { success: false, error: "Email delivery unavailable" };
  }

  try {
    const resend = new Resend(process.env.RESEND_API_KEY!.trim());
    const response = await resend.emails.send({
      from: process.env.RESEND_FROM_EMAIL!.trim(),
      to,
      subject,
      html,
      ...(text ? { text } : {}),
    });

    if (response.error || !response.data?.id) {
      // Provider error payloads can contain recipient addresses or message data.
      console.warn("Email provider did not accept the message.");
      return { success: false, error: "Email delivery unavailable" };
    }

    return { success: true, messageId: response.data.id };
  } catch {
    console.warn("Email provider request failed.");
    return { success: false, error: "Email delivery unavailable" };
  }
};
