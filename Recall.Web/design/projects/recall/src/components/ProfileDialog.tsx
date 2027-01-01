import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { useAccountFacts } from "../accountFacts.ts";
import { type AccountApp, accountIsCurrent, saveName } from "../accountService.ts";
import type { Course, Viewer } from "../cardProtocol.ts";
import { courseIcon } from "../courseIcons.ts";
import type { LiveFacts } from "../liveFacts.ts";
import { href } from "../route.ts";
import { isOwner } from "../store.ts";
import { useTwoFactor } from "../useAccount.ts";
import AccountSecurity, { TwoFactorChip } from "./AccountSecurity.tsx";
import Avatar from "./Avatar.tsx";
import Button from "./Button.tsx";
import { CourseMarkButton } from "./CourseMark.tsx";
import Dialog from "./Dialog.tsx";
import Field from "./Field.tsx";
import Panel from "./Panel.tsx";
import styles from "./ProfileDialog.module.css";
import Segmented from "./Segmented.tsx";

const STATUS: Record<string, string> = {
  idle: "Auto-saves",
  saving: "Saving…",
  saved: "Saved",
  error: "Not saved",
};

type ProfileDialogProps = {
  app: Omit<AccountApp, "viewer"> & {
    viewer: Omit<Viewer, "key"> & { key?: string };
    state: { courses: Course[] };
    facts?: LiveFacts | null;
    editPicture: (kind: string) => void;
  };
  initialTab?: string;
  onClose: () => void;
};

/** Account profile and security in a modal dialog so learners can adjust their name, picture,
 *  or 2FA from anywhere — including mid-edit — without leaving the page. Changes
 *  auto-save silently as you edit. Another account starts it afresh. */
export default function ProfileDialog(props: ProfileDialogProps) {
  return <AccountDialog key={props.app.viewer.id} {...props} />;
}

function AccountDialog({ app, initialTab = "profile", onClose }: ProfileDialogProps) {
  const { viewer, state } = app;
  const [tab, setTab] = useState(initialTab);
  const [name, setName] = useState(viewer.name);
  const [error, setError] = useState("");
  const [saveState, setSaveState] = useState("idle"); // idle | saving | saved | error
  const twoFactor = useTwoFactor(app);
  const timer = useRef<ReturnType<typeof setTimeout> | number>(0);
  const savedName = useRef(viewer.name);
  const sending = useRef<string | null>(null); // one save at a time, so the newest name wins
  const waiting = useRef<string | null>(null);
  const wrong = useRef(false); // what stands in the field now cannot be saved
  const left = useRef(false); // closed: a failure is told in a toast
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);
  useLayoutEffect(() => {
    savedName.current = viewer.name;
  }, [viewer.name]);

  const own = state.courses.filter((c) => isOwner({ key: "", ...viewer }, c)).length;
  const { since, courses } = useAccountFacts(app, own);

  const commitName = useCallback(
    async (raw: string) => {
      clearTimeout(timer.current);
      const trimmed = raw.trim();
      waiting.current = null;
      wrong.current = trimmed.length < 2;
      if (trimmed === (sending.current ?? savedName.current)) {
        const busy = sending.current !== null;
        setError("");
        setSaveState((was) => (busy ? "saving" : was === "saved" ? was : "idle"));
        return;
      }
      if (wrong.current) {
        setError("Enter your name (at least 2 characters).");
        setSaveState("idle");
        return;
      }
      setError("");
      setSaveState("saving");
      waiting.current = trimmed;
      if (sending.current !== null) return; // the loop below takes it next
      while (waiting.current !== null) {
        const next: string = waiting.current;
        waiting.current = null;
        sending.current = next;
        const result = await saveName(app, next, { silent: true });
        sending.current = null;
        if (result === true) savedName.current = next;
        if (!accountIsCurrent(app)) return;
        if (waiting.current !== null) continue;
        if (result === true) setSaveState(wrong.current ? "idle" : "saved");
        else if (left.current) app.toast(`Your name was not saved. ${result}`);
        else {
          setError(result);
          setSaveState("error");
        }
      }
    },
    [app],
  );

  const onDebouncedName = useEffectEvent((raw: string) => {
    void commitName(raw);
  });

  useEffect(() => {
    const trimmed = name.trim();
    if (trimmed.length < 2 || trimmed === (sending.current ?? savedName.current)) {
      onDebouncedName(name); // nothing to send: only the status changes
      return undefined;
    }
    setError("");
    setSaveState("saving");
    timer.current = setTimeout(() => {
      onDebouncedName(name);
    }, 450);
    return () => clearTimeout(timer.current);
  }, [name]);

  const handleClose = () => {
    left.current = true;
    if (name.trim().length >= 2) void commitName(name);
    onClose();
  };

  return (
    <Dialog
      size="lg"
      title="Account"
      description="Changes save automatically. Close at any time without losing your work."
      onRequestClose={handleClose}
      className={styles.dialog}
    >
      <div className={styles.top}>
        <div className={styles.identity}>
          <CourseMarkButton
            icon={viewer.icon}
            seed={viewer.id}
            fallback="person"
            size="md"
            label="Change your picture"
            onClick={() => app.editPicture("profile")}
          />
          <div className={styles.who}>
            <div className={styles.displayName}>{viewer.name}</div>
            <div className={styles.email}>{viewer.email}</div>
          </div>
        </div>
        <div className={styles.topRight}>
          <span className={styles.status} data-state={saveState} role="status" aria-live="polite">
            {STATUS[saveState]}
          </span>
          <Segmented
            label="Account section"
            size="sm"
            value={tab}
            onChange={setTab}
            options={[
              { value: "profile", label: "Profile" },
              { value: "security", label: "Security" },
            ]}
          />
        </div>
      </div>

      {tab === "profile" ? (
        <div className={styles.grid}>
          <Panel title="Your details">
            <div className={styles.stack}>
              <div className={styles.picture}>
                <Avatar name={viewer.name} seed={viewer.id} icon={viewer.icon} />
                <span className={styles.pictureName}>
                  {courseIcon(viewer.icon)?.name ?? "Default picture"}
                </span>
                <Button
                  variant="quiet"
                  size="sm"
                  aria-haspopup="dialog"
                  onClick={() => app.editPicture("profile")}
                >
                  Change picture
                </Button>
              </div>
              <Field
                label="Display name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                onBlur={() => saveState !== "error" && commitName(name)}
                error={error}
                max={100}
                autoComplete="name"
                hint="Shown as the owner of your courses. Saves automatically."
              />
              {saveState === "error" && (
                <div>
                  <Button variant="quiet" size="sm" onClick={() => commitName(name)}>
                    Try again
                  </Button>
                </div>
              )}
              <Field
                label="Email"
                value={viewer.email}
                readOnly
                hint="Your login. It cannot be changed here."
              />
            </div>
          </Panel>
          <Panel title="Overview" tone="sand">
            <dl className={styles.facts}>
              <dt>Role</dt>
              <dd>{viewer.role === "Contributor" ? "Learner and author" : viewer.role}</dd>
              {since && (
                <>
                  <dt>Member since</dt>
                  <dd>{since}</dd>
                </>
              )}
              <dt>Courses</dt>
              <dd>
                <a className={styles.factLink} href={href("library")} onClick={handleClose}>
                  {courses} {courses === 1 ? "course" : "courses"}
                </a>
              </dd>
              <dt>Two-factor</dt>
              <dd>
                <TwoFactorChip twoFactor={twoFactor} />
              </dd>
            </dl>
            <div>
              <Button variant="quiet" size="sm" onClick={() => setTab("security")}>
                Security and sessions
              </Button>
            </div>
          </Panel>
        </div>
      ) : (
        <div className={styles.stack}>
          <AccountSecurity
            app={app}
            twoFactor={twoFactor}
            onChanged={() => setSaveState((was) => (was === "idle" ? "saved" : was))}
          />
        </div>
      )}
    </Dialog>
  );
}
