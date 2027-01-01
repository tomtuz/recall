/** What sends a fault report: the names are those of the fault recorder. The app gives
 *  one (`app.reports`); samples have none and show none of this, the catalog uses the stand-in below. */
export type Preview = {
  /** exactly the text that would be sent */
  body: string;
  /** sends that text, once */
  send: () => Promise<unknown>;
};
export type Reports = {
  /** "Share diagnostics" on and off; a report can be sent either way */
  enable: () => Promise<unknown>;
  disable: () => void;
  /** asked for during a tap; undefined: there is nothing to send */
  preview: (sentence: string) => Promise<Preview | undefined>;
};

/** `sharing`: the choice kept with the account; null while nobody is logged in: then there is none to make. */
export type AppReports = Reports & { sharing: boolean | null };

export const SENTENCE_MOST = 300;

type Step = string | [method: string, route: string, status: number];
/** What the recorder writes. */
type Sent = {
  release: string;
  kind: string;
  name: string;
  message: string;
  stack: [file: number, line: number, column: number][];
  status: number;
  page: string;
  phone: boolean;
  dark: boolean;
  steps: Step[];
  extra: {
    width: number;
    height: number;
    dpr: number;
    touch: number;
    model: string;
    online: boolean;
    installed: boolean;
    note: string;
  };
  diagnostics?: unknown;
};

const KINDS: Record<string, string> = {
  image: "A picture did not load",
  request: "A request to the server failed",
  manual: "Nothing failed by itself",
};
const did = (step: Step) =>
  typeof step === "string"
    ? step.replace("-", " ")
    : `asked the server for ${step[1]} (${step[2]})`;

/** The same report in plain rows; none when it is not written as expected: then only its text shows. */
export function factsOf(body: string): [what: string, words: string][] {
  try {
    const { extra, ...sent }: Sent = JSON.parse(body);
    const [at] = sent.stack;
    const failed = KINDS[sent.kind] ?? [sent.name, sent.message].filter(Boolean).join(": ");
    const device = [
      extra.model || (sent.phone ? "Phone" : "Computer"),
      extra.touch > 0 && "touch",
      extra.online ? "online" : "offline",
      extra.installed && "installed as an app",
    ];
    return [
      ["Your words", extra.note || "None"],
      ["What failed", sent.status ? `${failed} (${sent.status})` : failed],
      ["Where", at ? `Program file ${at[0]}, line ${at[1]}` : "Not known"],
      ["Page", sent.page],
      ["Screen", `${extra.width} × ${extra.height}, sharpness ${extra.dpr}`],
      ["Theme", sent.dark ? "Dark" : "Light"],
      ["Device", device.filter(Boolean).join(", ")],
      ["Version", sent.release],
      ["Last actions", sent.steps.map(did).join(", ") || "None"],
      ...(sent.diagnostics
        ? ([["Diagnostics", "Device details and up to 30 seconds of taps and scrolling"]] as [
            string,
            string,
          ][])
        : []),
    ];
  } catch {
    return [];
  }
}

/** Sends nothing: a made-up report for the catalog and its pictures. */
const example: Sent = {
  release: "example",
  kind: "error",
  name: "TypeError",
  message: "Cannot read properties of undefined",
  stack: [[3, 120, 14]],
  status: 0,
  page: "study",
  phone: true,
  dark: true,
  steps: ["study-start", "show-answer", "rate", ["POST", "cards", 200], "swipe-card"],
  extra: {
    width: 384,
    height: 853,
    dpr: 2.8,
    touch: 5,
    model: "",
    online: true,
    installed: false,
    note: "",
  },
};
export const standIn: Reports = {
  enable: async () => {},
  disable: () => {},
  preview: async (note) => ({
    body: JSON.stringify({ ...example, extra: { ...example.extra, note } }),
    send: async () => {},
  }),
};
