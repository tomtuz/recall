import katex from "katex";
import { createElement } from "react";
import "katex/dist/katex.min.css";
import { KATEX } from "../editor/rules.ts";

const KEPT = 400;
const formulas = new Map<string, string>();
function formula(latex: string, displayMode: boolean) {
  const key = `${displayMode}${latex}`;
  let html = formulas.get(key);
  if (html === undefined) {
    html = katex.renderToString(latex, { ...KATEX, displayMode });
    const [oldest] = formulas.keys();
    if (formulas.size >= KEPT) formulas.delete(oldest);
    formulas.set(key, html);
  }
  return html;
}
export default function Formula({ latex, display = false }: { latex: string; display?: boolean }) {
  const attributes = {
    className: "tiptap-mathematics-render",
    "data-type": display ? "block-math" : "inline-math",
  };
  const html = { __html: formula(latex, display) };
  return createElement(display ? "div" : "span", {
    ...attributes,
    dangerouslySetInnerHTML: html, // only KaTeX's own output, made with trust off
  });
}
