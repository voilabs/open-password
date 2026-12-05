import type { ComponentType } from "react";
import { AesTool } from "@/components/tools/AesTool";
import { BreachTool } from "@/components/tools/BreachTool";
import { PassphraseTool } from "@/components/tools/PassphraseTool";
import { StrengthTool } from "@/components/tools/StrengthTool";
import { TotpTool } from "@/components/tools/TotpTool";
import { UsernameTool } from "@/components/tools/UsernameTool";

/* which working tool sits on which /tools page */
export const TOOLS: Record<string, ComponentType> = {
  "passphrase-generator": PassphraseTool,
  "breached-password-checker": BreachTool,
  "password-strength-checker": StrengthTool,
  "totp-authenticator": TotpTool,
  "aes-encryptor": AesTool,
  "username-generator": UsernameTool,
};
