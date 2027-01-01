import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { IconEdit, IconTrash } from "./Icons.tsx";
import styles from "./VideoEmbedView.module.css";
import VideoFrame from "./VideoFrame.tsx";

/** A video while the card is written: the panel as studied, with two corner buttons to change
 *  its link or title and to remove it. */
export default function VideoEmbedView({
  node,
  editor,
  getPos,
  deleteNode,
  selected,
  extension,
}: ReactNodeViewProps) {
  const { src, title } = node.attrs as { src: string; title?: string };
  return (
    <NodeViewWrapper
      className={styles.root}
      data-selected={selected || undefined}
      contentEditable={false}
    >
      <VideoFrame src={src} title={title} key={src} />
      {editor.isEditable && (
        <span className={styles.tools}>
          <button
            type="button"
            aria-label="Edit video"
            title="Edit"
            onClick={() => extension.options.edit?.({ src, title, pos: getPos() })}
          >
            <IconEdit size={16} />
          </button>
          <button
            type="button"
            aria-label="Remove video"
            title="Remove"
            onClick={() => {
              deleteNode();
              queueMicrotask(() => !editor.isDestroyed && editor.commands.focus());
            }}
          >
            <IconTrash size={16} />
          </button>
        </span>
      )}
    </NodeViewWrapper>
  );
}
