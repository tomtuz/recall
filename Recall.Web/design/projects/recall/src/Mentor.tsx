import { memo, useCallback, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { setBrand, useBrand } from "./brand.ts";
import MentorChat from "./components/MentorChat.tsx";
import MentorCompanion from "./components/MentorCompanion.tsx";
import MentorIcon from "./components/MentorIcon.tsx";
import { mentorHost } from "./components/MentorSlot.tsx";
import { mentorFor } from "./mentors.ts";
import { useOnStage } from "./onStage.ts";
import type { RecallRoute } from "./route.ts";
import { tipsFor } from "./tips.ts";
import useMedia from "./useMedia.ts";
import useMentorMood from "./useMentorMood.ts";
import useMentorWord from "./useMentorWord.ts";
import type useRecallApp from "./useRecallApp.ts";

type MentorProps = {
  app: ReturnType<typeof useRecallApp>["app"];
  route: RecallRoute;
  design: string;
};

/** The mentor over every page of Recall: the theme's own or the one the review chose, with tips
 *  for the page that is open and a word when something happens. On a phone, upright or lying, it stands
 *  in the header beside the account and opens under it; it goes with the header while a card is open.
 *  On a PC's study page it is a small icon at the edge. Put away, it comes back with Undo or in the look settings. */
function Mentor({ app, route, design }: MentorProps) {
  const { mentor: choice } = useBrand();
  const stage = useOnStage();
  const mentor = mentorFor(choice, design);
  const small = useMedia("(width < 48rem), (height < 30rem)");
  const words = useMentorWord(app, stage, route.view);
  const newest = words.at(-1);
  const word = newest?.past ? undefined : newest;
  const mood = useMentorMood(stage, route.view);
  const [chat, setChat] = useState<{ fresh: boolean } | null>(null); // { fresh: its newest word was not read yet }
  const icon = small || route.view === "study";
  const open = useCallback((fresh: boolean) => setChat({ fresh }), []);
  // read from every card of the learner: only where they are shown, and then once for each address,
  // card and change of the data
  const shown = Boolean(mentor) && (!icon || chat !== null);
  const tips = useMemo(() => (shown ? tipsFor(app, route, stage) : []), [shown, app, route, stage]);
  if (!mentor) return null;
  const putAway = () => {
    setBrand({ mentor: "none" });
    app.toast(`${mentor.label} is put away.`, {
      action: { label: "Undo", onSelect: () => setBrand({ mentor: choice }) },
    });
  };
  const page = `${app.viewer?.key ?? "guest"}/${design}/${route.view}/${route.course ?? ""}`;
  // Keep the tip available without opening a different bubble over every reveal.
  if (icon) {
    const face = (
      <MentorIcon
        mentor={mentor}
        page={page}
        inHeader={small}
        word={word}
        mood={mood}
        away={!small && chat !== null}
        onOpen={open}
      />
    );
    return (
      <>
        {small ? createPortal(face, mentorHost()) : face}
        {chat && (
          <MentorChat
            mentor={mentor}
            tips={tips}
            words={words}
            fresh={chat.fresh}
            under={small ? mentorHost() : undefined}
            onClose={() => setChat(null)}
            onPutAway={putAway}
          />
        )}
      </>
    );
  }
  return (
    <MentorCompanion
      mentor={mentor}
      tips={tips}
      page={page}
      about={stage ? `${stage.id}/${stage.revealed}` : page}
      word={word}
      mood={mood}
      onPutAway={putAway}
    />
  );
}

export default memo(Mentor);
