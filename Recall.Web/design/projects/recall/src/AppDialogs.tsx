import { useState } from "react";
import { isSample } from "./accountService.ts";
import { plainText } from "./cardText.ts";
import DialogSlot from "./components/DialogSlot.tsx";
import { sceneFor } from "./covers.ts";
import { AiPanel } from "./lazyScreens.ts";
import onDemand from "./onDemand.ts";
import { strangerName } from "./ownerName.ts";
import { href } from "./route.ts";
import { cardsOf, isAdmin, signedIn, topicsOf } from "./store.ts";
import type useRecallApp from "./useRecallApp.ts";

// a dialog is fetched when it is asked for, not with the page
const AuthDialog = onDemand(() => import("./components/AuthDialog.tsx"));
const ConfirmDialog = onDemand(() => import("./components/ConfirmDialog.tsx"));
const CourseCoverDialog = onDemand(() => import("./components/CourseCoverDialog.tsx"));
const CourseDialog = onDemand(() => import("./components/CourseDialog.tsx"));
const DeleteBlocked = onDemand(() => import("./components/DeleteBlocked.tsx"));
const IconDialog = onDemand(() => import("./components/IconDialog.tsx"));
const ImportDialog = onDemand(() => import("./components/ImportDialog.tsx"));
const ProfileDialog = onDemand(() => import("./components/ProfileDialog.tsx"));
const TopicDialog = onDemand(() => import("./components/TopicDialog.tsx"));

type Controller = ReturnType<typeof useRecallApp>;

type AppDialogsProps = {
  app: Controller["app"];
  dialog?: Controller["dialog"];
  close: () => void;
};

type ConfirmActionProps = {
  title: string;
  onCancel: () => void;
  action: () => Promise<true | string>;
  children: React.ReactNode;
};

function ConfirmAction({ title, onCancel, action, children }: ConfirmActionProps) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      const result = await action();
      if (result !== true) setError(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not complete this action.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <ConfirmDialog title={title} busy={busy} error={error} onCancel={onCancel} onConfirm={confirm}>
      {children}
    </ConfirmDialog>
  );
}

/** The dialogs the app controller asks for (useRecallApp's `dialog`), the same in every design. */
export default function AppDialogs(props: AppDialogsProps) {
  return (
    <DialogSlot at={props.dialog?.kind} onClose={props.close}>
      <Asked {...props} />
    </DialogSlot>
  );
}

function Asked({ app, dialog, close }: AppDialogsProps) {
  if (!dialog) return null;
  switch (dialog.kind) {
    case "auth":
      return (
        <AuthDialog
          key={dialog.mode}
          initialMode={dialog.mode}
          demo={isSample(app)}
          onSubmit={app.signIn}
          onClose={close}
          reports={app.reports}
        />
      );
    case "course":
      return (
        <CourseDialog
          course={dialog.course}
          owner={dialog.course && strangerName(app, dialog.course)}
          mayPromote={!!dialog.course && isAdmin(app.viewer)}
          codeFromTitle={app.codeFromTitle}
          onSubmit={(body) => app.saveCourse(dialog.course, body)}
          onClose={close}
        />
      );
    case "course-icon":
      return (
        <IconDialog
          title="Course icon"
          description={`Stamped in gold on the cover of “${dialog.course.title}”.`}
          scene={sceneFor(dialog.course)}
          current={dialog.course.icon}
          seed={dialog.course.copiedFromId ?? dialog.course.id}
          noneHint="No stamp on the cover; lists show this seal"
          onSubmit={(icon) => app.saveIcon(dialog.course, icon)}
          onClose={close}
        />
      );
    case "course-cover":
      return (
        <CourseCoverDialog
          course={dialog.course}
          onSubmit={(cover) => app.saveCover(dialog.course, cover)}
          onClose={close}
        />
      );
    case "profile":
      if (!signedIn(app)) return null;
      return (
        <ProfileDialog
          key={`${app.viewer.key}-${dialog.tab}`}
          app={app}
          initialTab={dialog.tab}
          onClose={close}
        />
      );
    case "user-icon":
      return (
        <IconDialog
          title="Your picture"
          description="Shown beside your name in the header and on your profile."
          current={app.viewer?.icon}
          seed={app.viewer?.id}
          fallback="person"
          noneHint="The default bust in your colour"
          saveLabel="Save picture"
          onSubmit={(icon) => app.savePicture(icon, dialog.returnTo)}
          onClose={() => (dialog.returnTo === "profile" ? app.openProfile("profile") : close())}
        />
      );
    case "import":
      return <ImportDialog onImport={app.importCourse} onCopy={app.copyText} onClose={close} />;
    case "ai":
      return <AiPanel app={app} course={dialog.course} onClose={close} />;
    case "new-topic":
      return (
        <TopicDialog onSubmit={(body) => app.createTopic(dialog.courseId, body)} onClose={close} />
      );
    case "topic":
      return (
        <TopicDialog
          topic={dialog.topic}
          onSubmit={(body) => app.saveTopic(dialog.topic, body)}
          onClose={close}
        />
      );
    case "delete-card": {
      const snippet = plainText(dialog.card.question).slice(0, 80) || "this card";
      return (
        <ConfirmAction
          key={`delete-card-${dialog.card.id}`}
          title={`Delete “${snippet}”?`}
          onCancel={close}
          action={() => app.confirmDeleteCard(dialog.card)}
        >
          <p>
            The card will be removed from this topic. You can still Undo briefly after confirming.
          </p>
        </ConfirmAction>
      );
    }
    case "delete-course": {
      const { id, title } = dialog.course;
      const topics = topicsOf(app.state, id).length;
      const owner = strangerName(app, dialog.course);
      if (topics)
        return (
          <DeleteBlocked
            {...{ title, what: "course", inside: "topic", left: topics, owner }}
            to={href("topics", { course: id })}
            onClose={close}
          />
        );
      return (
        <ConfirmAction
          key={`delete-course-${dialog.course.id}`}
          title={`Delete “${dialog.course.title}”?`}
          onCancel={close}
          action={() => app.removeCourse(dialog.course)}
        >
          {owner && <p>This course belongs to {owner}.</p>}
          <p>This cannot be undone. Copies other people made stay theirs.</p>
        </ConfirmAction>
      );
    }
    case "delete-topic": {
      const { id, title, courseId } = dialog.topic;
      const cards = cardsOf(app.state, id).length;
      if (cards)
        return (
          <DeleteBlocked
            {...{ title, what: "topic", inside: "card", left: cards }}
            to={href("topic", { course: courseId, topic: id })}
            onClose={close}
          />
        );
      return (
        <ConfirmAction
          key={`delete-topic-${dialog.topic.id}`}
          title={`Delete “${dialog.topic.title}”?`}
          onCancel={close}
          action={() => app.removeTopic(dialog.topic)}
        >
          <p>The topic is removed from the course.</p>
        </ConfirmAction>
      );
    }
    default:
      return null;
  }
}
