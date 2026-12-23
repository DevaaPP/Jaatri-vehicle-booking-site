// Shared client/server rules for NEW password registrations. Existing users
// may still sign in with their earlier passwords; do not silently truncate.
export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_BYTES = 72; // bcrypt input limit, not JS string length.

// Small local denylist of obviously common long passwords and site-specific
// examples. A larger compromised-password corpus is a separate improvement.
const COMMON_PASSWORDS = new Set([
  "password1234", "password12345", "123456789012", "1234567890123",
  "qwertyuiop12", "welcome12345", "adminadmin123", "jaatri123456",
  "passwordpassword", "password12345678", "password123456789", "passwordpassword123",
  "123456789012345", "1234567890123456", "12345678901234567890",
  "qwertyuiopasdfgh", "qwertyuiopasdfghjkl", "qwertyuiop123456",
  "iloveyouiloveyou", "letmeinletmeinletmein", "jaatrijaatrijaatri",
  "ridenowridenowridenow", "correcthorsebatterystaple",
]);

export function passwordPolicy(password: string) {
  const length = Array.from(password).length;
  const bytes = new TextEncoder().encode(password).length;
  const longEnough = length >= MIN_PASSWORD_LENGTH;
  const withinLimit = bytes <= MAX_PASSWORD_BYTES;
  const hasUppercase = /\p{Lu}/u.test(password);
  const hasLowercase = /\p{Ll}/u.test(password);
  const hasNumber = /\p{Nd}/u.test(password);
  const hasSymbol = /[\p{P}\p{S}]/u.test(password);
  const common = COMMON_PASSWORDS.has(password.toLowerCase()) || /^(.)\1+$/u.test(password);
  const requirements = [
    { label: `At least ${MIN_PASSWORD_LENGTH} characters`, met: longEnough },
    { label: "At least one uppercase letter (A–Z)", met: hasUppercase },
    { label: "At least one lowercase letter (a–z)", met: hasLowercase },
    { label: "At least one number (0–9)", met: hasNumber },
    { label: "At least one symbol (!@#$…)", met: hasSymbol },
  ];
  const unmet = requirements.find(requirement => !requirement.met);
  // Keep bcrypt's input-size guard, but only surface it if exceeded.
  const message = !withinLimit
    ? "Password is too long. Use a shorter password."
    : unmet ? `Password requires ${unmet.label[0].toLowerCase() + unmet.label.slice(1)}.`
      : common ? "Choose a less common, unique password." : null;
  return { length, bytes, longEnough, withinLimit, common, requirements, valid: message === null, message };
}
