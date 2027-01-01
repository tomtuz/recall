import { Component, type RefObject } from "react";
import styles from "./AnswerFold.module.css";

type AnswerFoldProps = {
  /** the part of the card that scrolls */
  box: RefObject<HTMLElement | null>;
  id?: string | number;
  revealed: boolean;
};
type Leaving = { copy: HTMLElement; into: HTMLElement; left: number; top: number };

/** Hides an answer the way it came, backwards. The card itself is turned at once; only a picture of
 *  the answer stays to fade, so a tap, a swipe or a second look never waits for it.
 *  A class: nothing else is told before the old answer goes. */
export default class AnswerFold extends Component<AnswerFoldProps> {
  stop: (() => void) | null = null;

  getSnapshotBeforeUpdate(was: AnswerFoldProps): Leaving | null {
    if (was.id !== this.props.id || was.revealed !== this.props.revealed) this.stop?.();
    if (!this.hides(was) || matchMedia("(prefers-reduced-motion: reduce)").matches) return null;
    const answer = this.props.box.current?.querySelector("[data-answer-start]")?.parentElement;
    if (!answer?.parentElement) return null;
    const { left, top } = answer.getBoundingClientRect();
    const copy = answer.cloneNode(true) as HTMLElement;
    copy.style.width = `${answer.offsetWidth}px`;
    return { copy, into: answer.parentElement, left, top };
  }

  componentDidUpdate(was: AnswerFoldProps, _: unknown, leaving: Leaving | null) {
    const box = this.props.box.current;
    if (!box || !this.hides(was)) return;
    box.scrollTop = 0; // the question from its beginning
    if (!leaving) return;
    const { copy, into, left, top } = leaving;
    for (const name of ["data-answer", "data-answer-start", "aria-live"]) {
      copy.removeAttribute(name);
      for (const part of copy.querySelectorAll(`[${name}]`)) part.removeAttribute(name);
    }
    copy.classList.add(styles.leaving);
    copy.ariaHidden = "true";
    copy.inert = true;
    const { style } = copy;
    style.left = style.top = "0";
    into.append(copy);
    // where it stood on the screen, and never longer than the card: it must not make it scroll
    const at = copy.getBoundingClientRect();
    style.left = `${left - at.left}px`;
    style.top = `${top - at.top}px`;
    style.maxHeight = `${Math.max(0, box.getBoundingClientRect().bottom - top)}px`;
    box.classList.add(styles.folding);
    const time = (name: string, usual: number) => {
      const given = Number.parseFloat(getComputedStyle(box).getPropertyValue(name));
      return Number.isNaN(given) ? usual : given;
    };
    const fade = time("--fade", 125);
    const all = Math.max(time("--answer-wait", 75) + fade, time("--lift", 175)) + 60;
    const going = copy.animate(
      [{ opacity: 1 }, { opacity: 0, offset: fade / all }, { opacity: 0 }],
      all,
    );
    this.stop = () => {
      this.stop = null;
      going.cancel();
      copy.remove();
      box.classList.remove(styles.folding);
    };
    going.onfinish = this.stop;
  }

  componentWillUnmount() {
    this.stop?.();
  }

  hides(was: AnswerFoldProps) {
    return was.id === this.props.id && was.revealed && !this.props.revealed;
  }

  render() {
    return null;
  }
}
