import { type ReactNode, useMemo } from "react";
import { cardMarkdown } from "../richSchema.ts";

type ReadByEditorProps = {
  value: string;
  draw: (nodes: ReturnType<ReturnType<typeof cardMarkdown>["parse"]>["content"]) => ReactNode;
};

let reader: ReturnType<typeof cardMarkdown> | null = null;

/** The few texts the study card's own reader leaves out (HTML pasted into a card). */
export default function ReadByEditor({ value, draw }: ReadByEditorProps) {
  return useMemo(() => {
    reader ??= cardMarkdown();
    return draw(reader.parse(value).content ?? []);
  }, [value, draw]);
}
