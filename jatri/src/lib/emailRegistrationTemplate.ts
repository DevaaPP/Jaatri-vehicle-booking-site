/** Transactional account verification only: no marketing, external images or tracking pixels. */
export function emailRegistrationTemplate(otp: string) {
  if (!/^\d{6}$/.test(otp)) throw new Error("Invalid verification code format");
  const subject = "Jaatri | Verify your email";
  const text = [
    "Jaatri | যাত্ৰী",
    "",
    "Verify your Jaatri account",
    "Enter this verification code in the Jaatri website to complete your registration:",
    otp,
    "",
    "Valid for 10 minutes. Never share this code with anyone, including Jaatri support.",
    "If you didn't request this, ignore this email.",
    "",
    "This is an automated account verification message, not a promotional email.",
    "Help: https://www.jaatri.in/contact",
    "Privacy: https://www.jaatri.in/privacy",
    "jaatri.in",
  ].join("\n");
  // Email clients have uneven CSS support: use inline styles and ordinary text.
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#ffffff;color:#142c50;font-family:Arial,sans-serif;font-size:16px;line-height:1.6">
  <div style="max-width:560px;margin:0 auto;padding:24px;box-sizing:border-box">
    <p style="font-weight:700;font-size:20px;margin:0 0 24px;color:#142c50">Jaatri <span lang="as">যাত্ৰী</span></p>
    <h1 style="font-size:24px;line-height:1.25;color:#142c50;margin:0 0 16px">Verify your Jaatri account</h1>
    <p>Enter this verification code on the Jaatri website to complete your registration:</p>
    <p style="font-size:32px;font-weight:700;letter-spacing:5px;color:#142c50;margin:24px 0">${otp}</p>
    <p><strong>Valid for 10 minutes.</strong> Never share this code with anyone, including Jaatri support.</p>
    <p>If you didn't request this, ignore this email.</p>
    <hr style="border:0;border-top:1px solid #b5c2cf;margin:28px 0">
    <p style="font-size:14px;color:#42546a">This is an automated account verification message, not a promotional email.</p>
    <p style="font-size:14px"><a href="https://www.jaatri.in/contact" style="color:#142c50;text-decoration:underline">Get help</a> &nbsp;·&nbsp; <a href="https://www.jaatri.in/privacy" style="color:#142c50;text-decoration:underline">Privacy policy</a></p>
    <p style="font-size:14px;color:#42546a">jaatri.in</p>
  </div>
</body>
</html>`;
  return { subject, text, html };
}
