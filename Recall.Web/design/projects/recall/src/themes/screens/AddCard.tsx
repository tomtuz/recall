import quill from "../../assets/themes/ornament-quill-inkwell-gold.webp";
import Button from "../../components/Button.tsx";
import CardDesk from "../../components/CardDesk.tsx";
import CardStylePicker from "../../components/CardStylePicker.tsx";
import EmptyState from "../../components/EmptyState.tsx";
import OliveEditorCard from "../../components/OliveEditorCard.tsx";
import Scene from "../../components/Scene.tsx";
import ScrollArea from "../../components/ScrollArea.tsx";
import { href } from "../../route.ts";
import type useRecallApp from "../../useRecallApp.ts";
import { deckStyle } from "../cardStyles.ts";
import charcoal from "../charcoal/CharcoalTheme.module.css";
import { LOOK } from "../look.ts";
import { OLD_PARTS } from "../oldParts.ts";
import useCardEditor from "../useCardEditor.ts";
import styles from "./AddCard.module.css";

const SCENE: Record<string, string | undefined> = {
  olive: "linen",
  temple: "temples",
  plain: "linen",
};

type AddCardProps = {
  app: ReturnType<typeof useRecallApp>["app"];
  look?: string;
  bar: (extra?: Record<string, unknown>) => React.ReactNode;
  courseId?: number | string | null;
  topicId?: number | string | null;
  cardId?: number | string | null;
};

/** Writing a card: a question, an answer, done. The deck's look is one row of small cards below.
 *  A new card can be followed by the next; an existing one is saved or deleted.
 *  look: olive (a branch on linen) · temple (temples on the horizon) · plain. */
export default function AddCard({ app, look, bar, courseId, topicId, cardId }: AddCardProps) {
  const editor = useCardEditor({ app, courseId, topicId, cardId });
  const scene = SCENE[look ?? ""];
  if (editor.missing)
    return (
      <>
        {bar()}
        <main className={styles.page}>
          <ScrollArea contentClassName={styles.room}>
            <EmptyState
              title="This card is not here"
              actions={
                <Button variant="strong" href={href("library")}>
                  Open the library
                </Button>
              }
            >
              It may have been deleted, or its deck belongs to someone else.
            </EmptyState>
          </ScrollArea>
        </main>
      </>
    );

  const { course, card, saving, saveNext, done, cancel } = editor;
  const saved = deckStyle(course);
  const paper =
    saved ?? (look === "cotton" ? "olive" : look === "bookcloth" ? "charcoal" : "framed");
  const Special = paper === "olive" ? OliveEditorCard : OLD_PARTS.editors?.[paper];
  const picker = (
    <CardStylePicker
      value={paper}
      onChange={(style) => app.styleCards(course.id, style)}
      onReset={saved ? () => app.styleCards(course.id, "") : undefined}
    />
  );
  return (
    <>
      {bar({ crumbs: editor.crumbs })}
      <main className={styles.page}>
        {scene && <Scene art={scene} />}
        {look === "bookcloth" && (
          <img src={quill} alt="" className={charcoal.editorWatermark} decoding="async" />
        )}
        <ScrollArea contentClassName={Special ? styles.specialRoom : styles.room}>
          {Special ? (
            <>
              <div
                data-deck-editor=""
                className={`${LOOK} ${styles.material}`}
                data-theme="dark"
                data-design={paper}
                data-palette="books"
                data-dark="charcoal"
                style={{ background: "none" }}
              >
                <Special
                  heading={card ? "Edit card" : "New card"}
                  subtitle={editor.count}
                  tags={[editor.crumbs?.course, editor.crumbs?.topic].filter((tag) => tag != null)}
                  draft={editor.draft}
                  errors={editor.errors}
                  saving={saving}
                  questionRef={editor.question}
                  onChange={editor.change}
                  onSave={done}
                  onSaveNext={saveNext}
                  onCancel={card ? cancel : undefined}
                  onDelete={card ? () => app.deleteCard(card) : undefined}
                />
              </div>
              {picker}
            </>
          ) : (
            <>
              <h1 className={styles.title}>{card ? "Edit card" : "New card"}</h1>
              <CardDesk
                draft={editor.draft}
                errors={editor.errors}
                frame={paper}
                questionRef={editor.question}
                onChange={editor.change}
                onSave={saveNext}
              />
              <div className={styles.foot}>
                {picker}
                <div className={styles.actions}>
                  {card ? (
                    <>
                      <Button
                        variant="danger"
                        disabled={saving}
                        onClick={() => app.deleteCard(card)}
                      >
                        Delete
                      </Button>
                      <Button variant="quiet" disabled={saving} onClick={cancel}>
                        Cancel
                      </Button>
                      <Button variant="strong" busy={saving} onClick={done}>
                        Save
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button variant="quiet" disabled={saving} onClick={done}>
                        Done
                      </Button>
                      <Button variant="strong" busy={saving} onClick={saveNext}>
                        Save and add next
                      </Button>
                    </>
                  )}
                </div>
              </div>
              <p className={styles.note}>{editor.count}</p>
            </>
          )}
        </ScrollArea>
      </main>
    </>
  );
}
