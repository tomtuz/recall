import { useEffect, useRef, useState } from "react";
import atRest from "../atRest.ts";
import { resolveMedia } from "../media.ts";
import type { LoadScene, Player, Scene } from "../moving.ts";
import { IconPause, IconPlay } from "./Icons.tsx";
import styles from "./MovingPicture.module.css";

type MovingPictureProps = { src: string; alt?: string; load: LoadScene };

/** A picture in a studied card that moves by itself, with one thing to drag. Its still stands under
 *  it until the card has come to rest and the scene is ready, and stays where a browser cannot draw
 *  it. Off the screen it rests; in a card that waits or only measures it is never built. */
export default function MovingPicture({ src, alt = "", load }: MovingPictureProps) {
  const still = resolveMedia(src);
  const stage = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLInputElement>(null);
  const value = useRef<HTMLOutputElement>(null);
  const player = useRef<Player | null>(null);
  // `first` is written once: after that the player writes the value past React, sixty times a second
  const [shown, setShown] = useState<{ control: Scene["control"]; first: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [moves, setMoves] = useState(false);

  useEffect(() => {
    let gone = false;
    let mine: Player | null = null;
    const start = async () => {
      const { scene: next, play } = await load();
      if (gone || !stage.current) return;
      const show = (now: number) => {
        if (bar.current) bar.current.value = String(now);
        const words = value.current?.firstChild as Text | null; // the word itself: see say() in play.js
        if (words) words.data = String(next.control.show(now));
      };
      mine = play(stage.current, next, { onValue: show });
      player.current = mine;
      await mine.ready;
      if (gone) return;
      if (!mine.paused) mine.again();
      const { control, still: rest } = next;
      setShown({ control, first: control.auto(mine.paused ? rest : 0) });
      setMoves(!mine.paused);
      setReady(true);
    };
    // the still stays where it fails
    const wait = atRest(stage.current, () => start().catch(() => mine?.stop()));
    return () => {
      wait();
      gone = true;
      mine?.stop();
      player.current = null;
      setReady(false);
    };
  }, [load]);

  const toggle = () => {
    player.current?.toggle();
    setMoves(!player.current?.paused);
  };
  const drag = (to: number) => {
    player.current?.set(to);
    setMoves(false);
  };

  return (
    <span className={styles.moving} data-moving={src} data-ready={ready || undefined}>
      <span className={styles.frame}>
        {still && <img className={styles.still} src={still} alt={ready ? "" : alt} />}
        <span className={styles.stage} ref={stage} />
      </span>
      <span className={styles.controls} inert={!ready}>
        <button
          type="button"
          className={styles.play}
          data-stands={!moves || undefined}
          aria-label={moves ? "Pause the picture" : "Play the picture"}
          onClick={toggle}
        >
          {moves ? <IconPause size={18} /> : <IconPlay size={18} />}
        </button>
        <label className={styles.drag}>
          <span className={styles.name}>{shown?.control.label}</span>
          <output ref={value} className={styles.value}>
            {shown?.control.show(shown.first)}
          </output>
          {shown && (
            <input
              ref={bar}
              type="range"
              min={shown.control.min}
              max={shown.control.max}
              step={shown.control.step}
              defaultValue={shown.first}
              onInput={(event) => drag(Number(event.currentTarget.value))}
              onPointerUp={(event) => event.currentTarget.blur()} // the rating keys work again
            />
          )}
        </label>
      </span>
    </span>
  );
}
