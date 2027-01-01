import type { ReactNode } from "react";
import { settingsPicture } from "../settingsPictures.ts";
import {
  GROUND_PAGES,
  GROUNDS,
  type Ground,
  type GroundPage,
  groundLabel,
  groundParts,
  originalLabel,
  sharedGround,
  toggleCut,
  usualLabel,
  usualWorn,
  wearBase,
} from "../themes/pageBackgrounds.ts";
import styles from "./BackgroundChoice.module.css";
import PictureChoice from "./PictureChoice.tsx";

type BackgroundChoiceProps = {
  design: string;
  page: GroundPage;
  /** what stands behind the page now ("default": its own, "": something not in the list) */
  value: string;
  onChange: (value: string) => void;
  /** the ones taken out of the list */
  off: string[];
  action?: ReactNode;
  /** given: every one is shown, and a click puts it in the list or takes it out */
  onOff?: (id: string) => void;
  /** more to do with the one shown, right under its name */
  children?: ReactNode;
};

/** What can stand behind a page, in three groups: a painting or a wall, and cut-outs on top of it,
 *  one for each place. The first row says which one is on and leads back to the default.
 *  Managing: which of them are offered. */
export default function BackgroundChoice({
  design,
  page,
  value,
  onChange,
  off,
  action,
  onOff,
  children,
}: BackgroundChoiceProps) {
  const { paintings, walls, cuts } = GROUNDS[design];
  const own = usualWorn(design, page);
  const label = usualLabel(design, page);
  const parts = groundParts(design, value === "default" ? own : value);
  // always offered: what is on the page, and its own, or there would be no way back
  const worn = [...(parts ? [parts.base, ...parts.cuts] : []), ...(label ? [] : [own])];
  const pictures = (list: Ground[], kind: string) =>
    list
      .filter(({ value: id }) => onOff || !off.includes(id) || worn.includes(id))
      .map((one) => ({
        ...one,
        src: settingsPicture(`${kind}-${one.value}`),
        badge: !onOff && one.value === own ? "Default" : undefined,
      }));
  // the photographs of a page's own show the original: a default set later shows its wall
  const photo = sharedGround(design, page)
    ? `ground-${groundParts(design, own)?.base}`
    : `usual-${design}-${page}`;
  const usual = label
    ? [{ value: "default", label, src: settingsPicture(photo), badge: "Default" }]
    : [];
  const groups = [
    { legend: "Paintings", options: pictures(paintings, "ground") },
    { legend: "Walls", options: pictures(walls, "ground") },
    {
      legend: "Put on top",
      label: `Put on top of the ${GROUND_PAGES[page]} background`,
      options: pictures(cuts, `cut-${design}`),
    },
  ];
  if (onOff)
    return groups
      .filter(({ options }) => options.length)
      .map(({ legend, label: spoken, options }) => (
        <PictureChoice
          key={legend}
          dim
          legend={legend}
          label={spoken}
          options={options}
          value={options.map((one) => one.value).filter((id) => !off.includes(id))}
          onChange={onOff}
        />
      ));
  const [first, second, top] = groups;
  const wear = (next: string) => onChange(next === own ? "default" : next);
  const choose = (id: string) => wear(wearBase(design, value, id));
  const isDefault = value === "default" || value === own;
  const base = (label && isDefault ? "default" : parts?.base) ?? "";
  const usualName = label ?? groundLabel(design, own) ?? originalLabel(design, page);
  return (
    <>
      <div className={styles.now}>
        <span role="status">
          <strong>
            Now: {isDefault ? usualName : (groundLabel(design, value) ?? "another picture")}
          </strong>
          <small>{isDefault ? "This is the default" : `Default: ${usualName}`}</small>
        </span>
        <button type="button" disabled={isDefault} onClick={() => onChange("default")}>
          Use default
        </button>
      </div>
      {children}
      <PictureChoice
        legend={`${GROUND_PAGES[page]} background`}
        action={action}
        name="recall-background"
        options={[...usual, ...first.options]}
        value={base}
        onChange={choose}
      />
      {second.options.length > 0 && (
        <PictureChoice {...second} name="recall-background" value={base} onChange={choose} />
      )}
      {top.options.length > 0 && (
        <PictureChoice
          {...top}
          value={parts?.cuts ?? []}
          onChange={(id) => wear(toggleCut(design, value === "default" ? own : value, id))}
        />
      )}
    </>
  );
}
