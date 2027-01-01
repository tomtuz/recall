// The account windows' door to the server (the design's accountService.ts says what each one means).

import { AccountError, type AccountService } from "./accountService.ts";
import * as Api from "./api.ts";

export function liveAccount(id: number, reload: () => Promise<unknown>): AccountService {
  const isCurrent = () => Api.getCurrentUser()?.id === id;
  async function call<T>(work: () => Promise<T>): Promise<T> {
    if (!isCurrent()) throw new AccountError("Log in again to continue.");
    try {
      return await work();
    } catch (error) {
      if (error instanceof Api.ApiError && error.code === "TOTP_INVALID")
        throw new AccountError("Check the code and try again.", "wrong-code");
      throw error;
    }
  }
  return {
    isCurrent,
    async saveName(displayName) {
      await call(() => Api.api.updateProfile({ displayName }));
      if (isCurrent()) await reload();
    },
    listSessions: () => call(Api.api.sessions),
    revokeSession: (session) => call(() => Api.api.revokeSession(session)),
    twoFactorStatus: () => call(Api.api.totpStatus),
    async setupTwoFactor() {
      const { secret, qrCodeDataUri } = await call(Api.api.totpSetup);
      return { secret, qr: qrCodeDataUri };
    },
    enableTwoFactor: (code) => call(() => Api.api.totpEnable(code)),
    disableTwoFactor: (code) => call(() => Api.api.totpDisable(code)),
  };
}
