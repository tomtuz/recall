import { useLayoutEffect, useRef, useState } from "react";
import type { TwoFactorSetup } from "../accountService.ts";
import { writingElsewhere } from "../writingElsewhere.ts";
import Button from "./Button.tsx";
import Chip from "./Chip.tsx";
import Field from "./Field.tsx";
import { IconShield } from "./Icons.tsx";
import Panel from "./Panel.tsx";
import SecretField from "./SecretField.tsx";
import styles from "./TwoFactorPanel.module.css";

// Decorative stand-in for the provisioning QR code, drawn while there is no real one.
function QrPlaceholder({ seed }: { seed: string }) {
  const cells = Array.from({ length: 21 * 21 }, (_, i) =>
    (i * 7919 + seed.charCodeAt(i % seed.length) * 31) % 7 < 3 ? 1 : 0,
  );
  return (
    <div className={styles.qr} aria-hidden="true">
      {cells.map((on, index) => {
        const row = Math.floor(index / 21);
        const column = index % 21;
        return <span key={`${row}:${column}`} data-on={on ? "true" : "false"} />;
      })}
    </div>
  );
}

type CodeAction = (code: string) => Promise<true | string | false>;

type TwoFactorPanelProps = {
  enabled: boolean | null;
  demo?: boolean;
  secret?: string;
  loadError?: string;
  onRetry?: () => void;
  onSetup?: () => Promise<TwoFactorSetup | string>;
  onEnable: CodeAction;
  onDisable: CodeAction;
};

/** Two-factor setup as two numbered steps (scan, then confirm a code), and a guarded
 *  turn-off. `onEnable(code)` / `onDisable(code)` resolve true or an error message.
 *  `onSetup()` asks for a new key and QR code, or resolves an error message; without it `secret`
 *  is shown. The key is forgotten when setup ends. `enabled` null: not known yet, or `loadError`. */
export default function TwoFactorPanel({
  enabled,
  demo = false,
  secret = "",
  loadError = "",
  onRetry,
  onSetup,
  onEnable,
  onDisable,
}: TwoFactorPanelProps) {
  const [step, setStep] = useState<"setup" | "disable" | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  const input = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (step === null && restore.current) {
      trigger.current?.focus();
      restore.current = false;
    }
  }, [step]);

  function leave() {
    restore.current = !writingElsewhere(input.current);
    setStep(null);
    setCode("");
    setError("");
    setSetup(null);
  }

  async function begin() {
    setError("");
    setBusy(true);
    let made: TwoFactorSetup | string;
    try {
      made = onSetup ? await onSetup() : { secret };
    } finally {
      setBusy(false);
    }
    if (typeof made === "string") return setError(made);
    setSetup(made);
    setStep("setup");
    return undefined;
  }

  async function confirm(action: CodeAction) {
    if (code.length !== 6) {
      input.current?.focus();
      return setError(
        demo ? "Enter a 6-digit sample code." : "Enter the 6-digit code from your app.",
      );
    }
    setBusy(true);
    let result: Awaited<ReturnType<CodeAction>>;
    try {
      result = await action(code);
    } finally {
      setBusy(false);
    }
    if (result === true) leave();
    else {
      setError(result || "That code did not match. Codes change every 30 seconds.");
      if (!writingElsewhere(input.current)) input.current?.focus();
    }
    return undefined;
  }

  const codeField = (
    <span className={styles.codeSlot}>
      <Field
        ref={input}
        label="6-digit code"
        inputMode="numeric"
        autoComplete={demo ? "off" : "one-time-code"}
        value={code}
        onChange={(e) => {
          setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
          setError("");
        }}
        error={error}
        controlClassName={styles.code}
        placeholder="123456"
      />
    </span>
  );

  return (
    <Panel
      title="Two-factor authentication"
      note={
        demo
          ? "Demo only. Use a made-up code. This setting stays in this browser."
          : "A code from an authenticator app is asked for after your password."
      }
      action={
        <Chip
          tone={enabled === null ? "outline" : enabled ? "leaf" : "warning"}
          icon={<IconShield />}
        >
          {enabled === null ? (loadError ? "Not loaded" : "Checking…") : enabled ? "On" : "Off"}
        </Chip>
      }
    >
      {loadError && (
        <div className={styles.confirm}>
          <p className={styles.problem} role="alert">
            {loadError}
          </p>
          <Button variant="quiet" size="sm" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
      {enabled === false && step !== "setup" && (
        <div>
          <Button ref={trigger} variant="strong" busy={busy} onClick={begin}>
            Set up two-factor
          </Button>
        </div>
      )}
      {enabled === false && step === null && error && (
        <p className={styles.problem} role="alert">
          {error}
        </p>
      )}
      {enabled === false && step === "setup" && setup && (
        <ol className={styles.steps}>
          <li className={styles.step}>
            <h3 className={styles.stepTitle}>
              {demo ? "Example only. Skip scanning." : "Scan this code with your authenticator app"}
            </h3>
            <div className={styles.scan}>
              {setup.qr ? (
                <img
                  className={`${styles.qr} ${styles.qrImage}`}
                  src={setup.qr}
                  alt="QR code for your authenticator app"
                />
              ) : (
                <QrPlaceholder seed={setup.secret} />
              )}
              <SecretField
                label={demo ? "Sample key" : "Setup key (if you can’t scan)"}
                value={setup.secret}
              />
            </div>
          </li>
          <li className={styles.step}>
            <h3 className={styles.stepTitle}>
              {demo ? "Try a sample code" : "Enter the code it shows"}
            </h3>
            <div className={styles.confirm}>
              {codeField}
              <Button variant="strong" busy={busy} onClick={() => confirm(onEnable)}>
                Turn on
              </Button>
              <Button variant="ghost" disabled={busy} onClick={leave}>
                Cancel
              </Button>
            </div>
          </li>
        </ol>
      )}
      {enabled && step === null && (
        <div>
          <Button ref={trigger} variant="quiet" onClick={() => setStep("disable")}>
            Turn off…
          </Button>
        </div>
      )}
      {enabled && step === "disable" && (
        <div className={styles.confirm}>
          {codeField}
          <Button variant="danger" busy={busy} onClick={() => confirm(onDisable)}>
            Turn off two-factor
          </Button>
          <Button variant="ghost" disabled={busy} onClick={leave}>
            Keep it on
          </Button>
        </div>
      )}
    </Panel>
  );
}
