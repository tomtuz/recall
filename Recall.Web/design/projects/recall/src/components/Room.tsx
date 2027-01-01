import styles from "./Room.module.css";

type RoomProps = {
  room: string;
  /** reading: a page with words straight on the wall, which stands darker behind them. */
  shade?: "reading";
};

/** A dark wall behind a whole page, its header too, with branches in the corners and a stone stair
 *  at its foot. Decoration only. rooms: themes/rooms.ts. */
export default function Room({ room, shade = undefined }: RoomProps) {
  return (
    <div className={styles.room} data-wall={room} data-shade={shade} aria-hidden="true">
      <span className={styles.stairs} />
      <span className={styles.left} />
      <span className={styles.right} />
    </div>
  );
}
