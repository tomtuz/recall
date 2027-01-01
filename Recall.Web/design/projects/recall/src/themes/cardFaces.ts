import { useSyncExternalStore } from "react";
import CharcoalStudyCard from "../components/CharcoalStudyCard.tsx";
import OliveStudyCard from "../components/OliveStudyCard.tsx";
import PaperCard from "../components/PaperCard.tsx";
import StudyCard from "../components/StudyCard.tsx";
import { recall, remember } from "../persist.ts";
import { isKept } from "../removed.ts";
import { CARD_STYLES, cardStyleOf, deckStyle } from "./cardStyles.ts";
import { useLayouts } from "./layouts.ts";
import { LOOK } from "./look.ts";
import { definition } from "./projectThemes.ts";
import { lookOf } from "./themes.ts";

export const faces = [
  { id: "books", name: "Painted Books" },
  { id: "charcoal", name: "Charcoal" },
  { id: "olive", name: "Olive cotton" },
  { id: "night", name: "Night paper" },
  { id: "wine", name: "Wine gilt" },
  { id: "cloth", name: "Cloth back" },
  { id: "ivory", name: "Ivory cotton" },
  ...CARD_STYLES.filter((style) => style.id !== "olive").map(({ id, name }) => ({
    id,
    name: id === "framed" ? "Day framed" : name,
  })),
].filter(({ id }) => isKept("card", id));

function subscribe(update: () => void) {
  window.addEventListener("recall-card-style", update);
  return () => window.removeEventListener("recall-card-style", update);
}
function orderKey() {
  const saved = recall("face-order");
  return Array.isArray(saved)
    ? saved.filter((id) => faces.some((face) => face.id === id)).join(",")
    : "";
}

export function useFaceOrder() {
  const order = useSyncExternalStore(subscribe, orderKey);
  const ids = new Set([...order.split(","), ...faces.map((face) => face.id)]);
  return Array.from(ids, (id) => faces.find((face) => face.id === id)).filter(
    (face) => face != null,
  );
}

export function saveOrder(order: string[]) {
  if (!remember("face-order", order.length ? order : null)) return false;
  window.dispatchEvent(new Event("recall-card-style"));
  return true;
}

export function useFace(design?: string): string {
  return useSyncExternalStore(subscribe, () => {
    const saved = recall(`face-${design}`);
    return typeof saved === "string" && faces.some((f) => f.id === saved) ? saved : "original";
  });
}
export function saveFace(design: string, id: string) {
  if (!remember(`face-${design}`, id === "original" ? null : id)) return false;
  window.dispatchEvent(new Event("recall-card-style"));
  return true;
}

export function useStudyFace(design: string | undefined, course: unknown) {
  const saved = useFace(design);
  const layouts = useLayouts();
  const override = layouts?.choices.face;
  const paper = deckStyle(course);
  if (override) return override;
  if (!layouts?.studyPreview && saved !== "original") return saved;
  const defaultFace = definition(design)?.card.face;
  if (!paper && defaultFace && !["framed", "night"].includes(defaultFace)) return defaultFace;
  // The painted paper already renders its own frame in place.
  return paper && (paper === "olive" || ["books", "olive", "charcoal"].includes(design ?? ""))
    ? paper
    : "original";
}

type Looks = Record<string, string | undefined>;
const OLD_LOOKS: Looks = { cotton: "olive", bookcloth: "charcoal", gilt: "wine" };

export function faceFor(id: string, design: string, course: unknown, looks: Looks = {}) {
  const original = id === "original";
  if (original) {
    const look = lookOf(design, "study", looks, {
      study: recall<Looks>("study-looks", {})?.[design],
    });
    id = OLD_LOOKS[look ?? ""] ?? definition(design)?.card.face ?? "framed";
  }
  const Card =
    { books: StudyCard, charcoal: CharcoalStudyCard, olive: OliveStudyCard }[id] ?? PaperCard;
  const skin = original ? design : ["olive", "charcoal", "wine", "night"].includes(id) ? id : "day";
  const scope =
    id === "books" || original
      ? {}
      : {
          className: LOOK,
          "data-theme": "light",
          "data-dark": "false",
          "data-palette": "books",
          "data-design": skin,
        };
  return {
    Card,
    id,
    scope,
    props: {
      frame: original
        ? cardStyleOf(course)
        : id === "ivory"
          ? "plain"
          : id === "cloth"
            ? "engraved"
            : CARD_STYLES.some((s) => s.id === id)
              ? id
              : "framed",
      body: id === "wine" ? "gilt" : id === "cloth" || id === "ivory" ? id : "stack",
    },
  };
}
