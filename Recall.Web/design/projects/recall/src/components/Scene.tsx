import { memo } from "react";
import styles from "./Scene.module.css";

/** The painting behind a page; decoration only, it never takes a click.
 *  art: harbour (the day's front page) · temples (day and night) · linen
 *  · land (Painted Books: along the foot) · sides (the same,
 *  open in the middle for a card). */
function SceneInner({ art }: { art?: string }) {
  return <div className={styles.scene} data-art={art} aria-hidden="true" />;
}

const Scene = memo(SceneInner);

export default Scene;
