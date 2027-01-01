import { useCallback, useRef, useState } from "react";
import styles from "./CuriosityDeck.module.css";
import { CURIOSITIES } from "./curiosities.tsx";

type CuriosityDeckProps = {
  /** the card on top, with its answer shown (the gallery) */
  start?: number;
  revealed?: boolean;
};

/** Five real cards to try before signing up: a name over the deck picks one, a click on the card
 *  shows its answer with a drawing, and dotted words explain themselves. */
export default function CuriosityDeck({ start = 0, revealed = false }: CuriosityDeckProps) {
  const [at, setAt] = useState(start);
  const [open, setOpen] = useState(revealed);
  const moveFocus = useRef(false);
  const focusCard = useCallback((target: HTMLElement | null) => {
    if (!target || !moveFocus.current) return;
    moveFocus.current = false;
    target.focus({ preventScroll: true });
  }, []);
  function toggle() {
    moveFocus.current = true;
    setOpen(!open);
  }
  const card = CURIOSITIES[at];
  const show = (next: number) => {
    setAt(next);
    setOpen(false);
  };
  return (
    <section className={styles.deck} aria-label="Try a card">
      <div className={styles.names}>
        {CURIOSITIES.map(({ id, name }, i) => (
          <button key={id} type="button" aria-pressed={i === at} onClick={() => show(i)}>
            {name}
          </button>
        ))}
      </div>
      <article className={styles.card} data-open={open || undefined}>
        <span className={styles.back} aria-hidden="true" />
        <div key={card.id} className={styles.paper}>
          <p className={styles.field}>
            {card.field} · {at + 1} of {CURIOSITIES.length}
          </p>
          <div className={styles.body}>
            <h2 className={styles.question}>{card.question}</h2>
            <div className={styles.answer}>
              {open ? (
                <>
                  <div ref={focusCard} tabIndex={-1} className={styles.words}>
                    {card.answer}
                  </div>
                  {card.diagram && (
                    <figure className={styles.diagram}>
                      <img src={card.diagram.src} alt={card.diagram.alt} width="960" height="508" />
                      <figcaption>
                        <span>{card.diagram.left}</span>
                        <span>{card.diagram.right}</span>
                      </figcaption>
                    </figure>
                  )}
                </>
              ) : (
                <button
                  ref={focusCard}
                  type="button"
                  className={styles.cover}
                  aria-label="Reveal the answer"
                  onClick={toggle}
                >
                  <span className={styles.dots} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
          <footer className={styles.foot}>
            {open && (
              <button type="button" onClick={toggle}>
                Hide answer
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                moveFocus.current = true;
                show((at + 1) % CURIOSITIES.length);
              }}
            >
              Next card →
            </button>
          </footer>
        </div>
      </article>
    </section>
  );
}
