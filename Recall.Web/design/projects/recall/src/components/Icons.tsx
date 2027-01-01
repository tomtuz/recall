import type { ReactNode, SVGProps } from "react";

export type IconProps = Omit<SVGProps<SVGSVGElement>, "title"> & {
  size?: number | string;
  title?: string;
};

type SvgProps = IconProps & {
  wash: string | null;
  line: string | null;
  children?: ReactNode;
};

// Recall's own icons, drawn as small book ornaments: a fine ink line (1.5 on a 24 grid) over a soft
// wash of the same colour, with bands, sprigs and points taken from the bindings. Decorative by
// default (the control carries the name); `title` makes one speak.
function Svg({ size = 20, wash, line, children, title, ...rest }: SvgProps) {
  return (
    // biome-ignore lint/a11y/noSvgWithoutTitle: Standalone icons receive a real title; otherwise the SVG is explicitly hidden as decorative.
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : "true"}
      role={title ? "img" : undefined}
      focusable="false"
      {...rest}
    >
      {title && <title>{title}</title>}
      {wash && <path d={wash} fill="currentColor" fillOpacity="0.2" stroke="none" />}
      {line && <path d={line} />}
      {children}
    </svg>
  );
}

const dot = (cx: number, cy: number, r = 1) => (
  <circle key={`${cx} ${cy}`} cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />
);
/** wash: the tinted shape · line: the drawing · extra: dots and other solid touches */
const icon =
  (wash: string | null, line: string | null, extra: ReactNode = null) =>
  (props: IconProps) => (
    <Svg wash={wash} line={line} {...props}>
      {extra}
    </Svg>
  );

/** An arrow fills only part of its square: the marker lets a button take off the empty side. */
const chevron = (way: "side" | "down", line: string) => (props: IconProps) => (
  <Svg wash={null} line={line} data-chevron={way} {...props} />
);

// signs: line only, so they stay sharp at any size
export const IconPlus = icon(null, "M12 5v14M5 12h14");
export const IconMinus = icon(null, "M5 12h14");
export const IconClose = icon(null, "M6.5 6.5l11 11M17.5 6.5l-11 11");
export const IconChevronRight = chevron("side", "m9.5 6.5 5.5 5.5-5.5 5.5");
export const IconChevronLeft = chevron("side", "M14.5 6.5 9 12l5.5 5.5");
export const IconChevronDown = chevron("down", "m6.5 9.5 5.5 5.5 5.5-5.5");
export const IconArrowRight = icon(null, "M4.5 12h15M14 6.5l5.5 5.5-5.5 5.5");
export const IconArrowUp = icon(null, "M12 19.5v-15M6.5 10 12 4.5 17.5 10");
export const IconArrowDown = icon(null, "M12 4.5v15M6.5 14 12 19.5 17.5 14");
export const IconGrip = icon(null, null, [
  dot(9, 6, 1.3),
  dot(15, 6, 1.3),
  dot(9, 12, 1.3),
  dot(15, 12, 1.3),
  dot(9, 18, 1.3),
  dot(15, 18, 1.3),
]);
export const IconCheck = icon(null, "m5 12.8 4.4 4.4L19 7");
export const IconMenu = icon(null, "M4 7h16M4 12h16M4 17h10");
export const IconMore = icon(null, null, [dot(5.5, 12, 1.4), dot(12, 12, 1.4), dot(18.5, 12, 1.4)]);

// the pages
export const IconToday = icon(
  "M6.5 17a5.5 5.5 0 0 1 11 0Z",
  "M2.5 17h19M6.5 17a5.5 5.5 0 0 1 11 0M12 5v3M4.9 8.9 7 10.9M19.1 8.9 17 10.9M2.8 13.6l1.6.4M21.2 13.6l-1.6.4M7 20.3h10",
);
export const IconLibrary = icon(
  "M3.5 5h4v15h-4zM7.5 7.5h4V20h-4z",
  "M3.5 5h4v15h-4zM7.5 7.5h4V20h-4zM13.2 7.1l3.7-1 3.6 13-3.7 1zM3.5 8.2h4M3.5 16.8h4M7.5 10.5h4M7.5 17h4M14 10l3.7-1M16 17.2l3.7-1",
);
export const IconStudy = icon(
  "M9.6 5.4 18.8 4a1.5 1.5 0 0 1 1.7 1.3l1.6 11a1.5 1.5 0 0 1-1.3 1.7l-4 .6-1.9-10.8-5.2.9Z",
  "M3.1 8.9 12 7.3a1.5 1.5 0 0 1 1.7 1.2l1.8 10a1.5 1.5 0 0 1-1.2 1.7l-8.9 1.6a1.5 1.5 0 0 1-1.7-1.2l-1.8-10a1.5 1.5 0 0 1 1.2-1.7ZM10 4.6l8.8-1.2a1.5 1.5 0 0 1 1.7 1.3l1.5 11a1.5 1.5 0 0 1-1.3 1.7l-1.9.3M5.6 12.6l5.2-.9M6.2 15.8l3.4-.6",
);
export const IconStats = icon(
  "M4 13h4v7H4zM10 5h4v15h-4zM16 9.5h4V20h-4z",
  "M2.5 20h19M4 13h4v7M4 13v7M10 5h4v15M10 5v15M16 9.5h4V20M16 9.5V20",
);
export const IconCards = icon(
  "M3.5 8h13v12.5h-13z",
  "M5 8h10a1.5 1.5 0 0 1 1.5 1.5V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V9.5A1.5 1.5 0 0 1 5 8ZM7 5.5h10.5A1.5 1.5 0 0 1 19 7v10M9.5 3H20a1.5 1.5 0 0 1 1.5 1.5V14.5M7 12.5h6M7 16h3.5",
);
export const IconUser = icon(
  "M4.5 20.5a7.5 7.5 0 0 1 15 0Z",
  "M12 12.2a4.1 4.1 0 1 0 0-8.2 4.1 4.1 0 0 0 0 8.2ZM4.5 20.5a7.5 7.5 0 0 1 15 0ZM9.5 14.4l2.5 2.8 2.5-2.8",
);
export const IconLogout = icon(
  "M12.5 3.5h7v17h-7z",
  "M12.5 7V3.5h7v17h-7V17M15.8 12H4.2M8 8l-4 4 4 4",
);

// what you do with a course, a deck or a card
export const IconEdit = icon(
  "M8.5 14.7C9 9 13 4.5 20.3 3.2c-.2 6.4-3.6 11.6-9.8 13Z",
  "M8.5 15.5C8.2 9.3 12.6 4.4 20.3 3.2c-.1 7-4.4 12.6-11.8 12.3ZM16 7.6C12 10.4 8 14.6 4.5 20.5M12.7 10.3l.1 3.2M12 20.5h7.5",
);
export const IconTrash = icon(
  "M6 8h12l-1 12.5H7Z",
  "M4 8h16M6 8l1 12.5h10L18 8M9 8c0-3 1-4.5 3-4.5s3 1.5 3 4.5M10 11.5l.4 5.5M14 11.5l-.4 5.5",
);
export const IconSearch = icon(
  "M10.5 4.2a6.3 6.3 0 1 0 0 12.6 6.3 6.3 0 0 0 0-12.6Z",
  "M10.5 4.2a6.3 6.3 0 1 0 0 12.6 6.3 6.3 0 0 0 0-12.6ZM15.2 15.2l5 5M7.3 10.2a3.3 3.3 0 0 1 2.9-2.9",
);
export const IconPlay = icon("M8 5.2v13.6L18.8 12Z", "M8 5.2v13.6L18.8 12Z");
export const IconPause = icon(
  "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
  "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
);
export const IconUpload = icon(
  "M4.5 15h15v5h-15z",
  "M12 15.5V4M7.8 8 12 3.8 16.2 8M4.5 14v6h15v-6M8 17.5h8",
);
export const IconDownload = icon(
  "M4.5 15h15v5h-15z",
  "M12 3.8v11M7.8 10.8 12 15l4.2-4.2M4.5 14v6h15v-6",
);
export const IconCopy = icon(
  "M9 9h11.5v11.5H9z",
  "M9 9h11.5v11.5H9zM5.8 15H3.5V3.5H15v2.3M12 13h5.5M12 16.5h3.5",
);
export const IconCopyCourse = icon(
  "M5 4h11v13H5z",
  "M16 10V4H6.5A1.5 1.5 0 0 0 5 5.5v13A1.5 1.5 0 0 1 6.5 17H12M5 18.5A1.5 1.5 0 0 0 6.5 20H12M8 4v13M17.5 14v6M14.5 17h6",
);
export const IconPaste = icon(
  "M5.5 5h13v15.5h-13z",
  "M9 5H5.5v15.5h13V5H15M9 3.5h6v3H9zM9 11h6M9 14h6M9 17h3",
);
export const IconRotate = icon(null, "M4.6 13.5a7.5 7.5 0 1 0 1.8-6.4L4 9.4M4 4.8v4.6h4.6");
export const IconMic = icon(
  "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3Z",
  "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM5.8 11a6.2 6.2 0 0 0 12.4 0M12 17.2v3.3M8.5 20.5h7M9 8h6",
);
// a filled star: its points stay clear at the size of a letter
export const IconStar = icon(
  null,
  null,
  <path
    d="M12 2.4L14.9 8.4L21.5 9.3L16.8 13.9L17.9 20.5L12 17.4L6.1 20.5L7.2 13.9L2.5 9.3L9.1 8.4Z"
    fill="currentColor"
  />,
);
// an olive sprig with a spark: made for you
export const IconSparkle = icon(
  "M10 5c.7 4.3 2.7 6.3 7 7-4.3.7-6.3 2.7-7 7-.7-4.3-2.7-6.3-7-7 4.3-.7 6.3-2.7 7-7Z",
  "M10 5c.7 4.3 2.7 6.3 7 7-4.3.7-6.3 2.7-7 7-.7-4.3-2.7-6.3-7-7 4.3-.7 6.3-2.7 7-7ZM18.5 3v4M16.5 5h4M18.5 17.5v3M17 19h3",
);

// states
export const IconShield = icon(
  "M12 3 4.8 5.6v5.6c0 4.5 3 7.9 7.2 9.3 4.2-1.4 7.2-4.8 7.2-9.3V5.6Z",
  "M12 3 4.8 5.6v5.6c0 4.5 3 7.9 7.2 9.3 4.2-1.4 7.2-4.8 7.2-9.3V5.6ZM8.8 11.8l2.3 2.3 4.2-4.4",
);
export const IconLock = icon(
  "M5 10.5h14v10H5z",
  "M5 10.5h14v10H5zM8 10.5V7.5a4 4 0 0 1 8 0v3M12 15.8v1.7",
  dot(12, 14.8, 1.3),
);
export const IconGlobe = icon(
  "M12 3.5c4 3.6 4 13.4 0 17-4-3.6-4-13.4 0-17Z",
  "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM3.5 12h17M12 3.5c4 3.6 4 13.4 0 17-4-3.6-4-13.4 0-17Z",
);
export const IconEye = icon(
  "M12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z",
  "M2.5 12.5S6 6.5 12 6.5s9.5 6 9.5 6-3.5 5.5-9.5 5.5-9.5-5.5-9.5-5.5ZM12 9.2a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
  dot(12, 12.2, 1.1),
);
export const IconEyeOff = icon(
  null,
  "M2.5 9.5S6 15 12 15s9.5-5.5 9.5-5.5M12 15v3.2M7.3 14l-1.4 2.8M16.7 14l1.4 2.8M3.9 11.6 2.5 13.8M20.1 11.6l1.4 2.2",
);
export const IconInfo = icon(
  "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z",
  "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17ZM10.5 11H12v5.5M10.3 16.5h3.4",
  dot(12, 7.8, 1.1),
);
export const IconAlert = icon(
  "M12 3.8 2.8 20h18.4Z",
  "M12 3.8 2.8 20h18.4ZM12 10v4.5",
  dot(12, 17.1, 1),
);

// the look of the page
export const IconSun = icon(
  "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
  "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M5.5 18.5l1.6-1.6M16.9 7.1l1.6-1.6",
);
export const IconMoon = icon(
  "M19.8 14.3A8.3 8.3 0 1 1 9.7 4.2a6.8 6.8 0 0 0 10.1 10.1Z",
  "M19.8 14.3A8.3 8.3 0 1 1 9.7 4.2a6.8 6.8 0 0 0 10.1 10.1ZM17 4v3.4M15.3 5.7h3.4",
);
export const IconForest = icon(
  "M12 2.8c3.2 4.2 4.6 7.6 4.6 10.4 0 2.9-2 4.8-4.6 4.8s-4.6-1.9-4.6-4.8c0-2.8 1.4-6.2 4.6-10.4Z",
  "M12 2.8c3.2 4.2 4.6 7.6 4.6 10.4 0 2.9-2 4.8-4.6 4.8s-4.6-1.9-4.6-4.8c0-2.8 1.4-6.2 4.6-10.4ZM12 9v12M12 13l2-1.8M12 15.5l-2-1.8M8.5 21h7",
);
export const IconMonitor = icon("M3 4.5h18v11.5H3z", "M3 4.5h18v11.5H3zM12 16v4M8 20h8");
export const IconCog = icon(
  "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm0 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z",
  "M10.1 5.3 10.4 2.7h3.2l.3 2.6a7 7 0 0 1 1.6.6l1.9-1.6 2.3 2.3-1.6 1.9a7 7 0 0 1 .6 1.6l2.6.3v3.2l-2.6.3a7 7 0 0 1-.6 1.6l1.6 1.9-2.3 2.3-1.9-1.6a7 7 0 0 1-1.6.6l-.3 2.6h-3.2l-.3-2.6a7 7 0 0 1-1.6-.6l-1.9 1.6-2.3-2.3 1.6-1.9a7 7 0 0 1-.6-1.6l-2.6-.3v-3.2l2.6-.3a7 7 0 0 1 .6-1.6L4.3 6.6l2.3-2.3 1.9 1.6a7 7 0 0 1 1.6-.6ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z",
);
export const IconSliders = icon(
  "M16 5.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6ZM8.5 14.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6Z",
  "M4 7.5h9.7M18.3 7.5H20M4 16.5h2.2M10.8 16.5H20M16 5.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6ZM8.5 14.2a2.3 2.3 0 1 0 0 4.6 2.3 2.3 0 0 0 0-4.6Z",
);
export const IconExpand = icon(null, "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5");
export const IconShrink = icon(null, "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5");
export const IconFocus = icon(
  "M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z",
  "M4 8.5V4h4.5M15.5 4H20v4.5M20 15.5V20h-4.5M8.5 20H4v-4.5M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5Z",
);
export const IconKeyboard = icon(
  "M2.5 6.5h19v11.5h-19z",
  "M2.5 6.5h19v11.5h-19zM8 14.8h8",
  [6, 9, 12, 15, 18].map((x) => dot(x, 10.5, 0.9)),
);

// writing a card
export const IconBold = icon(
  null,
  null,
  <path
    d="M7.5 5h5.7a3.4 3.4 0 0 1 0 6.9H7.5ZM7.5 11.9h6.5a3.55 3.55 0 0 1 0 7.1H7.5ZM5.5 5h2M5.5 19h2"
    strokeWidth="2.1"
  />,
);
export const IconItalic = icon(null, "M10.5 5h7M6.5 19h7M14.3 5 9.7 19");
export const IconHighlight = icon(
  "M13.5 5 19 10.5 11.5 18H6v-5.5Z",
  "M13.5 5 19 10.5 11.5 18H6v-5.5ZM10.3 8.2l5.5 5.5M3.5 21h17",
);
export const IconCode = icon(null, "m8 7.5-4.5 4.5L8 16.5M16 7.5l4.5 4.5-4.5 4.5M13.5 5.5l-3 13");
export const IconCodeBlock = icon(
  "M3 4.5h18v4H3z",
  "M3 4.5h18v15H3zM3 8.5h18M9.5 11.5 7 14l2.5 2.5M14.5 11.5 17 14l-2.5 2.5",
);
export const IconFormula = icon(null, "M17.5 7.5V5H6.5l6 7-6 7h11v-2.5");
export const IconList = icon(null, "M9.5 6.5H20M9.5 12H20M9.5 17.5H20", [
  dot(4.8, 6.5, 1.3),
  dot(4.8, 12, 1.3),
  dot(4.8, 17.5, 1.3),
]);
/** a page with its picture: the roomy view, beside IconList for the short one */
export const IconShowcase = icon(
  "M4 5h7v14H4Z",
  "M4 5h7v14H4zM6.5 5v14M14.5 7H20M14.5 12H20M14.5 17H18",
);
export const IconListNumbered = icon(
  null,
  "M10.5 6.5H20M10.5 12H20M10.5 17.5H20M4 5.2l1.5-1v5M3.8 15.2a1.5 1.5 0 0 1 3 .2c0 1.4-3 2-3 3.9h3.2",
);
export const IconImage = icon(
  "M3 17.5 8.5 12l4 4 3-3 5.5 5.5V19.5H3Z",
  "M3 4.5h18v15H3zM3 17.5 8.5 12l4 4 3-3 5.5 5.5M15.5 7.3a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z",
);
/** a gilt seal on its ribbon: a course's icon */
export const IconSeal = icon(
  "M12 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12Z",
  "M12 3a6 6 0 1 1 0 12 6 6 0 0 1 0-12ZM8.6 14 7 21l5-2.6L17 21l-1.6-7M12 6.6v4.8M9.6 9h4.8",
);
export const IconAlignLeft = icon(
  "M3 6h9v12H3z",
  "M3 6h9v12H3zM15.5 7.5H21M15.5 12H21M15.5 16.5h3.5",
);
export const IconAlignCenter = icon("M7.5 7h9v10h-9z", "M7.5 7h9v10h-9zM3 3.8h18M3 20.2h18");
export const IconAlignRight = icon(
  "M12 6h9v12h-9z",
  "M12 6h9v12h-9zM3 7.5h5.5M3 12h5.5M5 16.5h3.5",
);
export const IconTextStyle = icon(
  null,
  "M3.5 19 8.5 5l5 14M5.3 14h6.4M2.5 19h2.5M12 19h2.5M15.5 19l2.8-7.5L21 19M16.3 16.8H20",
);
export const IconTextLeft = icon(null, "M4 6h16M4 10h10M4 14h16M4 18h8");
export const IconTextCenter = icon(null, "M4 6h16M7 10h10M4 14h16M8 18h8");
export const IconTextRight = icon(null, "M4 6h16M10 10h10M4 14h16M12 18h8");
export const IconTextJustify = icon(null, "M4 6h16M4 10h16M4 14h16M4 18h16");
export const IconDivider = icon(
  null,
  "M3 12h6M15 12h6M12 9.8l2.2 2.2-2.2 2.2L9.8 12ZM7 5.5h10M7 18.5h10",
);
export const IconTable = icon(
  "M3.5 5h17v4.7h-17z",
  "M3.5 5h17v14h-17zM3.5 9.7h17M3.5 14.3h17M9.2 9.7V19M14.8 9.7V19",
);
export const IconVideo = icon(
  "M10 8.8v6.4l5.2-3.2Z",
  "M3 5.5h18v13H3zM10 8.8v6.4l5.2-3.2ZM5.8 5.5v2M18.2 5.5v2M5.8 16.5v2M18.2 16.5v2",
);
export const IconQuote = icon(
  "M4 11h6v6H4zM14 11h6v6h-6z",
  "M10 11H4v6h6zM4 11c0-3 1.2-4.6 3.6-5M20 11h-6v6h6zM14 11c0-3 1.2-4.6 3.6-5",
);
export const IconUndo = icon(null, "M8.5 5 4 9.5 8.5 14M4 9.5h10.5a5 5 0 0 1 0 10H9");
export const IconRedo = icon(null, "M15.5 5 20 9.5 15.5 14M20 9.5H9.5a5 5 0 0 0 0 10H15");
/** letters over a wavy line: spelling */
export const IconSpelling = icon(
  null,
  "M4 14 8 4l4 10M5.4 10.7h5.2M15 4v10M15 10.8a2.7 3.2 0 1 1 0 .1M4 19.5q1.6-2 3.2 0t3.2 0 3.2 0 3.2 0 3.2 0",
);

export const IconRestart = icon(
  null,
  "M4.6 8a8.3 8.3 0 1 1-.7 6",
  <path d="M2 3v7l7-1z" fill="currentColor" stroke="none" />,
);
export const IconPencil = icon(
  null,
  null,
  <path
    d="M3 15.5 14.6 3.9l5.5 5.5L8.5 21 2 22zM16 2.5 17 1.5a2 2 0 0 1 2.9 0l2.6 2.6a2 2 0 0 1 0 2.9l-1 1z"
    fill="currentColor"
    stroke="none"
  />,
);
/** the same pencil, only its outline */
export const IconPencilLine = icon(
  null,
  "M4 20l1.1-4.4L16.2 4.5a2.3 2.3 0 0 1 3.3 3.3L8.4 18.9ZM13.9 6.8l3.3 3.3",
);
/** a small and a large letter: the size of the text */
export const IconTextSize = icon(
  null,
  "M2.5 18.5 5.8 10l3.3 8.5M3.6 15.7H8M11 18.5 16.2 5.5l5.3 13M12.9 14h6.7",
);
export const IconPalette = icon(
  null,
  "M12 2.5a9.5 9.5 0 0 0 0 19c2.4 0 3-1.6 2.1-3.1-1.2-2-.1-3.4 2-3.4H18c2.4 0 3.5-2.1 3.5-4A9.2 9.2 0 0 0 12 2.5Z",
  [dot(6.5, 13, 1.5), dot(8.5, 8, 1.5), dot(13.5, 7, 1.5), dot(17.5, 10, 1.5)],
);

export const ICONS = {
  IconRestart,
  IconPencil,
  IconPencilLine,
  IconTextSize,
  IconPalette,
  IconPlus,
  IconMinus,
  IconTable,
  IconVideo,
  IconQuote,
  IconUndo,
  IconRedo,
  IconSpelling,
  IconEdit,
  IconTrash,
  IconSearch,
  IconClose,
  IconChevronRight,
  IconChevronLeft,
  IconChevronDown,
  IconPlay,
  IconPause,
  IconLibrary,
  IconToday,
  IconStudy,
  IconStats,
  IconCards,
  IconUser,
  IconShield,
  IconLogout,
  IconSun,
  IconMoon,
  IconForest,
  IconUpload,
  IconDownload,
  IconMic,
  IconSparkle,
  IconStar,
  IconMonitor,
  IconMore,
  IconCheck,
  IconPaste,
  IconKeyboard,
  IconEye,
  IconEyeOff,
  IconCopy,
  IconLock,
  IconGlobe,
  IconArrowRight,
  IconArrowUp,
  IconArrowDown,
  IconGrip,
  IconRotate,
  IconInfo,
  IconAlert,
  IconFocus,
  IconSliders,
  IconCog,
  IconCopyCourse,
  IconBold,
  IconItalic,
  IconHighlight,
  IconCode,
  IconCodeBlock,
  IconFormula,
  IconList,
  IconShowcase,
  IconListNumbered,
  IconImage,
  IconAlignLeft,
  IconAlignCenter,
  IconAlignRight,
  IconTextStyle,
  IconTextLeft,
  IconTextCenter,
  IconTextRight,
  IconTextJustify,
  IconDivider,
  IconMenu,
  IconExpand,
  IconShrink,
};
