// Errors from the shell: `{"code":"nameTaken","args":{}}` (tai-core/src/errcode.rs) has its text in the language files,
// anything else (a system error like `os error 5`) shows as it is.
import { t, type Key, type Params } from "../i18n";
import zh from "../../locales/zh-CN.json";

export interface ErrCode { code: string; args: Params }

export function errCode(e: unknown): ErrCode | null {
  if (typeof e !== "string" || !e.startsWith("{")) return null;
  try {
    const x = JSON.parse(e);
    return typeof x?.code === "string" ? { code: x.code, args: x.args ?? {} } : null;
  } catch {
    return null;
  }
}

export function errText(e: unknown): string {
  const c = errCode(e);
  if (c) {
    const k = `err.${c.code}`;
    return k in zh ? t(k as Key, c.args) : t("err.unknown", { code: c.code });
  }
  return typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e);
}
