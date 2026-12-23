/** Reset challenges are not registration or phone OTPs. Only verified password
 * accounts are eligible, including legacy verified accounts with a password. */
export const passwordResetEligibility = {
  isEmailVerified: true,
  emailAuthMethod: { $in: ["password", null] },
  password: { $regex: /^\$2[aby]\$\d{2}\$/ },
};
export const RESET_COOLDOWN_SECONDS = 120;
export const RESET_EXPIRY_MS = 10 * 60_000;
export const RESET_MAX_ATTEMPTS = 5;
export const RESET_REQUEST_MESSAGE = "If this email uses a verified password account, a reset code will arrive shortly. If you registered with Google, continue with Google instead.";
export const RESET_INVALID_MESSAGE = "This verification code is incorrect, expired, or unavailable. Check the code, or request a new one.";

export function normalizedResetEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

// Cost-matched dummy bcrypt hash for failed lookups; never authenticates anyone.
export const DUMMY_BCRYPT_HASH = "$2b$10$lsiLs5jMZr0/81XxYTRpcuMguzhVE7kUrWXMtcDD/VhAGwrZsVZ6i";
export const INCORRECT_EMAIL_PASSWORD = "Incorrect email or password. Try again or reset your password.";
