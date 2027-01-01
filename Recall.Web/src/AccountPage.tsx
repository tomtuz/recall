import { useEffect, useRef, useState } from "react";
import type { AccountLink } from "./accountLink.ts";
import { ApiError, request } from "./api.ts";
import styles from "./components/AuthDialog.module.css";
import Button from "./components/Button.tsx";
import Dialog from "./components/Dialog.tsx";
import Field from "./components/Field.tsx";
import RecallLogo from "./components/RecallLogo.tsx";
import bar from "./components/ThemeBar.module.css";
import { failure } from "./failure.ts";
import { recall } from "./persist.ts";
import RecallTheme from "./SiteTheme.tsx";
import { lookClass } from "./themes/look.ts";
import Front from "./themes/screens/Front.tsx";
import frame from "./themes/ThemesPage.module.css";
import { THEMES } from "./themes/themes.ts";

const home = () => location.replace("/");
export default function AccountPage({ link }: { link: AccountLink }) {
  const design =
    recall<string>("design", "") === "day"
      ? "day"
      : recall<string>("design", "") === "night"
        ? "night"
        : matchMedia("(prefers-color-scheme: dark)").matches
          ? "night"
          : "day";
  return (
    <div className="siteframe" data-site="recall">
      <RecallTheme
        theme={design === "night" ? "dark" : "light"}
        design={design}
        className={`${lookClass(design)} ${frame.page}`}
      >
        <header className={bar.bar}>
          <RecallLogo href="/" className={bar.brand} markClass={bar.owl} wordClass={bar.word} />
        </header>
        <Front
          design={design}
          welcome={THEMES[design].welcome}
          bar={() => null}
          app={{
            openAuth: home,
            state: {
              users: [],
              courses: [],
              topics: [],
              cards: [],
              nextId: { course: 1, topic: 1, card: 1 },
            },
          }}
        />
        <PasswordForm link={link} />
      </RecallTheme>
    </div>
  );
}

function PasswordForm({ link }: { link: AccountLink }) {
  const [state, setState] = useState<"checking" | "ready" | "invalid" | "done">(
    /^[0-9A-F]{64}$/.test(link.token) ? "checking" : "invalid",
  );
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [code, setCode] = useState("");
  const [second, setSecond] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const secret = useRef<HTMLElement>(null);
  const confirm = useRef<HTMLElement>(null);
  const factor = useRef<HTMLElement>(null);

  useEffect(() => {
    if (state !== "checking") return;
    request("POST", "/auth/password-link/check", { token: link.token })
      .then(() => setState("ready"))
      .catch((error) => {
        if (error instanceof ApiError && error.code === "INVALID_RESET_LINK") {
          link.token = "";
          setState("invalid");
        } else {
          setProblem(failure(error));
          setState("ready");
        }
      });
  }, [state, link]);

  async function submit(event: React.SubmitEvent) {
    event.preventDefault();
    if (busy || state !== "ready") return;
    if (!password.trim() || password.length < 8 || password.length > 128) {
      setProblem("Use 8 to 128 characters.");
      secret.current?.focus();
      return;
    }
    if (password !== again) {
      setProblem("The passwords don’t match. Enter the same password again.");
      confirm.current?.focus();
      return;
    }
    setBusy(true);
    setProblem("");
    try {
      await request("POST", "/auth/password-link", {
        token: link.token,
        newPassword: password,
        confirmPassword: again,
        totpCode: code || undefined,
      });
      link.token = "";
      setPassword("");
      setAgain("");
      setCode("");
      setState("done");
    } catch (error) {
      if (error instanceof ApiError && error.code === "INVALID_RESET_LINK") {
        link.token = "";
        setState("invalid");
      } else if (
        error instanceof ApiError &&
        ["TOTP_REQUIRED", "TOTP_INVALID"].includes(error.code)
      ) {
        setSecond(true);
        setProblem("Enter the current six digits from your authenticator app.");
        requestAnimationFrame(() => factor.current?.focus());
      } else setProblem(failure(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={
        state === "done"
          ? "All done"
          : state === "invalid"
            ? "Link unavailable"
            : "Choose a new password"
      }
      size="sm"
      onRequestClose={() => {
        if (!busy) home();
      }}
    >
      {state === "done" || state === "invalid" ? (
        <div className={styles.form}>
          <p role="status">
            {state === "done"
              ? "Password saved. You’ve been signed out on all devices."
              : "This link is no longer available. Ask the administrator for a new one."}
          </p>
          <Button
            variant={state === "invalid" ? "quiet" : "strong"}
            onClick={state === "done" ? () => location.replace("/#login") : home}
          >
            {state === "done" ? "Log in" : "Return to Recall"}
          </Button>
        </div>
      ) : state === "checking" ? (
        <p role="status">Checking the link…</p>
      ) : (
        <form
          className={styles.form}
          noValidate
          aria-busy={busy}
          onSubmit={submit}
          onChange={() => setProblem("")}
        >
          <Field
            label="New password"
            type="password"
            hint="Use 8 to 128 characters."
            autoComplete="new-password"
            value={password}
            ref={secret}
            data-autofocus
            onChange={(e) => setPassword(e.target.value)}
          />
          <Field
            label="Repeat password"
            type="password"
            autoComplete="new-password"
            value={again}
            ref={confirm}
            onChange={(e) => setAgain(e.target.value)}
          />
          {second && (
            <Field
              label="Authenticator code"
              ref={factor}
              value={code}
              inputMode="numeric"
              autoComplete="one-time-code"
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          )}
          {problem && (
            <p className={styles.error} role="alert">
              {problem}
            </p>
          )}
          <Button block type="submit" variant="strong" busy={busy}>
            Save password
          </Button>
          <Button variant="ghost" onClick={home} disabled={busy}>
            Back to Recall
          </Button>
        </form>
      )}
    </Dialog>
  );
}
