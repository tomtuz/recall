// The log-in window over a page whose session ran out. A dialog that was open stays open under it.
import { useEffect } from "react";
import DialogSlot from "./components/DialogSlot.tsx";
import { cursorBack } from "./cursorBack.ts";
import { keptReviews } from "./offline.ts";
import onDemand from "./onDemand.ts";
import { hasEnded, leaveAccount, useAsking } from "./sessionEnded.ts";
import type useRecallApp from "./useRecallApp.ts";

const AuthDialog = onDemand(() => import("./components/AuthDialog.tsx"));

export function LoginAgain({ app }: { app: ReturnType<typeof useRecallApp>["app"] }) {
  const asking = useAsking();
  useEffect(() => {
    if (!asking) return undefined;
    // after the window's own closing, which gives the focus back to the page as it was covered
    return () => queueMicrotask(() => hasEnded() || cursorBack());
  }, [asking]);
  if (!asking) return null;
  const closeLogin = () => {
    leaveAccount();
    void app.logout();
  };
  return (
    <div data-session-login="">
      <DialogSlot at="login" onClose={closeLogin}>
        <AuthDialog
          initialMode="login"
          note={
            keptReviews(app.viewer?.id).length
              ? "Sign in again to sync your ratings. Closing signs you out and discards unsent ratings."
              : "Sign in again to continue writing. Closing this window signs you out."
          }
          onSubmit={app.signIn}
          onClose={closeLogin}
        />
      </DialogSlot>
    </div>
  );
}
