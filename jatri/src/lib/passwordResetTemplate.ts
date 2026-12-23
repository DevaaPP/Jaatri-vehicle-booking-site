/** Transactional security message, without external images or tracking. */
export function passwordResetTemplate(code: string) {
  if (!/^\d{6}$/.test(code)) throw new Error("Invalid reset code");
  const subject = "Jaatri | Reset your password";
  const text = [
    "Jaatri | যাত্ৰী", "", "Reset your Jaatri password",
    "Enter this code on the Jaatri website:", code, "",
    "The code expires in 10 minutes. Never share it, including with Jaatri support.",
    "If you did not request a password reset, ignore this email. Your password has not changed.",
    "Help: https://www.jaatri.in/contact", "Privacy: https://www.jaatri.in/privacy",
  ].join("\n");
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#fff;color:#142c50;font-family:Arial,sans-serif;font-size:16px;line-height:1.6">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="font-weight:700;font-size:20px">Jaatri <span lang="as">যাত্ৰী</span></p><h1 style="font-size:24px">Reset your Jaatri password</h1>
<p>Enter this code on the Jaatri website:</p><p style="font-size:32px;font-weight:700;letter-spacing:5px">${code}</p>
<p><strong>Valid for 10 minutes.</strong> Never share this code, including with Jaatri support.</p>
<p>If you did not request a reset, ignore this email. Your password has not changed.</p><hr>
<p style="font-size:14px">Automated account security message. <a href="https://www.jaatri.in/contact">Get help</a> · <a href="https://www.jaatri.in/privacy">Privacy policy</a></p>
</div></body></html>`;
  return { subject, text, html };
}
