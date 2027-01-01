import katex from "katex";

export type FormulaPreviewResult =
  | { html: string; ok: true }
  | { html: string; ok: false; message: string };

export function renderFormulaPreview(latex: string, displayMode?: boolean): FormulaPreviewResult {
  if (!latex.trim()) return { html: "", ok: true };
  try {
    return {
      html: katex.renderToString(latex, { throwOnError: true, displayMode, trust: false }),
      ok: true,
    };
  } catch (error) {
    return {
      html: katex.renderToString(latex, { throwOnError: false, displayMode, trust: false }),
      ok: false,
      message: (error instanceof Error ? error.message : String(error)).replace(
        /^KaTeX parse error: /,
        "",
      ),
    };
  }
}
