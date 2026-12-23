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
  const common = COMMON_PASSWORDS.has(password.toLowerCase()) || /^(.)\1+$/u.test(password);
  const message = !longEnough
    ? `Use at least ${MIN_PASSWORD_LENGTH} characters.`
    : !withinLimit
      ? `Use a password of up to ${MAX_PASSWORD_BYTES} UTF-8 bytes. Some characters use multiple bytes.`
      : common ? "Choose a less common password or a unique passphrase." : null;
  return { length, bytes, longEnough, withinLimit, common, valid: message === null, message };
}
