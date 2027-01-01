// The app always has a real account behind these windows (`app.account`), so nothing is made up.
import type { AccountSessionRow } from "./accountService.ts";

export const SAMPLE_SESSIONS: AccountSessionRow[] = [];
export const SAMPLE_SECRET = "";
export const SAMPLE_TOKEN = "";
export const SAMPLE_CSRF = "";
export const checkSampleCode = (_code: string): true | string => "Log in again to continue.";
