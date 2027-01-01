import type { ReactNode } from "react";
import { useFrontAppearance } from "../themes/frontAppearance.ts";
import Button from "./Button.tsx";
import styles from "./GuestWelcome.module.css";

type GuestWelcomeProps = {
  align?: "center" | "panel" | "start" | "scene" | "coast";
  children?: ReactNode;
  onSignUp: () => void;
  onLogin: () => void;
};

const LINES: Record<string, string[]> = {
  start: ["Write a question and an answer.", "Study a few minutes a day. Remember it."],
  scene: ["Write a question and an answer.", "Study a few minutes a day.", "Remember it."],
};

/** What Recall does, for someone who is not logged in, with sign up and log in.
 *  align: center (over the page) · panel (centred on a narrow painted one) · start (a column beside
 *  a painting) · scene (large, on one) · coast (only the title, between two painted shores;
 *  `children`, a band across the page, stand between it and the buttons). */
export default function GuestWelcome({
  align = "center",
  onSignUp,
  onLogin,
  children,
}: GuestWelcomeProps) {
  const actions = useFrontAppearance()?.actions ?? "signup";
  const secondary = align === "coast" && actions !== "equal" ? "ghost" : "quiet";
  return (
    <section className={styles.welcome} data-align={align} data-front-actions={actions}>
      <h1 className={styles.title}>
        {LINES[align]
          ? LINES[align].map((line) => <span key={line}>{line} </span>)
          : "Remember what you study"}
      </h1>
      {align !== "coast" && (
        <p className={styles.lead}>
          Turn your courses into flashcards. Recall brings each one back right before it fades.
        </p>
      )}
      {children}
      <div className={styles.actions}>
        <Button
          variant={actions === "signup" ? "strong" : secondary}
          size="lg"
          aria-haspopup="dialog"
          onClick={onSignUp}
        >
          Sign up
        </Button>
        <Button
          variant={actions === "login" ? "strong" : secondary}
          size="lg"
          aria-haspopup="dialog"
          onClick={onLogin}
        >
          Log in
        </Button>
      </div>
    </section>
  );
}
