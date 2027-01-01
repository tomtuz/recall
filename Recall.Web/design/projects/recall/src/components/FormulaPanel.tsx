import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import Button from "./Button.tsx";
import styles from "./FormulaPanel.module.css";
import { renderFormulaPreview } from "./formulaPreview.ts";
import Switch from "./Switch.tsx";

type Snippet = [string, string, string];
const SNIPPETS: Snippet[] = [
  ["x²", "^{2}", "Power"],
  ["x₁", "_{1}", "Subscript"],
  ["a⁄b", "\\frac{a}{b}", "Fraction"],
  ["√", "\\sqrt{x}", "Square root"],
  ["Σ", "\\sum_{i=1}^{n}", "Sum"],
  ["∫", "\\int_{a}^{b}", "Integral"],
  ["≤", "\\le", "Less or equal"],
  ["·", "\\cdot", "Times"],
  ["α", "\\alpha", "Alpha"],
  ["π", "\\pi", "Pi"],
  ["→", "\\to", "Arrow"],
  ["∞", "\\infty", "Infinity"],
];
const chunk = <T,>(list: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );

function isSymbol(text: string): boolean {
  const char = text.trim();
  return char.length === 1 && !/^[\p{L}\p{N}]/u.test(char) && /[\p{S}\p{P}\p{Co}]/u.test(char);
}

let glyphCtx: CanvasRenderingContext2D | null | undefined;
function glyphShift(el: HTMLElement): number {
  const char = el.textContent?.trim() ?? "";
  if (!isSymbol(char)) return 0;
  if (glyphCtx === undefined) glyphCtx = document.createElement("canvas").getContext("2d");
  if (!glyphCtx) return 0;
  const css = getComputedStyle(el);
  glyphCtx.font = [css.fontStyle, css.fontWeight, css.fontSize, css.fontFamily].join(" ");
  glyphCtx.fontStretch = css.fontStretch as CanvasFontStretch;
  glyphCtx.direction = css.direction as CanvasDirection;
  glyphCtx.textAlign = "left";
  const m = glyphCtx.measureText(char);
  if (
    !Number.isFinite(m.fontBoundingBoxAscent) ||
    !Number.isFinite(m.actualBoundingBoxAscent) ||
    m.actualBoundingBoxAscent + m.actualBoundingBoxDescent <= 0
  )
    return 0;
  const dy =
    (m.fontBoundingBoxAscent -
      m.fontBoundingBoxDescent -
      m.actualBoundingBoxAscent +
      m.actualBoundingBoxDescent) /
    2;
  return Math.abs(dy) < 0.05 ? 0 : Math.round(dy * 100) / 100;
}

function PreviewMarkup({ html, empty }: { html: string; empty: boolean }) {
  const attributes = {
    className: styles.preview,
    "data-empty": empty || undefined,
    "aria-hidden": "true" as const,
  };
  // biome-ignore lint/security/noDangerouslySetInnerHtml: Only trust-false KaTeX output or the literal placeholder reaches the preview sink; errors render as React text.
  return <div {...attributes} dangerouslySetInnerHTML={{ __html: html || "Preview" }} />;
}

type FormulaPanelProps = {
  initial?: string;
  display?: boolean;
  editing?: boolean;
  autoFocus?: boolean;
  onApply: (latex: string, display: boolean) => void;
  onCancel: () => void;
};

/** Writes one formula in LaTeX with a live preview. Buttons insert common pieces at the
 *  caret, so nobody needs to remember the syntax. Enter applies, Escape cancels (and only
 *  closes this panel, not a surrounding dialog). `autoFocus={false}` (the gallery) leaves the
 *  focus where it is. */
export default function FormulaPanel({
  initial = "",
  display: initialDisplay = false,
  editing = false,
  autoFocus = true,
  onApply,
  onCancel,
}: FormulaPanelProps) {
  const [latex, setLatex] = useState(initial);
  const [display, setDisplay] = useState(initialDisplay);
  const input = useRef<HTMLInputElement | null>(null);
  const snippets = useRef<HTMLFieldSetElement | null>(null);
  const id = useId();
  const preview = useMemo(() => renderFormulaPreview(latex, display), [latex, display]);

  useLayoutEffect(() => {
    const root = snippets.current;
    if (!root) return;
    const align = () => {
      for (const el of root.querySelectorAll<HTMLElement>("[data-glyph]")) {
        const dy = glyphShift(el);
        el.style.transform = dy ? `translateY(${-dy}px)` : "";
      }
    };
    align();
    let live = true;
    document.fonts?.ready.then(() => live && align());
    document.fonts?.addEventListener("loadingdone", align);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(align) : null;
    observer?.observe(root);
    return () => {
      live = false;
      document.fonts?.removeEventListener("loadingdone", align);
      observer?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!autoFocus) return;
    // it opens where the toolbar was used, so the page has no reason to move
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, [autoFocus]);

  const ready = Boolean(latex.trim()) && preview.ok; // a card never holds a formula that cannot be drawn

  function insert(snippet: string) {
    const el = input.current;
    const start = el?.selectionStart ?? latex.length;
    const end = el?.selectionEnd ?? latex.length;
    const next = latex.slice(0, start) + snippet + latex.slice(end);
    setLatex(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + snippet.length, start + snippet.length);
    });
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLFieldSetElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      if (ready) onApply(latex.trim(), display);
    }
  }

  return (
    <fieldset className={styles.panel} aria-labelledby={`${id}-label`} onKeyDown={onKeyDown}>
      <div className={styles.panelContent}>
        <label id={`${id}-label`} htmlFor={`${id}-input`} className={styles.label}>
          {editing ? "Edit formula" : "Formula"} <span className={styles.soft}>LaTeX</span>
        </label>
        <input
          ref={input}
          id={`${id}-input`}
          className={styles.input}
          aria-labelledby={`${id}-label`}
          value={latex}
          spellCheck={false}
          autoComplete="off"
          placeholder="e^{i\pi} + 1 = 0"
          aria-invalid={preview.ok ? undefined : "true"}
          aria-describedby={preview.ok ? undefined : `${id}-error`}
          onChange={(event) => setLatex(event.target.value)}
        />
        <fieldset ref={snippets} className={styles.snippets}>
          <legend className="sr-only">Insert a symbol</legend>
          {chunk(SNIPPETS, 6).map((half) => (
            <span key={half[0][1]} className={styles.half}>
              {chunk(half, 3).map((three) => (
                <span key={three[0][1]} className={styles.three}>
                  {three.map(([face, snippet, name]) => (
                    <button
                      key={snippet}
                      type="button"
                      className={styles.snippet}
                      aria-label={name}
                      title={snippet}
                      onClick={() => insert(snippet)}
                    >
                      <span className={styles.glyph} data-glyph={isSymbol(face) ? "" : undefined}>
                        {face}
                      </span>
                    </button>
                  ))}
                </span>
              ))}
            </span>
          ))}
        </fieldset>
        <PreviewMarkup html={preview.html} empty={!latex.trim()} />
        {preview.ok === false && (
          <p id={`${id}-error`} className={styles.error}>
            {preview.message}
          </p>
        )}
        <div className={styles.foot}>
          <Switch label="On its own line" checked={display} onChange={setDisplay} />
          <span className={styles.actions}>
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
            <Button
              variant="strong"
              disabled={!ready}
              onClick={() => onApply(latex.trim(), display)}
            >
              {editing ? "Update" : "Insert"}
            </Button>
          </span>
        </div>
      </div>
    </fieldset>
  );
}
