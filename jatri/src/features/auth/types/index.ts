export type AuthStep =
  | "phone"
  | "phone_otp"
  | "email_login"
  | "email_signup"
  | "email_otp"
  | "password_reset";

export interface PhoneLinkModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  reason?: string;
}
