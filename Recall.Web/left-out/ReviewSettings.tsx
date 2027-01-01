import type { ReviewSetting } from "./components/ReviewBox.tsx";

type Props = { more?: ReviewSetting[]; extra?: ReviewSetting[]; [other: string]: unknown };

/** The studio's review box: accounts to switch between, other designs, a reset of the samples. */
export default function ReviewSettings(_: Props) {
  return null;
}
