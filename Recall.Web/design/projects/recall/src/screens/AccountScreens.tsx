import { useRef, useState } from "react";
import { useAccountFacts } from "../accountFacts.ts";
import { type AccountService, accountIsCurrent, saveName } from "../accountService.ts";
import type { Viewer } from "../cardProtocol.ts";
import AccountSecurity, { TwoFactorChip } from "../components/AccountSecurity.tsx";
import Avatar from "../components/Avatar.tsx";
import Button from "../components/Button.tsx";
import { CourseMarkButton } from "../components/CourseMark.tsx";
import Field from "../components/Field.tsx";
import PageHeader from "../components/PageHeader.tsx";
import Panel from "../components/Panel.tsx";
import { courseIcon } from "../courseIcons.ts";
import { usePageField } from "../pageDraft.ts";
import { href } from "../route.ts";
import { isOwner, signedIn } from "../store.ts";
import { useOnScreen, useTwoFactor } from "../useAccount.ts";
import type useRecallApp from "../useRecallApp.ts";
import { writingElsewhere } from "../writingElsewhere.ts";
import styles from "./screens.module.css";

type RecallApp = ReturnType<typeof useRecallApp>["app"] & { account?: AccountService | null };
type SignedIn = RecallApp & { viewer: Viewer };
type AccountProps = {
  app: RecallApp;
};

/** Who you are in Recall: name and picture. How Recall looks is in the settings (LookDialog). */
export function ProfileScreen({ app }: AccountProps) {
  if (!signedIn(app)) return null;
  return <Profile key={app.viewer.id} app={app} />; // another account starts it afresh
}

function Profile({ app }: { app: SignedIn }) {
  const { viewer, state } = app;
  const [draft, setName] = usePageField("displayName", null);
  const name = draft ?? viewer.name;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nameRef = useRef<HTMLElement | null>(null);
  const twoFactor = useTwoFactor(app);
  const shown = useOnScreen();
  const changed = name.trim() !== viewer.name;
  const own = state.courses.filter((c) => isOwner(viewer, c)).length;
  const { since, courses } = useAccountFacts(app, own);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim().length < 2) return setError("Enter your name (at least 2 characters).");
    setError("");
    setBusy(true);
    const result = await saveName(app, name.trim());
    setBusy(false);
    if (!accountIsCurrent(app)) return;
    if (result === true) {
      setName((current) => (current === name ? null : current));
      requestAnimationFrame(() => {
        if (!writingElsewhere(nameRef.current)) nameRef.current?.focus({ preventScroll: true });
      });
      return;
    }
    if (shown.current) setError(result);
    else app.toast(`Your name was not saved. ${result}`);
    return undefined;
  }

  return (
    <div className={styles.stack}>
      <PageHeader
        mark={
          <CourseMarkButton
            icon={viewer.icon}
            seed={viewer.id}
            fallback="person"
            size="lg"
            label="Change your picture"
            onClick={app.editPicture}
          />
        }
        title={viewer.name}
        lead={viewer.email}
      />
      <div className={styles.columns}>
        <Panel title="Your details">
          <form className={styles.section} onSubmit={save} noValidate>
            <div className={styles.picture}>
              <Avatar name={viewer.name} seed={viewer.id} icon={viewer.icon} />
              <span className={styles.pictureName}>
                {courseIcon(viewer.icon)?.name ?? "Default picture"}
              </span>
              <Button
                variant="quiet"
                size="sm"
                aria-haspopup="dialog"
                onClick={() => app.editPicture()}
              >
                Change picture
              </Button>
            </div>
            <Field
              ref={nameRef}
              label="Display name"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
              error={error}
              max={100}
              autoComplete="name"
              hint="Shown as the owner of your courses."
            />
            <Field
              label="Email"
              value={viewer.email}
              readOnly
              hint="Your login. It cannot be changed here."
            />
            <div className={styles.actions}>
              <Button
                variant="ghost"
                disabled={!changed || busy}
                onClick={() => {
                  setName(null);
                  setError("");
                }}
              >
                Cancel
              </Button>
              <Button type="submit" variant="strong" disabled={!changed} busy={busy}>
                Save changes
              </Button>
            </div>
          </form>
        </Panel>
        <Panel title="Account" tone="sand">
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
              <a className={styles.factLink} href={href("library")}>
                {courses} {courses === 1 ? "course" : "courses"}
              </a>
            </dd>
            <dt>Two-factor</dt>
            <dd>
              <TwoFactorChip twoFactor={twoFactor} />
            </dd>
          </dl>
          <div>
            <Button variant="quiet" href={href("security")}>
              Security and sessions
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}

/** Two-factor and sessions as a page; the account dialog shows the same parts. */
export function SecurityScreen({ app }: AccountProps) {
  return signedIn(app) ? <Security app={app} /> : null;
}

function Security({ app }: { app: SignedIn }) {
  const twoFactor = useTwoFactor(app);
  return (
    <div className={styles.stack}>
      <PageHeader
        title="Security"
        lead="Two-factor sign-in and the devices signed in to your account."
      />
      <AccountSecurity app={app} twoFactor={twoFactor} />
    </div>
  );
}
