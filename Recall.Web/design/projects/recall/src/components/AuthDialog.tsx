import { useRef, useState } from "react";
import { comingIn } from "../cameIn.ts";
import type { Reports } from "../reports.ts";
import { useSignUpOpen } from "../signUp.ts";
import { writingElsewhere } from "../writingElsewhere.ts";
import styles from "./AuthDialog.module.css";
import Button from "./Button.tsx";
import Dialog from "./Dialog.tsx";
import Field from "./Field.tsx";
import { PrivacyNoteLink } from "./PrivacyNote.tsx";
import ShareBox from "./ShareBox.tsx";
import Tabs from "./Tabs.tsx";

type AuthMode = "login" | "register";
type AuthValues = { email: string; password: string; name: string; code: string };
type AuthErrors = Partial<Record<keyof AuthValues, string>>;
type AuthDialogProps = {
  initialMode?: AuthMode;
  /** the sample's window: no server checks what is typed */
  demo?: boolean;
  /** why it is asked for now, under the title */
  note?: string;
  onSubmit: (
    payload: AuthValues & { mode: AuthMode; share: boolean },
  ) => Promise<true | "totp" | string>;
  onClose: () => void;
  /** the way to "What Recall keeps", and "Share diagnostics" with a new account */
  reports?: Reports | null;
};

/** Log in / create account in one dialog, plus the second-factor step when the server asks.
 *  Validation runs on submit and focuses the first invalid field; server errors stay inline.
 *  `onSubmit({ mode, email, password, name, code, share })` resolves true, 'totp', or an error. */
export default function AuthDialog({
  initialMode = "login",
  demo = false,
  note,
  onSubmit,
  onClose,
  reports,
}: AuthDialogProps) {
  const signUpOpen = useSignUpOpen();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [values, setValues] = useState<AuthValues>({ email: "", password: "", name: "", code: "" });
  const [errors, setErrors] = useState<AuthErrors>({});
  const [formError, setFormError] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const refs: Record<keyof AuthValues, React.RefObject<HTMLElement | null>> = {
    name: useRef(null),
    email: useRef(null),
    password: useRef(null),
    code: useRef(null),
  };
  const set = (key: keyof AuthValues) => (event: React.ChangeEvent<HTMLInputElement>) => {
    const text = event.currentTarget.value;
    const value = key === "code" ? text.replace(/\D/g, "").slice(0, 6) : text;
    setValues((v) => ({ ...v, [key]: value }));
    if (errors[key]) setErrors((previous) => ({ ...previous, [key]: undefined }));
    setFormError("");
  };

  async function submit(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (busy) return;
    const found: AuthErrors = {};
    if (mode === "register" && values.name.trim().length < 2)
      found.name = "Enter your name (at least 2 characters).";
    if (!/^[^\s@]+@[^\s@]+$/.test(values.email.trim())) found.email = "Enter an email address.";
    // the length is a rule for a new password; an older account may have a shorter one
    if (mode === "register" && values.password.length < 8)
      found.password = "Use at least 8 characters.";
    else if (!values.password) found.password = "Enter your password.";
    if (needCode && !/^\d{6}$/.test(values.code)) found.code = "Enter the 6-digit code.";
    setErrors(found);
    const first = (["name", "email", "password", "code"] as const).find((k) => found[k]);
    if (first) return refs[first].current?.focus();
    setBusy(true);
    setFormError("");
    let result: Awaited<ReturnType<typeof onSubmit>>;
    // Only the button loses its focus. Whoever is in a field stays there: the rest of a password typed
    // again at once would land readable in the email field.
    const focusBack = () =>
      requestAnimationFrame(() => {
        if (!writingElsewhere()) (needCode ? refs.code : refs.email).current?.focus();
      });
    comingIn(true);
    try {
      result = await onSubmit({ mode, ...values, share: mode === "register" && sharing });
    } catch {
      comingIn(false);
      setFormError("Couldn’t open the account. Please try again.");
      focusBack();
      return;
    } finally {
      setBusy(false);
    }
    if (result !== true) comingIn(false);
    if (result === "totp") {
      setNeedCode(true);
      requestAnimationFrame(() => refs.code.current?.focus());
    } else if (result !== true) {
      setFormError(result || "Something went wrong. Try again.");
      focusBack();
    }
    return undefined;
  }

  const login = mode === "login";
  const form = (
    <form data-auth="" className={styles.form} onSubmit={submit} noValidate aria-busy={busy}>
      {!login && (
        <Field
          ref={refs.name}
          label="Name"
          value={values.name}
          onChange={set("name")}
          error={errors.name}
          autoComplete="name"
          data-autofocus
          placeholder="Your name"
        />
      )}
      <Field
        ref={refs.email}
        label="Email"
        type="email"
        value={values.email}
        onChange={set("email")}
        error={errors.email}
        autoComplete="email"
        placeholder="you@example.com"
        data-autofocus={login || undefined}
      />
      <Field
        ref={refs.password}
        label="Password"
        type="password"
        value={values.password}
        onChange={set("password")}
        error={errors.password}
        autoComplete={login ? "current-password" : "new-password"}
        hint={login ? "Forgotten your password? Ask the administrator." : "At least 8 characters."}
        placeholder={login ? "Your password" : "Choose a password"}
      />
      {login && needCode && (
        <Field
          ref={refs.code}
          label={demo ? "6-digit sample code" : "6-digit code from your app"}
          inputMode="numeric"
          autoComplete={demo ? "off" : "one-time-code"}
          value={values.code}
          onChange={set("code")}
          error={errors.code}
          placeholder="123456"
          controlClassName={styles.code}
        />
      )}
      {formError && (
        <p className={styles.error} role="alert">
          {formError}
        </p>
      )}
      {!login && reports && <ShareBox checked={sharing} onChange={setSharing} reports={reports} />}
      <Button type="submit" variant="strong" block busy={busy}>
        {login ? (needCode ? "Verify and log in" : "Log in") : "Create account"}
      </Button>
      {login && reports && (
        <div className={styles.kept}>
          <PrivacyNoteLink reports={reports} />
        </div>
      )}
    </form>
  );
  return (
    <Dialog
      title={login ? "Log in to Recall" : "Create your account"}
      description={demo ? "Demo only. Use a made-up password." : note}
      size="sm"
      onRequestClose={onClose}
    >
      {signUpOpen || !login ? (
        <Tabs
          className={styles.modes}
          label="Account"
          variant="window"
          value={mode}
          onChange={(id: string) => {
            const m = id as AuthMode;
            if (busy || m === mode) return;
            setMode(m);
            setErrors({});
            setFormError("");
            setNeedCode(false);
          }}
          items={[
            { id: "login", label: "Log in" },
            { id: "register", label: "Sign up" },
          ]}
        >
          {form}
        </Tabs>
      ) : (
        form
      )}
    </Dialog>
  );
}
