// Unpacks the compressed Hunspell WASM engine and language dictionaries for the spell worker.
import { unlzma } from "./lzma.ts";

export async function unpack(packed: Blob): Promise<ArrayBuffer> {
  return unlzma(new Uint8Array(await packed.arrayBuffer())).buffer;
}

/** A line of the list starts with a sign for how many letters it shares with the line before. */
export function wordList(text: string): [aff: string, dic: string] {
  const end = text.indexOf("\0");
  let before = "";
  const lines = text
    .slice(end + 1)
    .split("\n")
    .map((line) => {
      before = before.slice(0, line.charCodeAt(0) - 48) + line.slice(1);
      return before;
    });
  return [text.slice(0, end), lines.join("\n")];
}
