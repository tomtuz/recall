// What the app says otherwise than the design, applied to the text while Vite reads it: design/ stays
// an exact copy. Every edit must find its text exactly once, or the build and the tests stop: then
// the design has changed there, and the edit has to be looked at again.
import path from "node:path";

const DESIGN = "design/projects/recall/src/";
const WHEN = 'import { WhenSignUpOpen } from "../WhenSignUpOpen.tsx";\n';
const SIGN_UP = `import { useSignUpOpen } from "../signUp.ts";\n${WHEN}`;

/** file: [[found, put in its place]…]; a found pair [from, to] cuts up to `to`. */
export const EDITS = {
  // A delayed write or cleanup cannot touch slots that another tab switched.
  "persist.ts": [
    [
      'import { inThemeFrame } from "./themeFrame.ts";\n',
      'import { canWriteDraft } from "./accountData.ts";\nimport { inThemeFrame } from "./themeFrame.ts";\n',
    ],
    [
      "export function writeRaw(name: string, raw: string | null): boolean {\n",
      "export function writeRaw(name: string, raw: string | null): boolean {\n  if (!canWriteDraft()) return false;\n",
    ],
    [
      "export function remember(name: string, value: unknown): boolean {\n",
      "export function remember(name: string, value: unknown): boolean {\n  if (!canWriteDraft()) return false;\n",
    ],
  ],
  // --- the server has no AI ---
  "screens/CourseScreen.tsx": [
    [
      `          {manage && (
            <Button
              variant="ghost"
              icon={<IconSparkle />}
              aria-haspopup="dialog"
              onClick={() => app.openAi(course)}
            >
              Ask AI
            </Button>
          )}
`,
      "",
    ],
  ],
  "components/DeckFacts.tsx": [
    [
      `  {
    label: "Add cards with AI",
    deckGroup: "ai" as const,
    icon: <IconSparkle />,
    haspopup: "dialog" as const,
    onSelect: actions.onAi,
  },
`,
      "",
    ],
  ],
  "components/DeckBar.tsx": [
    ['.filter(\n    (item) => item.deckGroup !== "ai",\n  )', ""],
    ['  const ai = menu.find((item) => item.deckGroup === "ai");\n', ""],
    ["          ...(ai ? [ai] : []),\n", ""],
  ],
  "tips.ts": [
    [
      `    askAi(
      app,
      course,
      "Shall we write some cards together? Tell me the topic, and you choose which to keep.",
    ),
`,
      "",
    ],
    ['          askAi(app, deck, "Stuck? Name the topic and I draft cards for you."),\n', ""],
    // biome-ignore lint/suspicious/noTemplateCurlyInString: it is the design's text
    [" askAi(app, deck, `Shall I draft new cards for ${deck.title}?`),", ""],
  ],

  "lazyScreens.ts": [
    ['export const AiPanel = onDemand(() => import("./components/AiPanel.tsx"));\n', ""],
  ],
  "themes/useLibrary.ts": [
    ["      onAi: () => app.openAi(open),\n", ""],
    ["  const sample = useLayouts()?.sample;\n", ""],
    ['sample ? app.toast("Choose Library in the playground to close the deck.") : ', ""],
  ],
  "themes/useCardEditor.ts": [
    ["  const sample = useLayouts()?.sample;\n", ""],
    ['sample ? toast("Choose Open deck in the playground.") : ', ""],
    [
      '    if (sample) {\n      toast("Sample cards are not saved.");\n      return false;\n    }\n',
      "",
    ],
  ],

  // --- no samples ---
  "themes/ThemesPage.tsx": [
    ['app.toast("Sample data reset.", DONE);', ""],
    // --- a session that ran out: the log-in window opens over the page ---
    [
      'import AppDialogs from "../AppDialogs.tsx";\n',
      'import AppDialogs from "../AppDialogs.tsx";\nimport { LoginAgain } from "../LoginAgain.tsx";\n',
    ],
    [
      "dialog={dialog} close={closeDialog ?? stay} />}\n",
      "dialog={dialog} close={closeDialog ?? stay} />}\n      {!preview && <LoginAgain app={app} />}\n",
    ],
  ],

  // --- sign-up only while the server allows it ---
  "AppDialogs.tsx": [
    ['import { AiPanel } from "./lazyScreens.ts";\n', ""],
    [
      '    case "ai":\n      return <AiPanel app={app} course={dialog.course} onClose={close} />;\n',
      "",
    ],
  ],
  "screens/AccountScreens.tsx": [["../components/AccountSecurity.tsx", "../Security.tsx"]],
  "components/ProfileDialog.tsx": [["./AccountSecurity.tsx", "../Security.tsx"]],
  // the sample's words stay out of the built files
  "components/AuthDialog.tsx": [
    ['demo ? "Demo only. Use a made-up password." : ', ""],
    ['demo ? "6-digit sample code" : ', ""],
  ],
  "components/AppBar.tsx": [
    ['import Avatar from "./Avatar.tsx";\n', `import Avatar from "./Avatar.tsx";\n${WHEN}`],
    [
      `              <span className={styles.signup}>
                <Button variant="strong" size="sm" aria-haspopup="dialog" onClick={onRegister}>
                  Sign up
                </Button>
              </span>
`,
      `              <WhenSignUpOpen>
                <span className={styles.signup}>
                  <Button variant="strong" size="sm" aria-haspopup="dialog" onClick={onRegister}>
                    Sign up
                  </Button>
                </span>
              </WhenSignUpOpen>
`,
    ],
  ],
  "components/GuestWelcome.tsx": [
    ['import Button from "./Button.tsx";\n', `import Button from "./Button.tsx";\n${SIGN_UP}`],
    [
      `useFrontAppearance()?.actions ?? "signup";`,
      `useFrontAppearance()?.actions ?? "signup";\n  const signUpOpen = useSignUpOpen();`,
    ],
    [
      `        <Button
          variant={actions === "signup" ? "strong" : secondary}
          size="lg"
          aria-haspopup="dialog"
          onClick={onSignUp}
        >
          Sign up
        </Button>
`,
      `        <WhenSignUpOpen>
          <Button
            variant={actions === "signup" ? "strong" : secondary}
            size="lg"
            aria-haspopup="dialog"
            onClick={onSignUp}
          >
            Sign up
          </Button>
        </WhenSignUpOpen>
`,
    ],
    [
      `variant={actions === "login" ? "strong" : secondary}`,
      `variant={actions === "login" || !signUpOpen ? "strong" : secondary}`,
    ],
  ],

  // --- no samples: these words belong to the design's try-out accounts ---
  "components/AccountSecurity.tsx": [
    [
      "Example devices. Signing out here only changes this preview.",
      "Log in to see your sessions.",
    ],
  ],
  "components/TwoFactorPanel.tsx": [
    ['demo ? "Enter a 6-digit sample code." : ', ""],
    [
      `demo
          ? "Demo only. Use a made-up code. This setting stays in this browser."
          : `,
      "",
    ],
    ['demo ? "Example only. Skip scanning." : ', ""],
    ['demo ? "Sample key" : ', ""],
    ['demo ? "Try a sample code" : ', ""],
  ],
};

/** The design's text of `file` (a path in its src folder) as the app reads it. */
export function adapted(file, text) {
  let next = text;
  for (const [found, put] of EDITS[file] ?? []) {
    const [from, to] = Array.isArray(found) ? found : [found];
    const start = next.indexOf(from);
    const once = start >= 0 && next.indexOf(from, start + 1) < 0;
    const end = to ? next.indexOf(to, start) : start + from.length;
    if (!once || end < 0)
      throw new Error(`tools/adapt.mjs: ${file} no longer says once: ${from.trim().slice(0, 90)}`);
    next = next.slice(0, start) + put + next.slice(end);
  }
  return next;
}

/** @returns {import("vite").Plugin} */
export const adapt = () => {
  const met = new Set();
  let whole = false;
  return {
    name: "recall-adapt",
    enforce: "pre",
    configResolved(config) {
      whole = config.command === "build" && !process.env.VITEST;
    },
    transform(code, id) {
      const at = id.split("?")[0].replaceAll("\\", "/").split(DESIGN)[1];
      if (!at || id.includes("?") || !Object.hasOwn(EDITS, at)) return null;
      met.add(path.posix.normalize(at));
      return { code: adapted(at, code), map: null };
    },
    buildEnd(error) {
      const unmet = Object.keys(EDITS).filter((file) => !met.has(file));
      if (whole && !error && unmet.length)
        throw new Error(`tools/adapt.mjs: not in the app any more: ${unmet.join(", ")}`);
    },
  };
};
