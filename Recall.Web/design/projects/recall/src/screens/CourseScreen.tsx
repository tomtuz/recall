import { useState } from "react";
import { courseDocument, toText } from "../cardProtocol.ts";
import AdminChange from "../components/AdminChange.tsx";
import AuthorLine from "../components/AuthorLine.tsx";
import BookCover from "../components/BookCover.tsx";
import Breadcrumbs from "../components/Breadcrumbs.tsx";
import Button from "../components/Button.tsx";
import Chip from "../components/Chip.tsx";
import EmptyState from "../components/EmptyState.tsx";
import IconButton from "../components/IconButton.tsx";
import {
  IconCopy,
  IconCopyCourse,
  IconDownload,
  IconEdit,
  IconEye,
  IconGlobe,
  IconImage,
  IconList,
  IconLock,
  IconPlus,
  IconShowcase,
  IconSparkle,
  IconStudy,
  IconTrash,
} from "../components/Icons.tsx";
import InlineCreate from "../components/InlineCreate.tsx";
import Menu from "../components/Menu.tsx";
import PageHeader from "../components/PageHeader.tsx";
import PromotedMark from "../components/PromotedMark.tsx";
import ThumbRow from "../components/ThumbRow.tsx";
import TopicRow from "../components/TopicRow.tsx";
import useMore, { useRestHeight } from "../components/useMore.ts";
import { howMany } from "../howMany.ts";
import { listName } from "../oneHome.ts";
import { authorOf } from "../ownerName.ts";
import { recall, remember } from "../persist.ts";
import { href, lookHref } from "../route.ts";
import {
  canManage,
  cardsOf,
  courseById,
  courseStats,
  isAdmin,
  isDue,
  isOwner,
  mayCopy,
  mayStudy,
  studyQueue,
  topicsOf,
} from "../store.ts";
import { answeredCards } from "../themes/decks.ts";
import { useLayouts } from "../themes/layouts.ts";
import type useRecallApp from "../useRecallApp.ts";
import useTabs from "../useTabs.ts";
import page from "./CourseScreen.module.css";
import styles from "./screens.module.css";

type CourseScreenProps = {
  app: ReturnType<typeof useRecallApp>["app"];
  courseId?: number | string | null;
};

const TOPIC_REM = 4.5; // rem, a TopicRow on a phone

function TopicList({
  topics,
  state,
  courseId,
  owner,
  manage,
  app,
}: {
  topics: ReturnType<typeof topicsOf>;
  state: ReturnType<typeof useRecallApp>["app"]["state"];
  courseId: number;
  owner: boolean;
  manage: boolean;
  app: ReturnType<typeof useRecallApp>["app"];
}) {
  const [drawn, rest] = useMore(topics.length, true, "topics");
  const restHeight = useRestHeight(rest, drawn, topics.length - drawn, TOPIC_REM);
  return (
    <>
      <ul className={styles.rows}>
        {topics.slice(0, drawn).map((topic) => {
          const cards = cardsOf(state, topic.id);
          return (
            <TopicRow
              key={topic.id}
              topic={topic}
              cardCount={cards.length}
              due={owner ? cards.filter(isDue).length : 0}
              href={href("topic", { course: courseId, topic: topic.id })}
              onEdit={manage ? () => app.renameTopic(topic) : undefined}
              onDelete={manage ? () => app.deleteTopic(topic) : undefined}
            />
          );
        })}
      </ul>
      {drawn < topics.length && <div ref={rest} style={{ height: restHeight }} />}
    </>
  );
}

/** A course: what it is, its topics in order, and the next action (study / add a copy). */
export default function CourseScreen({ app, courseId }: CourseScreenProps) {
  const tabs = useTabs();
  const sample = useLayouts()?.sample;
  const [mode, setMode] = useState(() => (sample ? null : recall("course-view")));
  // on a phone a learner starts with the list, a guest with the cover
  const compact = mode ? mode === "compact" : tabs && Boolean(app.viewer);
  const toggle = () => {
    const next = compact ? "showcase" : "compact";
    setMode(next);
    if (!sample) remember("course-view", next);
  };
  const { state, viewer } = app;
  const course = courseById(state, courseId);
  const readable = course && (course.visibility === "Public" || canManage(viewer, course));
  if (!readable) {
    return (
      <EmptyState
        level={1}
        title="Course not found"
        actions={<Button href={href("library")}>Back to the courses</Button>}
      >
        It may be private or deleted.
      </EmptyState>
    );
  }
  const owner = isOwner(viewer, course);
  const manage = canManage(viewer, course);
  const author = authorOf(state, viewer, course);
  const stats = courseStats(state, course.id, viewer);
  const topics = topicsOf(state, course.id);
  const copy =
    viewer && !owner
      ? state.courses.find((c) => c.copiedFromId === course.id && c.ownerId === viewer.id)
      : null;
  // a guest studies a public course as it is, with the results kept in this browser
  const studies = mayStudy(viewer, course);
  const toStudy = viewer
    ? (stats.due ?? 0) + (stats.newCount ?? 0)
    : studyQueue(state, viewer, course.id).length;
  const answered = viewer ? 0 : answeredCards(state, course.id);
  const canStart = studies && (toStudy > 0 || answered > 0);
  const studyLabel = toStudy > 0 ? `Study ${Math.min(20, toStudy)}` : "Study again";
  const studySpoken = toStudy > 0 ? `Study ${howMany(Math.min(20, toStudy), "card")}` : undefined; // "Study 2" says too little

  const actions = (
    <>
      {canStart && !tabs && (
        <Button
          variant="strong"
          icon={<IconStudy />}
          href={href("study", { course: course.id })}
          aria-label={studySpoken}
        >
          {studyLabel}
        </Button>
      )}
      {stats.cardCount > 0 && (
        <Button variant="quiet" icon={<IconEye />} href={lookHref(course.id)}>
          Look through
        </Button>
      )}
      {copy ? (
        <Button variant="quiet" href={href("course", { course: copy.id })}>
          Open your copy
        </Button>
      ) : (
        mayCopy(viewer, course) && (
          <Button variant="strong" icon={<IconCopyCourse />} onClick={() => app.copyCourse(course)}>
            Add to my library
          </Button>
        )
      )}
      {/* the secondary tools wrap as one group under Study, never one icon alone */}
      {!compact && viewer && (
        <span className={styles.toolGroup}>
          {manage && (
            <Button
              variant="ghost"
              icon={<IconSparkle />}
              aria-haspopup="dialog"
              onClick={() => app.openAi(course)}
            >
              Ask AI
            </Button>
          )}
          {manage && (
            <Button
              variant="ghost"
              icon={<IconEdit />}
              aria-haspopup="dialog"
              aria-label={`Edit the course ${course.title}`}
              onClick={() => app.editCourse(course)}
            >
              Edit
            </Button>
          )}
          {isAdmin(viewer) && !owner && (
            <Button
              variant="ghost"
              icon={<IconTrash />}
              aria-haspopup="dialog"
              onClick={() => app.deleteCourse(course)}
            >
              Delete
            </Button>
          )}
          <Menu
            label={`Export ${course.title}`}
            variant="ghost"
            trigger={<IconDownload />}
            items={[
              {
                label: "Copy as JSON",
                icon: <IconCopy />,
                onSelect: () =>
                  app.copyText(
                    toText(courseDocument(state, course.id)),
                    "Course copied as a Recall cards document.",
                  ),
              },
              {
                label: "Save as .json file",
                icon: <IconDownload />,
                onSelect: () =>
                  app.saveJson(course.code || "course", courseDocument(state, course.id)),
              },
            ]}
          />
        </span>
      )}
    </>
  );

  return (
    <div className={page.spread} data-compact={compact || undefined}>
      <div className={page.crumbs}>
        <Breadcrumbs
          items={[{ label: listName(viewer), href: href("library") }, { label: course.title }]}
        />
        <IconButton
          size="sm"
          label={compact ? "Show the cover and details" : "Compact view"}
          aria-pressed={compact}
          icon={compact ? <IconShowcase /> : <IconList />}
          onClick={toggle}
        />
      </div>
      {!compact && (
        <div className={page.volume}>
          <BookCover course={course} size="lg" />
          {manage && (
            <Button
              variant="ghost"
              size="sm"
              icon={<IconImage />}
              aria-haspopup="dialog"
              onClick={() => app.editCover(course)}
            >
              Change cover
            </Button>
          )}
        </div>
      )}
      <PageHeader
        stacked
        title={course.title}
        lead={compact ? undefined : course.description}
        facts={
          <>
            {course.promoted && <PromotedMark />}
            {!compact && (
              <Chip tone="outline" mono>
                {course.code}
              </Chip>
            )}
            {course.visibility === "Public" ? (
              <Chip tone="leaf" icon={<IconGlobe />}>
                Public
              </Chip>
            ) : (
              <Chip tone="honey" icon={<IconLock />}>
                Private
              </Chip>
            )}
            {author ? (
              <Chip tone="outline">
                <AuthorLine author={author} />
              </Chip>
            ) : (
              !compact && <Chip tone="outline">by you</Chip>
            )}
            <Chip tone="outline">
              {stats.topicCount} {stats.topicCount === 1 ? "topic" : "topics"} · {stats.cardCount}{" "}
              {stats.cardCount === 1 ? "card" : "cards"}
            </Chip>
            {answered > 0 && (
              <Chip tone="honey">
                {answered} of {stats.cardCount} answered here
              </Chip>
            )}
            {stats.due != null && stats.due > 0 && (
              <Chip tone="honey" mono>
                {stats.due} due
              </Chip>
            )}
            {manage && course.adminChangedAt && <AdminChange at={course.adminChangedAt} />}
          </>
        }
        actions={compact && studies && (tabs || !canStart) ? null : actions}
      />

      <section className={`${styles.contents} ${page.topics}`} aria-labelledby="topics-title">
        <div className={styles.sectionHead}>
          <h2 id="topics-title" className={styles.sectionTitle}>
            Topics
          </h2>
          {manage && (
            <Button
              variant="quiet"
              size="sm"
              icon={<IconPlus />}
              aria-haspopup="dialog"
              onClick={() => app.newTopic(course.id)}
            >
              New topic
            </Button>
          )}
        </div>
        {topics.length === 0 && !manage ? (
          <EmptyState title="No topics yet" compact>
            The owner has not added any topics yet.
          </EmptyState>
        ) : (
          <div>
            {topics.length > 0 && (
              <TopicList
                key={course.id}
                topics={topics}
                state={state}
                courseId={course.id}
                owner={owner}
                manage={manage}
                app={app}
              />
            )}
            {manage && (
              <InlineCreate
                label="New topic title"
                placeholder={topics.length ? "Add another topic…" : "Name your first topic…"}
                onCreate={(title) => app.addTopic(course.id, title)}
              />
            )}
          </div>
        )}
      </section>
      {tabs && canStart && (
        <ThumbRow>
          <Button
            variant="strong"
            data-block=""
            icon={<IconStudy />}
            href={href("study", { course: course.id })}
            aria-label={studySpoken}
          >
            {studyLabel}
          </Button>
        </ThumbRow>
      )}
    </div>
  );
}
