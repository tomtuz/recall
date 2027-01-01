import {
  Component,
  createElement,
  Fragment,
  type ReactNode,
  useMemo,
  useRef,
  useState,
} from "react";
import { imagesIn } from "../cardText.ts";
import { NotPlainMarkdown, readCard } from "../editor/reader.ts";
import { CodeBlock, Formula, ReadByEditor } from "../lazyCards.ts";
import { MissingPart } from "../onDemand.ts";
import ImageRow from "./ImageRow.tsx";
import ImageViewer, { ImageZoom } from "./ImageViewer.tsx";
import prose from "./RichProse.module.css";
import useHiddenEnds from "./useHiddenEnds.ts";
import VideoFrame from "./VideoFrame.tsx";

type MdMark = { type: string; attrs?: Record<string, unknown> };
type MdNode = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: MdMark[];
  content?: MdNode[];
};

// Studied text needs no editor: its Markdown is read into the editor's nodes (editor/reader.ts)
// and these are drawn as plain elements. null: only the editor's own reader knows this text.
const parsed = new Map<string, MdNode[] | null>();
const KEPT = 200;
function parse(value: string): MdNode[] | null {
  let nodes = parsed.get(value);
  if (nodes === undefined) {
    try {
      nodes = readCard(value) as MdNode[];
    } catch (error) {
      if (!(error instanceof NotPlainMarkdown)) throw error;
      nodes = null;
    }
    const [oldest] = parsed.keys();
    if (parsed.size >= KEPT) parsed.delete(oldest);
    parsed.set(value, nodes);
  }
  return nodes;
}

const MARKS = ["highlight", "cardSpan", "bold", "italic", "strike", "code"] as const;
const TAGS: Record<string, string> = {
  highlight: "mark",
  bold: "strong",
  italic: "em",
  strike: "s",
  code: "code",
};
const markAt = (node: MdNode, type: string) => node.marks?.find((m) => m.type === type);
const same = (a?: MdMark, b?: MdMark) =>
  Boolean(a) === Boolean(b) &&
  a?.attrs?.font === b?.attrs?.font &&
  a?.attrs?.size === b?.attrs?.size;

/** Words with their marks; neighbours that share a mark share one element, as in the editor. */
function inline(nodes: MdNode[] = [], depth = 0): ReactNode[] {
  if (depth === MARKS.length)
    return nodes.map((node, i) => {
      if (node.type === "text") return node.text;
      // biome-ignore lint/suspicious/noArrayIndexKey: parts of one fixed text, never reordered
      if (node.type === "hardBreak") return <br key={i} />;
      if (node.type === "inlineMath")
        // biome-ignore lint/suspicious/noArrayIndexKey: parts of one fixed text, never reordered
        return <Formula key={i} latex={String(node.attrs?.latex)} />;
      return null;
    });
  const type = MARKS[depth];
  const out: ReactNode[] = [];
  for (let i = 0; i < nodes.length; ) {
    const mark = markAt(nodes[i], type);
    let end = i + 1;
    while (end < nodes.length && same(mark, markAt(nodes[end], type))) end += 1;
    const inside = inline(nodes.slice(i, end), depth + 1);
    if (!mark) out.push(<Fragment key={i}>{inside}</Fragment>);
    else if (type === "cardSpan")
      out.push(
        <span
          key={i}
          data-font={(mark.attrs?.font as string) ?? undefined}
          data-size={(mark.attrs?.size as string) ?? undefined}
        >
          {inside}
        </span>,
      );
    else out.push(createElement(TAGS[type], { key: i }, inside));
    i = end;
  }
  return out;
}

const wordsOf = (node: MdNode) => (node.content ?? []).map((part) => part.text ?? "").join("");
const cells = (row: MdNode, tag: "th" | "td") =>
  (row.content ?? []).map((cell, i) =>
    createElement(
      tag,
      {
        key: i,
        scope: tag === "th" ? "col" : undefined,
        style: cell.attrs?.align ? { textAlign: cell.attrs.align } : undefined,
      },
      inline(cell.content?.[0]?.content),
    ),
  );

/** A table; one wider than its card scrolls sideways and fades at the end that hides columns. */
function Table({ head, rows }: { head: MdNode; rows: MdNode[] }) {
  const box = useRef<HTMLElement | null>(null);
  useHiddenEnds(box, rows.length);
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table scrolls sideways, also by keys
    <section ref={box} data-table="" tabIndex={0} aria-label="Table">
      <table>
        <thead>
          <tr>{cells(head, "th")}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: rows of one fixed table, never reordered
            <tr key={i}>{cells(row, "td")}</tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const BLOCKS: Record<string, (node: MdNode) => ReactNode> = {
  paragraph: (node) => <p>{node.content?.length ? inline(node.content) : <br />}</p>,
  heading: (node) => createElement(`h${node.attrs?.level}`, null, inline(node.content)),
  bulletList: (node) => <ul>{blocks(node.content)}</ul>,
  orderedList: (node) => (
    <ol start={(node.attrs?.start as number) ?? undefined}>{blocks(node.content)}</ol>
  ),
  listItem: (node) => <li>{blocks(node.content)}</li>,
  blockquote: (node) => <blockquote>{blocks(node.content)}</blockquote>,
  horizontalRule: () => <hr />,
  alignBlock: (node) => (
    <div
      data-align-block={node.attrs?.align as string}
      style={{ textAlign: node.attrs?.align as React.CSSProperties["textAlign"] }}
    >
      {blocks(node.content)}
    </div>
  ),
  blockMath: (node) => <Formula latex={String(node.attrs?.latex)} display />,
  codeBlock: (node) => (
    <CodeBlock language={node.attrs?.language as string | undefined} code={wordsOf(node)} />
  ),
  imageRow: (node) => <ImageRow {...node.attrs} />,
  videoEmbed: (node) => (
    <VideoFrame src={node.attrs?.src as string} title={node.attrs?.title as string} />
  ),
  table: ({ content: [head, ...rows] = [] }) => <Table head={head} rows={rows} />,
};
function blocks(nodes: MdNode[] = []): ReactNode[] {
  return nodes.map((node, i) => {
    const draw = BLOCKS[node.type ?? ""];
    // biome-ignore lint/suspicious/noArrayIndexKey: blocks of one fixed text, never reordered
    return draw ? <Fragment key={i}>{draw(node)}</Fragment> : null;
  });
}

type AsTypedProps = { value: string; children: ReactNode };
type AsTypedState = { failed?: boolean; missing?: MissingPart; value: string | null };

/** Text that cannot be read is shown as it was typed; it never takes the page down with it. */
class AsTyped extends Component<AsTypedProps, AsTypedState> {
  state: AsTypedState = { value: null };
  static getDerivedStateFromError(error: unknown): Partial<AsTypedState> {
    return error instanceof MissingPart ? { missing: error } : { failed: true };
  }
  static getDerivedStateFromProps({ value }: AsTypedProps, state: AsTypedState) {
    return state.failed && state.value === null
      ? { value }
      : state.failed && state.value !== value
        ? { failed: false, value: null }
        : null;
  }
  render() {
    if (this.state.missing) throw this.state.missing; // PartGuard asks for it again
    if (!this.state.failed) return this.props.children;
    return <p style={{ whiteSpace: "pre-wrap" }}>{this.props.value}</p>;
  }
}

function Words({ value }: { value: string }) {
  return useMemo(() => {
    const nodes = parse(value);
    return nodes ? blocks(nodes) : <ReadByEditor value={value} draw={blocks} />;
  }, [value]);
}

type PictureRef = { src: string; alt?: string };

/** Rich card text as it is studied; loaded only when a card uses more than plain words. */
export default function RichTextRendered({
  value,
  className = "",
}: {
  value: string;
  className?: string;
}) {
  const [zoomed, setZoomed] = useState<{ pictures: PictureRef[]; start: number } | null>(null);
  const zoom = useMemo(
    () => (picture: PictureRef) => {
      const pictures = imagesIn(value) as PictureRef[];
      const start = pictures.findIndex((p) => p.src === picture.src);
      setZoomed({ pictures: start < 0 ? [picture] : pictures, start: Math.max(0, start) });
    },
    [value],
  );
  return (
    <ImageZoom.Provider value={zoom}>
      <div className={`${prose.prose} ${className}`.trim()} data-rich="">
        <AsTyped value={value}>
          <Words value={value} />
        </AsTyped>
      </div>
      {zoomed && <ImageViewer {...zoomed} onClose={() => setZoomed(null)} />}
    </ImageZoom.Provider>
  );
}
