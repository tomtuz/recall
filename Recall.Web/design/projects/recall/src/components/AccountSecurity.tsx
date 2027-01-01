import { useState } from "react";
import { SAMPLE_CSRF, SAMPLE_TOKEN } from "../accountSample.ts";
import type { AccountApp } from "../accountService.ts";
import { type TwoFactor, useSessions } from "../useAccount.ts";
import styles from "./AccountSecurity.module.css";
import Button from "./Button.tsx";
import Chip from "./Chip.tsx";
import EmptyState from "./EmptyState.tsx";
import Panel from "./Panel.tsx";
import SecretField from "./SecretField.tsx";
import SessionsTable from "./SessionsTable.tsx";
import Switch from "./Switch.tsx";
import TwoFactorPanel from "./TwoFactorPanel.tsx";

/** Two-factor as one word beside the other account facts. */
export function TwoFactorChip({ twoFactor }: { twoFactor: TwoFactor }) {
  const { enabled, error } = twoFactor;
  if (enabled === null) return <Chip tone="outline">{error ? "Not loaded" : "Checking…"}</Chip>;
  return <Chip tone={enabled ? "leaf" : "warning"}>{enabled ? "On" : "Off"}</Chip>;
}

function Sessions({ app }: { app: AccountApp }) {
  const { rows, error, retry, ending, endError, end } = useSessions(app);
  const [showEnded, setShowEnded] = useState(false);
  const shown = rows?.filter((s) => s.active || showEnded);
  return (
    <Panel
      title="Signed-in sessions"
      note={
        app.account
          ? "Signing out a session ends it on that device. Use Log out in the account menu for this one."
          : "Example devices. Signing out here only changes this preview."
      }
      action={<Switch label="Show ended" checked={showEnded} onChange={setShowEnded} />}
    >
      {error && (
        <EmptyState
          compact
          level={3}
          tone="error"
          title="Sessions not loaded"
          actions={
            <Button variant="quiet" size="sm" onClick={retry}>
              Try again
            </Button>
          }
        >
          {error}
        </EmptyState>
      )}
      {endError && (
        <p className={styles.problem} role="alert">
          {endError}
        </p>
      )}
      {!rows && !error && <p role="status">Loading sessions…</p>}
      {shown && shown.length === 0 && !error && <p>No signed-in sessions.</p>}
      {shown && shown.length > 0 && (
        <SessionsTable sessions={shown} ending={ending} onSignOut={(id) => void end(id)} />
      )}
    </Panel>
  );
}

type AccountSecurityProps = {
  app: AccountApp & { viewer: { role: string } };
  twoFactor: TwoFactor;
  onChanged?: () => void;
};

/** Two-factor first, then sessions, for the account dialog and the Security page. The token lab
 *  holds made-up values, so it shows only on the sample and to administrators. */
export default function AccountSecurity({ app, twoFactor, onChanged }: AccountSecurityProps) {
  const change = (on: boolean) => async (code: string) => {
    const result = await twoFactor.change(on, code);
    if (result === true) onChanged?.();
    return result;
  };
  return (
    <>
      <TwoFactorPanel
        key={twoFactor.key}
        demo={!app.account}
        enabled={twoFactor.enabled}
        loadError={twoFactor.error}
        onRetry={twoFactor.retry}
        onSetup={twoFactor.setup}
        onEnable={change(true)}
        onDisable={change(false)}
      />
      <Sessions app={app} />
      {!app.account && app.viewer.role === "Administrator" && (
        <Panel
          title="Token lab"
          tone="admin"
          note="Sample tokens for administrators. Values stay masked until revealed."
        >
          <SecretField label="Access token (JWT)" value={SAMPLE_TOKEN} />
          <SecretField label="CSRF token" value={SAMPLE_CSRF} />
        </Panel>
      )}
    </>
  );
}
