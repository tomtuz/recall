import { type RefObject, useLayoutEffect, useRef } from "react";
import type { initial } from "./MotionControls.tsx";

type Session = {
  card?: { id: string | number };
  position: number;
  revealed: boolean;
  motion?: Partial<typeof initial>;
};

function entrance(effect: string, direction: number): Keyframe[] | undefined {
  const rest = { transform: "none", opacity: 1 };
  switch (effect) {
    case "Lift":
      return [{ transform: "translateY(12%)", opacity: 0 }, rest];
    case "Slide":
      return [{ transform: `translateX(${direction * 24}%)`, opacity: 0 }, rest];
    case "Flip":
      return [{ transform: "perspective(1200px) rotateY(-89deg)" }, rest];
    case "Hinge":
      return [
        { transform: "perspective(1200px) rotateX(-85deg)", transformOrigin: "top" },
        { ...rest, transformOrigin: "top" },
      ];
    case "Fan":
      return [
        {
          transform: `rotate(${direction * 16}deg) translateY(12%)`,
          opacity: 0,
          transformOrigin: "bottom",
        },
        { ...rest, transformOrigin: "bottom" },
      ];
  }
}

/** Animate the actual paper. The swipe track owns its transform, including the card under a finger. */
export default function useStudyMotion(
  root: RefObject<HTMLDivElement | null>,
  session: Session | null,
) {
  const previous = useRef<{ id: string | number; position: number; revealed: boolean } | null>(
    null,
  );
  const { card, position = 0, revealed = false, motion } = session ?? {};
  const { effect, next, duration, advance } = motion ?? {};
  const id = card?.id;
  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = id == null || !effect ? null : { id, position, revealed };
    if (!before || !previous.current) return;
    const change = before.id !== id;
    const reveal = !change && revealed && !before.revealed;
    if (!change && !reveal) return;
    // A normal reveal already lifts the question and fades in its answer.
    if (reveal && effect === "Lift") return;
    const frames = entrance((change ? next : effect) ?? "", position < before.position ? -1 : 1);
    const time = change ? advance : duration;
    if (!frames || !time) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    if (reduce.matches) return;
    const slot = root.current?.querySelector<HTMLElement>("[data-slot]:not([data-wait])");
    if (!slot || slot.hasAttribute("data-near") || slot.parentElement?.querySelector("[data-out]"))
      return;
    const paper = slot.querySelector("article") ?? slot.firstElementChild;
    if (!paper) return;
    const animation = paper.animate(frames, {
      duration: time,
      easing: "ease-out",
      id: `study-${change ? "next" : "reveal"}-${change ? next : effect}`,
    });
    const cancel = () => animation.cancel();
    reduce.addEventListener("change", cancel);
    return () => {
      reduce.removeEventListener("change", cancel);
      cancel();
    };
  }, [root, id, position, revealed, effect, next, duration, advance]);
}
