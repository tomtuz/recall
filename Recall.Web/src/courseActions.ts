// What a learner does with courses, topics and cards. Each change goes to the API, and its answer into
// the library (libraryChanges.ts) or the library is read again; then: true, or the reason to show.
import * as Api from "./api.ts";
import type { CardDto } from "./apiTypes.ts";
import { draftFrom, normalize } from "./cardDraft.ts";
import type { Card, Topic } from "./cardProtocol.ts";
import { failure } from "./failure.ts";
import {
  type Change,
  cardSaved,
  cardsAdded,
  courseDeleted,
  courseSaved,
  topicDeleted,
  topicSaved,
} from "./libraryChanges.ts";
import { happened } from "./moments.ts";
import { go } from "./route.ts";
import { hasEnded, LOG_IN } from "./sessionEnded.ts";
import { type StoreCourse, type StoreState, topicsOf } from "./store.ts";
import { DONE, type Toasts } from "./toasts.ts";
import type { RecallDialog } from "./useRecallApp.ts";

const IMPORT_BATCH = 500; // the API's import limit per request
type NewCard = Partial<Card> & { question: string; answer: string };
type DocTopic = { title: string; summary?: string; cards: NewCard[] };
export type ImportDoc = {
  course: { title: string; code?: string; description?: string; icon?: string | null } | null;
  topics: DocTopic[];
  cards: unknown[];
};
type Answer = Promise<true | string>;

const cardBody = (card: NewCard) => ({
  question: card.question,
  answer: card.answer,
  hint: card.hint ?? "",
  difficulty: card.difficulty ?? 3,
  tags: card.tags ?? "",
});
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
const TAKEN = "This course already has a topic with that name.";

/** The fields a window changed, against what it opened with. The others are not sent: somebody else
 *  may have saved them meanwhile, and a course made private must not turn public again. */
function changedIn<Fields extends object>(opened: Partial<Fields>, saved: Fields): Partial<Fields> {
  const fields = Object.entries(saved).filter(
    ([name, value]) => value !== undefined && value !== (opened[name as keyof Fields] ?? ""),
  );
  return Object.fromEntries(fields) as Partial<Fields>;
}

const isGone = (error: unknown) => error instanceof Api.ApiError && error.status === 404;
const alreadyDeleted = (what: "course" | "topic") => `This ${what} is already deleted.`;

type Tools = {
  state: StoreState;
  signedIn: boolean;
  /** why nothing can be changed now, or "" */
  waiting: string;
  toast: Toasts["add"];
  reload: () => Promise<unknown>;
  /** puts an answer into the library; false when it has to be read instead */
  accept: (owner: number | undefined, change: Change) => boolean;
  /** sends the deleted cards of a topic that still wait for an Undo */
  sendDeletes: (topicId: number) => Promise<unknown>;
  setDialog: (next: RecallDialog) => void;
};

/** Runs a change: true, or the server's reason. `learn` makes its answer a change of the library;
 *  without one, or when that is not enough, the library is read again. */
export function changer({ waiting, reload, accept }: Pick<Tools, "waiting" | "reload" | "accept">) {
  return async <T>(
    action: () => Promise<T>,
    fallback: string,
    learn?: (answer: T) => Change | null,
  ): Answer => {
    if (waiting) return waiting;
    const owner = Api.getCurrentUser()?.id;
    let change: Change | null | undefined;
    try {
      const answer = await action(); // on its own line: learn?.(…) would not run it without a learn
      change = learn?.(answer);
    } catch (error) {
      // the log-in window opens over the page by itself (sessionEnded.ts)
      if (hasEnded()) return LOG_IN;
      return failure(error, fallback);
    }
    if (!change || !accept(owner, change)) await reload();
    return true;
  };
}

export function courseActions(tools: Tools) {
  const { state, signedIn, waiting, toast, reload, setDialog, sendDeletes } = tools;
  const change = changer(tools);
  const requireLogin = () => setDialog({ kind: "auth", mode: "login" });
  /** A change made in a dialog: done, it closes with a note; else the dialog shows the reason. */
  const finish = async (work: Answer, said: string): Answer => {
    const result = await work;
    if (result !== true) return result;
    setDialog(null);
    toast(said, DONE);
    return true;
  };
  /** Saves what a window changed; with nothing changed it only closes. */
  const save = async <Fields extends object, Sent>(
    what: "course" | "topic",
    fields: Fields,
    send: (fields: Fields) => Promise<Sent>,
    learn: (answer: Sent) => Change,
  ): Answer => {
    if (Object.keys(fields).length)
      return finish(
        change(() => send(fields), `Could not save the ${what}.`, learn),
        what === "course" ? "Course saved." : "Topic saved.",
      );
    setDialog(null);
    return true;
  };

  /** Deletes a course or a topic. Another window may have been first: then the list is read again. */
  async function erase(
    what: "course" | "topic",
    work: () => Promise<unknown>,
    deleted: Change,
  ): Answer {
    let gone = false;
    const result = await change(
      async () => {
        try {
          await work();
        } catch (error) {
          gone = isGone(error);
          if (!gone) throw error;
        }
      },
      `Could not delete the ${what}.`,
      () => (gone ? null : deleted),
    );
    if (result !== true) return result;
    setDialog(null);
    if (gone) toast(alreadyDeleted(what), { tone: "told" });
    else toast(what === "course" ? "Course deleted." : "Topic deleted.", DONE);
    return true;
  }

  /** Adds a document's topics to a course: a topic with the same title (any case) gets the cards,
   *  others are created after the existing ones. Cards arrive as New. */
  async function mergeInto(courseId: number, topics: DocTopic[]) {
    const known = new Map(
      topicsOf(state, courseId).map((t) => [t.title.toLocaleLowerCase(), t.id]),
    );
    for (const { title, summary = "", cards } of topics) {
      const key = title.toLocaleLowerCase();
      const topicId =
        known.get(key) ?? (await Api.api.createTopic(courseId, { title, summary })).id;
      known.set(key, topicId);
      for (let i = 0; i < cards.length; i += IMPORT_BATCH)
        await Api.api.importCards(topicId, cards.slice(i, i + IMPORT_BATCH).map(cardBody));
    }
  }

  async function addCards(topicId: number, cards: NewCard[]): Promise<number[] | null> {
    const added: CardDto[] = [];
    const result = await change(
      async () => {
        if (cards.length === 1) {
          added.push(await Api.api.createCard(topicId, cardBody(cards[0])));
          return;
        }
        for (let i = 0; i < cards.length; i += IMPORT_BATCH) {
          const part = cards.slice(i, i + IMPORT_BATCH).map(cardBody);
          added.push(...(await Api.api.importCards(topicId, part)).cards);
        }
      },
      "The card could not be added.",
      () => cardsAdded(added),
    );
    if (result !== true) {
      toast(result);
      return null;
    }
    happened("wrote", { count: cards.length });
    if (cards.length > 1) toast(`${cards.length} cards added.`, DONE);
    return added.map((card) => card.id);
  }

  return {
    addCards,
    async importCourse(read: ImportDoc): Answer {
      if (!signedIn) return "Log in to continue.";
      const { course, topics, cards } = read;
      if (!course) return "This document has no course.";
      let id: number | null = null;
      const result = await change(async () => {
        const created = await Api.api.createCourse({
          title: course.title,
          description: course.description ?? "",
          visibility: "Private",
          ...(course.icon ? { icon: course.icon } : {}),
        });
        id = created.id;
        await mergeInto(created.id, topics);
      }, "The course could not be imported.");
      if (result !== true) {
        toast(result);
        if (id) {
          await reload(); // what did arrive
          go("course", { course: id });
        }
        return result;
      }
      setDialog(null);
      toast(`Imported ${count(cards.length, "card")} in ${count(topics.length, "topic")}.`, DONE);
      go("course", { course: id });
      return true;
    },
    async mergeCards(courseId: number, topics: DocTopic[], message: string): Answer {
      const result = await change(
        () => mergeInto(courseId, topics),
        "The cards could not be added.",
      );
      if (result === true) toast(message, DONE);
      else toast(result);
      return result;
    },
    async saveCourse(
      course: StoreCourse | undefined,
      { title, description, visibility, promoted }: Partial<StoreCourse> & { title: string },
    ): Answer {
      const body = { title, description, visibility }; // the server makes the short code
      if (course)
        return save(
          "course",
          // only an administrator's window gives it; the server ends it on a private course
          changedIn(course, { ...body, promoted: visibility === "Public" ? promoted : undefined }),
          (fields) => Api.api.updateCourse(course.id, fields),
          courseSaved,
        );
      let id: number | null = null;
      const result = await finish(
        change(
          async () => {
            const created = await Api.api.createCourse(body);
            id = created.id;
            return created;
          },
          "Could not save the course.",
          courseSaved,
        ),
        "Course created.",
      );
      if (result !== true) return result;
      happened("course");
      go("course", { course: id });
      return true;
    },
    saveIcon: (course: StoreCourse, icon: string | null): Answer =>
      finish(
        change(
          () => Api.api.updateCourse(course.id, { icon: icon ?? "" }),
          "Could not save the icon.",
          courseSaved,
        ),
        icon ? "Icon saved." : "Icon removed.",
      ),
    async removeCourse(course: StoreCourse): Answer {
      const result = await erase(
        "course",
        () => Api.api.deleteCourse(course.id),
        courseDeleted(course.id),
      );
      if (result === true) go("library");
      return result;
    },
    async copyCourse(course: StoreCourse) {
      if (!signedIn) return requireLogin();
      let id: number | null = null;
      let gone = false;
      const result = await change(async () => {
        try {
          id = (await Api.api.copyCourse(course.id)).id;
        } catch (error) {
          gone = isGone(error);
          throw error;
        }
      }, "Could not add the course.");
      if (gone) {
        // deleted or made private since the list was read (the server says 404 to both): read it again
        const said = `${course.title} is no longer available.`;
        toast(said, { tone: "told" });
        void reload();
        return said;
      }
      if (result !== true) {
        toast(result);
        return result;
      }
      toast("Added to your library as a private copy with fresh progress.", DONE);
      go("course", { course: id });
      return true as const;
    },
    async addTopic(courseId: number, title: string): Answer {
      if (topicsOf(state, courseId).some((t) => same(t.title, title))) return TAKEN;
      return change(
        () => Api.api.createTopic(courseId, { title }),
        "Could not add the topic.",
        topicSaved,
      );
    },
    async createTopic(courseId: number, body: Partial<Topic> & { title: string }): Answer {
      const { title, summary } = body;
      if (topicsOf(state, courseId).some((t) => same(t.title, title))) return TAKEN;
      return finish(
        change(
          () => Api.api.createTopic(courseId, { title, summary }),
          "Could not create the topic.",
          topicSaved,
        ),
        "Topic created.",
      );
    },
    /** The card editor in a course without a topic: the new topic's id, or the reason. */
    async createFirstTopic(courseId: number): Promise<number | string> {
      let id = 0;
      const result = await change(
        async () => {
          const topic = await Api.api.createTopic(courseId, { title: "Cards" });
          id = topic.id;
          return topic;
        },
        "Could not create the first topic.",
        topicSaved,
      );
      return result === true ? id : result;
    },
    saveTopic: (topic: Topic, { title, summary, position }: Partial<Topic>): Answer =>
      save(
        "topic",
        changedIn(topic, { title, summary, position }),
        (fields) => Api.api.updateTopic(topic.id, fields),
        topicSaved,
      ),
    async removeTopic(topic: Topic): Answer {
      const work = async () => {
        const owner = Api.getCurrentUser()?.id;
        if ((await sendDeletes(topic.id)) === false || owner !== Api.getCurrentUser()?.id)
          throw new Error("The topic could not be removed. Check its cards and try again.");
        await Api.api.deleteTopic(topic.id);
      };
      return erase("topic", work, topicDeleted(topic.id));
    },
    /** The window that says why something cannot be deleted: is it still there, and what is in it? */
    async lookAgain(what: "course" | "topic", id: number) {
      if (waiting) return;
      try {
        await (what === "course" ? Api.api.getCourse(id) : Api.api.getTopic(id));
      } catch (error) {
        if (!isGone(error)) return;
        setDialog(null);
        await reload();
        toast(alreadyDeleted(what), { tone: "told" });
        if (what === "course") go("library");
        return;
      }
      await reload();
    },
    async updateCard(id: number, patch: Partial<Card>, message?: string): Answer {
      const { question, answer, hint, difficulty, tags, topicId } = patch;
      const move =
        topicId === undefined
          ? {}
          : {
              topicId,
              fromTopicId: state.cards.find((card) => card.id === id)?.topicId,
            };
      const result = await change(
        async () => {
          try {
            return await Api.api.updateCard(id, {
              question,
              answer,
              hint,
              difficulty,
              tags,
              ...move,
            });
          } catch (error) {
            if (
              topicId !== undefined &&
              error instanceof Api.ApiError &&
              [404, 409].includes(error.status)
            ) {
              await reload();
              if (error.status === 404)
                throw new Api.ApiError(404, "The card or topic is no longer available.");
            }
            throw error;
          }
        },
        topicId === undefined ? "Could not save the card." : "Could not move the card.",
        cardSaved,
      );
      // the card editor shows its own failure; a change of the stars has only the note
      if (result !== true) {
        if (message !== "Card saved.") toast(result);
      } else if (message) toast(message, DONE);
      return result;
    },
    async duplicateCard(card: Card) {
      if (await addCards(card.topicId, [normalize(draftFrom(card))]))
        toast("Card duplicated.", DONE);
    },
  };
}
