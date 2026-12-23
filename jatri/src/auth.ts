import NextAuth from "next-auth"
import Credentials from "next-auth/providers/credentials"
import connectDb from "./lib/db"
import User from "./models/user.model"
import bcrypt from "bcryptjs"
import Google from "next-auth/providers/google"
import { rateLimiter } from "./lib/rateLimit"
import { verifyOtpCode } from "./lib/cryptoOtp"
import { DUMMY_BCRYPT_HASH } from "./lib/passwordReset"
 

declare module "next-auth" {
  interface User {
    id: string;
    role: string;
    name: string;
    email: string;
    image?: string;
    sessionVersion?: number;
  }
  interface Session {
    user: {
      id: string;
      role: string;
      name: string;
      email: string;
      image?: string;
    }
  }
  interface JWT {
    id: string;
    role: string;
    name: string;
    email: string;
    picture?: string;
    lastRoleCheck?: number;
    sessionVersion?: number;
  }
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  providers: [
    Credentials({
      credentials: {
        email: { label: "email", type: "email" },
        password: { label: "password", type: "password" },
        phone: { label: "phone", type: "text" },
        otp: { label: "otp", type: "text" },
        isPhoneLogin: { label: "isPhoneLogin", type: "text" },
      },
      async authorize(credentials, request) {
        await connectDb();

        // 📱 1. PHONE + WHATSAPP OTP LOGIN
        if (credentials?.isPhoneLogin === "true") {
          const rawPhone = credentials.phone as string;
          const otp = credentials.otp as string;

          if (!rawPhone || !otp) {
            throw new Error("Phone number and OTP are required");
          }

          const cleaned = rawPhone.replace(/\D/g, "");
          const tenDigits = cleaned.length >= 10 ? cleaned.slice(-10) : cleaned;

          const user = await User.findOne({ mobileNumber: tenDigits });
          if (user?.role === "support") {
            throw new Error("Support staff must sign in using their dedicated verified email account.");
          }

          if (!user) {
            throw new Error("No account found with this mobile number");
          }

          // Check DB-level lockout
          if (user.otpLockedUntil && new Date() < user.otpLockedUntil) {
            const minutesLeft = Math.ceil((user.otpLockedUntil.getTime() - Date.now()) / (60 * 1000));
            throw new Error(`Account locked due to multiple failed OTP attempts. Please wait ${minutesLeft} minute(s).`);
          }

          // Rate Limiting & Brute-Force Lockout (synced with route-level limiter)
          const phoneLimitKey = `phone:${tenDigits}:verify-otp`;
          const phoneCheck = rateLimiter.check(phoneLimitKey, 5, 5 * 60 * 1000);

          if (!phoneCheck.allowed) {
            rateLimiter.lockout(phoneLimitKey, 15 * 60 * 1000);
            await User.findByIdAndUpdate(user._id, {
              otpLockedUntil: new Date(Date.now() + 15 * 60 * 1000),
            });
            throw new Error("Too many failed attempts. Account temporarily locked for 15 minutes for your security.");
          }

          const isValidOtp = await verifyOtpCode(otp, user.otp);

          if (!isValidOtp) {
            const failedAttempts = (user.otpFailedAttempts || 0) + 1;
            const willLock = failedAttempts >= 5;
            await User.findByIdAndUpdate(user._id, {
              $inc: { otpFailedAttempts: 1 },
              ...(willLock ? { otpLockedUntil: new Date(Date.now() + 15 * 60 * 1000) } : {}),
            });

            if (willLock) {
              rateLimiter.lockout(phoneLimitKey, 15 * 60 * 1000);
              throw new Error("Too many failed attempts. Account locked for 15 minutes. Please request a new OTP later.");
            }

            const remaining = Math.max(0, 5 - failedAttempts);
            throw new Error(
              remaining > 0
                ? `Invalid OTP code. ${remaining} attempt(s) remaining.`
                : "Invalid OTP code. Too many failed attempts. Please request a new OTP."
            );
          }

          if (user.otpExpiresAt && new Date() > user.otpExpiresAt) {
            throw new Error("OTP has expired. Please request a new one.");
          }

          // Reset rate limiter & DB lockout on successful verification
          rateLimiter.reset(phoneLimitKey);

          user.isMobileVerified = true;
          user.otp = undefined;
          user.otpExpiresAt = undefined;
          user.otpFailedAttempts = 0;
          user.otpLockedUntil = null;
          await user.save();

          return {
            id: user._id.toString(),
            email: user.email || `${tenDigits}@ridenow.in`,
            name: user.name || `User ${tenDigits.slice(-4)}`,
            role: user.role || "user",
            sessionVersion: user.sessionVersion ?? 0,
          };
        }

        // ✉️ 2. EMAIL + PASSWORD LOGIN
        if (!credentials?.email || !credentials?.password) {
          throw new Error("Missing email or password");
        }

        const email = (credentials.email as string).toLowerCase().trim();
        const password = credentials.password as string;

        // Rate limiting for password attempts (5 attempts per 5 minutes)
        const emailLimitKey = `email:${email}:login`;
        const emailCheck = rateLimiter.check(emailLimitKey, 5, 5 * 60 * 1000);
        if (!emailCheck.allowed) {
          rateLimiter.lockout(emailLimitKey, 15 * 60 * 1000);
          throw new Error("Too many failed login attempts. Temporarily locked for 15 minutes.");
        }

        const user = await User.findOne({ email });

        // Email lookup alone does not prove ownership. Give the same error and
        // comparable bcrypt work for unknown, Google-only and unverified accounts.
        const eligible = !!user && user.emailAuthMethod !== "google" && !!user.password && user.isEmailVerified;
        const isMatch = await bcrypt.compare(password, eligible ? user!.password! : DUMMY_BCRYPT_HASH);
        if (!eligible || !user || !isMatch) {
          throw new Error("Incorrect email or password");
        }

        // Reset rate limiter on successful password login
        rateLimiter.reset(emailLimitKey);

        return {
          id: user._id.toString(),
          email: user.email,
          name: user.name,
          role: user.role,
          sessionVersion: user.sessionVersion ?? 0,
        };
      },
    }),
    Google({
      clientId: (process.env.GOOGLE_CLIENT_ID || process.env.AUTH_GOOGLE_ID || "").trim(),
      clientSecret: (process.env.GOOGLE_CLIENT_SECRET || process.env.AUTH_GOOGLE_SECRET || "").trim(),
    })
  ],
  callbacks:{
    // token ke ander user ka data dalta hai
    async signIn({user,account,profile}) {
      if(account?.provider=="google"){
        await connectDb()
        const email = user.email?.toLowerCase().trim();
        if (!email || profile?.email_verified !== true) return false;
        let dbUser = await User.findOne({ email });
        if (!dbUser) {
          try {
            dbUser = await User.create({
              name: user.name || "User",
              email,
              profilePicture: user.image || undefined,
              isEmailVerified: true,
              emailAuthMethod: "google",
              role: "user",
            });
          } catch (error) {
            // Concurrent registration must be checked against the same policy.
            if ((error as { code?: number })?.code !== 11000) throw error;
            dbUser = await User.findOne({ email });
            if (!dbUser) return false;
          }
        }
        if (dbUser.emailAuthMethod === "password" ||
            (dbUser.isEmailVerified && !dbUser.emailAuthMethod && dbUser.password)) {
          // The Google profile proved ownership, so the user can safely receive
          // a specific method warning without creating an authenticated session.
          return "/sign-in?error=OriginalSignInMethod";
        }
        if (!dbUser.isEmailVerified) {
          // Unverified signup is not proof of email ownership. A verified Google
          // owner can claim it, but must not activate a pending/legacy password.
          await User.updateOne(
            { _id: dbUser._id, isEmailVerified: { $ne: true }, emailAuthMethod: { $ne: "password" } },
            { $set: { isEmailVerified: true, emailAuthMethod: "google" },
              $unset: { password: 1, emailRegistration: 1 } }
          );
          dbUser = await User.findById(dbUser._id);
          if (dbUser?.emailAuthMethod === "password") return "/sign-in?error=OriginalSignInMethod";
          if (!dbUser || dbUser.emailAuthMethod !== "google") return false;
        } else if (!dbUser.emailAuthMethod) {
          // Legacy verified email with no password is a Google-style identity.
          // Backfill only if it still has no password; never overwrite races.
          const claimed = await User.updateOne(
            { _id: dbUser._id, isEmailVerified: true, emailAuthMethod: { $in: [null] }, password: { $in: [null, ""] } },
            { $set: { emailAuthMethod: "google" } }
          );
          if (claimed.matchedCount !== 1) {
            dbUser = await User.findById(dbUser._id);
            if (!dbUser || dbUser.emailAuthMethod !== "google") return false;
          }
        }
        if (!dbUser.profilePicture && user.image) {
          dbUser.profilePicture = user.image;
          await dbUser.save();
        }

        user.id = dbUser._id.toString();
        user.role = dbUser.role || "user";
        user.sessionVersion = dbUser.sessionVersion ?? 0;
      }
      return true;
    },
    async jwt({ token, user }) {
        if (user) {
            token.id = user.id;
            token.name = user.name;
            token.email = user.email;
            token.role = user.role;
            token.sessionVersion = user.sessionVersion ?? 0;
            if (user.image) token.picture = user.image;
            return token;
        }

        // A password reset must invalidate already-issued web credentials, not
        // wait for the cached role's previous five-minute refresh interval.
        if (!token.id) return null;
        try {
            if (!await connectDb()) return null;
            const current = await User.findById(token.id).select("_id role email name sessionVersion");
            if (!current || (current.sessionVersion ?? 0) !== (token.sessionVersion ?? 0)) return null;
            token.role = current.role;
            token.name = current.name;
            token.email = current.email;
            token.sessionVersion = current.sessionVersion ?? 0;
            return token;
        } catch { return null; }
    },
    session({session,token}) {
        if(session.user){
            session.user.id=token.id as string;
            session.user.name=token.name as string;
            session.user.email=token.email as string;
            session.user.role=token.role as string;
            if (token.picture) session.user.image = token.picture as string;
        }
        return session
    },
  },
  pages:{
    signIn:"/sign-in",
    error:"/sign-in"
  },
  session:{
    strategy:"jwt",
    maxAge:10*24*60*60
  },
  // Auth.js rejects missing production configuration; never use a public fallback.
  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
})


// connect db
//email check
//password match