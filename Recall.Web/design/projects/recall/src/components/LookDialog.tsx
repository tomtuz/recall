import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { MENTORS, mentorFor } from "../mentors.ts";
import { PLACES, settingsPicture } from "../settingsPictures.ts";
import { saveFace, useFace, useFaceOrder } from "../themes/cardFaces.ts";
import { type GroundPage, groundsOff, toggleGroundOff } from "../themes/pageBackgrounds.ts";
import { REVIEW_DESIGNS, THEMES } from "../themes/themes.ts";
import BackgroundChoice from "./BackgroundChoice.tsx";
import Button from "./Button.tsx";
import Dialog from "./Dialog.tsx";
import FontChoice from "./FontChoice.tsx";
import IconButton from "./IconButton.tsx";
import {
  IconChevronLeft,
  IconCog,
  IconMoon,
  IconShield,
  IconStudy,
  IconSun,
  IconTextStyle,
  IconUser,
} from "./Icons.tsx";
import styles from "./LookDialog.module.css";
import PictureChoice, { type Picture } from "./PictureChoice.tsx";
import { BACKDROPS } from "./RecallBackdrop.tsx";
import Segmented from "./Segmented.tsx";
import TextSize from "./TextSize.tsx";

const TABS = [
  { value: "theme", label: "Theme", icon: <IconSun /> },
  { value: "card", label: "Card", icon: <IconStudy /> },
  { value: "text", label: "Text", icon: <IconTextStyle /> },
  { value: "mentor", label: "Mentor", icon: <IconUser /> },
];

const PRIVACY = { value: "privacy", label: "Privacy", icon: <IconShield /> };

const SCHEMES = [
  { value: "light", label: "Light", icon: <IconSun /> },
  { value: "dark", label: "Dark", icon: <IconMoon /> },
];

const looksOf = (design: string) => `look-${design}-${THEMES[design].looks.study[0]}`;
const themes: Picture[] = REVIEW_DESIGNS.map((option) => ({
  ...option,
  src: settingsPicture(`theme-${option.value}`),
}));

type LookDialogProps = {
  look: Record<string, string | number>;
  choose: (key: string) => (value: string) => void;
  onClose: () => void;
  design?: string;
  over?: keyof typeof PLACES;
  startOnCard?: boolean;
  /** returns whether this browser keeps it; left out where the theme cannot change now */
  onDesign?: (design: string) => boolean;
  /** the study pages this theme has */
  study?: {
    value: string;
    options: { value: string; label: string }[];
    onChange: (id: string) => void;
  };
  /** what stands behind the page under the window; each page keeps its own */
  grounds?: {
    page: GroundPage;
    value: string;
    onChange: (value: string) => void;
  };
  /** PrivacyChoices, as the last group */
  privacy?: ReactNode;
};

/** How Recall looks, in four groups, and what it may send, in a fifth. Every choice is worn and
 *  kept at once; the window stands
 *  clear of the page, so a card being studied shows it. Opened again, it is where it was left. */
export default function LookDialog({
  look,
  choose,
  onClose,
  design = "books",
  over = "page",
  startOnCard,
  onDesign,
  study,
  grounds,
  privacy,
}: LookDialogProps) {
  const left = PLACES[over];
  const [tab, setTab] = useState(startOnCard ? "card" : left.tab);
  useLayoutEffect(() => {
    if (startOnCard) Object.assign(left, { tab: "card", top: 0 });
  }, [startOnCard, left]);
  const [failed, setFailed] = useState(false);
  // the backgrounds taken out of the list, and the view to change that
  const [managing, setManaging] = useState(false);
  const [off, setOff] = useState({ design, ids: groundsOff(design) });
  const ids = off.design === design ? off.ids : groundsOff(design);
  // marked at the press; the page follows a moment later
  const [asked, setAsked] = useState({ from: design, to: design });
  const face = useFace(design);
  const faces = useFaceOrder();
  const top = useRef<HTMLDivElement | null>(null);
  const opened = useRef(false);
  const wasManaging = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another group starts at its top, the first one where it was left.
  useLayoutEffect(() => {
    const frame = top.current?.closest("dialog");
    const scroller = frame?.querySelector<HTMLElement>(":scope > [data-sheet]") ?? frame;
    if (!frame || !scroller) return undefined;
    if (opened.current || left.top > 0) scroller.scrollTo(0, managing ? 0 : left.top);
    // the button pressed is gone: its counterpart has the focus
    if (managing !== wasManaging.current)
      frame.querySelector<HTMLElement>("[data-turn]")?.focus({ preventScroll: true });
    wasManaging.current = managing;
    opened.current = true;
    if (managing) return undefined;
    const keep = () => {
      if (frame.open) left.top = scroller.scrollTop;
    };
    scroller.addEventListener("scroll", keep, { passive: true });
    return () => scroller.removeEventListener("scroll", keep);
  }, [tab, managing]);
  const turnTo = (next: string) => {
    Object.assign(left, { tab: next, top: 0 });
    setTab(next);
  };
  const light =
    look.theme === "light" ||
    (look.theme === "system" && matchMedia("(prefers-color-scheme: light)").matches);
  const list = (key: string, label: string, options: { value: string; label: string }[]) => (
    <label className={styles.field}>
      <span>{label}</span>
      <select value={look[key]} onChange={(e) => choose(key)(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  const own = mentorFor("own", design);
  const groups: Record<string, () => ReactNode> = {
    ...(privacy ? { privacy: () => privacy } : {}),
    theme: () => (
      <>
        {onDesign ? (
          <PictureChoice
            legend="Choose a theme"
            name="recall-theme"
            shape="wide"
            options={themes}
            value={asked.from === design ? asked.to : design}
            onChange={(id) => {
              setAsked({ from: design, to: id });
              setFailed(!onDesign(id));
            }}
          />
        ) : (
          <p>Finish this card to change the theme.</p>
        )}
        {grounds && (
          <BackgroundChoice
            {...grounds}
            design={design}
            off={ids}
            action={
              <IconButton
                label="Manage backgrounds"
                icon={<IconCog size={20} />}
                className={styles.manage}
                aria-expanded={managing}
                data-turn=""
                onClick={() => setManaging(true)}
              />
            }
          />
        )}
        {design === "books" && (
          <div className={styles.fields}>
            <div className={styles.scheme}>
              <span aria-hidden="true">Light or dark</span>
              <Segmented
                iconOnly
                label="Light or dark"
                options={SCHEMES}
                value={light ? "light" : "dark"}
                onChange={choose("theme")}
              />
            </div>
            {list("backdrop", "Picture behind the page", BACKDROPS)}
            {look.backdrop !== "none" && (
              <label className={styles.field}>
                <span>Strength of the picture ({look.artStrength}%)</span>
                <input
                  type="range"
                  min="0"
                  max="24"
                  value={look.artStrength}
                  onChange={(e) => choose("artStrength")(e.target.value)}
                />
              </label>
            )}
          </div>
        )}
      </>
    ),
    card: () => (
      <>
        {study && (
          <PictureChoice
            legend="Card template"
            shape="page"
            {...study}
            options={study.options.map((option) => ({
              ...option,
              src: settingsPicture(`look-${design}-${option.value}`),
            }))}
          />
        )}
        <PictureChoice
          legend="Card style"
          value={face}
          onChange={(id) => setFailed(!saveFace(design, id))}
          options={[
            {
              value: "original",
              label: "This theme’s own",
              src: settingsPicture(study ? `look-${design}-${study.value}` : looksOf(design)),
            },
            ...faces.map(({ id, name }) => ({
              value: id,
              label: name,
              src: settingsPicture(`face-${id}`),
            })),
          ]}
        />
      </>
    ),
    text: () => (
      <>
        <TextSize onSaved={(kept) => setFailed(!kept)} />
        <FontChoice value={String(look.fonts)} onChange={choose("fonts")} />
      </>
    ),
    mentor: () => (
      <PictureChoice
        legend="Who thinks along"
        shape="round"
        value={String(look.mentor)}
        onChange={choose("mentor")}
        options={[
          { ...own, value: "own", label: "This theme’s own" },
          { value: "none", label: "Nobody" },
          ...MENTORS,
        ]}
      />
    ),
  };
  return (
    <Dialog
      title={managing ? "Backgrounds" : "Settings"}
      size="lg"
      className={styles.window}
      onRequestClose={onClose}
      tall={left.tall}
      onTall={(tall) => {
        left.tall = tall;
      }}
    >
      <div ref={top} className={styles.tabs}>
        {managing ? (
          <div className={styles.back}>
            <Button
              variant="ghost"
              icon={<IconChevronLeft />}
              data-turn=""
              onClick={() => setManaging(false)}
            >
              Settings
            </Button>
            <span>Ticked ones are offered</span>
          </div>
        ) : (
          <Segmented
            label="Kind of setting"
            options={privacy ? [...TABS, PRIVACY] : TABS}
            value={tab}
            onChange={turnTo}
            className={styles.track}
          />
        )}
        {failed && (
          <p role="alert">This browser couldn’t keep the choice. It holds until you reload.</p>
        )}
      </div>
      <div className={styles.group}>
        {managing && grounds ? (
          <BackgroundChoice
            {...grounds}
            design={design}
            off={ids}
            onOff={(id) => setOff({ design, ids: toggleGroundOff(design, id) })}
          />
        ) : (
          (groups[tab] ?? groups.theme)()
        )}
      </div>
    </Dialog>
  );
}
