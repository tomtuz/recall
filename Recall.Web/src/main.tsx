import "./faultStart.ts";
import "./accountData.ts"; // before the rest: it gives the page this account's looks before anything reads them
import { StrictMode, useRef } from "react";
import { createRoot } from "react-dom/client";
import { accountLink } from "./accountLink.ts";
import { preloadOpening } from "./lazyScreens.ts";
import RecallPage from "./RecallPage.tsx";
import { useSessionState } from "./sessionEnded.ts";
import useEdgeColor from "./useEdgeColor.ts";
import useSigningIn from "./useSigningIn.ts";
import "./host.css";

const PATIENCE_MS = 300;

/** The page's text fonts, so its first line already has its final letters; a slow one is not
 *  waited for. */
const fonts = () =>
  Promise.race([
    Promise.allSettled(
      [...document.fonts]
        .filter((face) => face.style === "normal" && /^U\+0+(-|,|$)/i.test(face.unicodeRange))
        .slice(0, 6)
        .map((face) => face.load()),
    ),
    new Promise((ready) => {
      setTimeout(ready, PATIENCE_MS);
    }),
  ]);

function Host() {
  const frame = useRef<HTMLDivElement>(null);
  useEdgeColor(frame);
  const session = useSessionState();
  useSigningIn(!!session && session !== "blocked");
  if (session === "blocked")
    return (
      <p role="alert">
        Recall needs browser storage to switch accounts safely. Allow storage or free space, then
        reload.
      </p>
    );
  return (
    <div ref={frame} className="siteframe" data-site="recall" inert={!!session}>
      <RecallPage />
    </div>
  );
}

async function start() {
  if (accountLink) {
    const { default: AccountPage } = await import("./AccountPage.tsx");
    createRoot(document.getElementById("root") as HTMLElement).render(
      <AccountPage link={accountLink} />,
    );
    return;
  }
  if (import.meta.env.DEV) {
    // a preview page that only some computers have; without its file this finds nothing
    const [own] = Object.values(
      import.meta.glob<{ openBoxesPreview(): Promise<boolean> }>("./private/boxesPreview.ts"),
    );
    if (own && (await (await own()).openBoxesPreview())) return;
  }
  await Promise.all([preloadOpening().catch(() => {}), fonts()]);
  createRoot(document.getElementById("root") as HTMLElement).render(
    <StrictMode>
      <Host />
    </StrictMode>,
  );
}

void start();
