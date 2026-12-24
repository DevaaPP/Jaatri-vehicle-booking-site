type Translate = (key: string, fallback?: string) => string;
const keys = ["passwordLength", "passwordUpper", "passwordLower", "passwordNumber", "passwordSymbol"] as const;

export function passwordRequirementText(t: Translate, label: string, index: number) {
  return keys[index] ? t(`authFlow.${keys[index]}`, label) : label;
}

export function passwordMessageText(t: Translate, message: string | null) {
  if (!message) return "";
  if (message === "Password is too long. Use a shorter password.") return t("authFlow.passwordTooLong", message);
  if (message === "Choose a less common, unique password.") return t("authFlow.passwordCommon", message);
  if (message.startsWith("Password requires ")) return t("authFlow.passwordIncomplete", message);
  return message;
}
