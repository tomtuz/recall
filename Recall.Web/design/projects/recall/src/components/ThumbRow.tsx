import { createContext, type ReactNode, useContext, useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import useTabs from "../useTabs.ts";
import styles from "./ThumbRow.module.css";

/** The place for the tools of a page drawn beside the open one, which has a row of its own. */
export const ThumbSlot = createContext<Element | null | undefined>(undefined);

type ThumbRowProps = {
  className?: string;
  preview?: boolean;
  children?: ReactNode;
};

/** A page's tools: in the page where it is drawn, and on a phone one line on top of the bottom
 *  tabs (TabBar), where the thumb is and the list scrolls clear of it. className: its look in the
 *  page. preview: a phone's line, in place (the gallery). */
export default function ThumbRow({ className = "", preview = false, children }: ThumbRowProps) {
  const tabs = useTabs();
  const own = useContext(ThumbSlot);
  const [open, setOpen] = useState<Element | null>(null);
  const slot = own === undefined ? open : tabs && !preview ? own : null;
  useLayoutEffect(() => {
    setOpen(tabs && !preview ? document.querySelector("[data-thumb-slot]") : null);
  }, [tabs, preview]);
  if (slot) {
    return createPortal(
      <section className={`${className} ${styles.row}`} aria-label="Page tools">
        {children}
      </section>,
      slot,
    );
  }
  if (preview) {
    return <div className={`${className} ${styles.row}`}>{children}</div>;
  }
  return <div className={className}>{children}</div>;
}
