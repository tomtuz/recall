import { useState } from "react";
import CardPreviewDialog from "./CardPreviewDialog.tsx";
import CardViewer from "./CardViewer.tsx";

type Viewer = React.ComponentProps<typeof CardViewer>;

type CardWindowsProps = Omit<Viewer, "index" | "onIndex" | "onPreview"> & {
  /** the card it opens with, and whether as it is studied */
  start: { index: number; preview?: boolean };
  topic: string;
};

/** The two windows over a list of cards: reading one, and seeing it as it is studied. They keep
 *  their own place, so going from card to card draws neither the page nor the window behind. */
export default function CardWindows({ start, topic, onClose, ...viewer }: CardWindowsProps) {
  const { cards } = viewer;
  const [index, setIndex] = useState(start.index);
  const [preview, setPreview] = useState<number | null>(start.preview ? start.index : null);
  const shown = preview === null ? undefined : cards[preview];
  return (
    <>
      {!start.preview && (
        <CardViewer
          {...viewer}
          index={index}
          onIndex={setIndex}
          onClose={onClose}
          onPreview={() => setPreview(index)}
        />
      )}
      {shown && (
        <CardPreviewDialog
          card={shown}
          cards={cards}
          topic={topic}
          index={preview ?? undefined}
          onClose={(last) => {
            if (start.preview) return onClose();
            setIndex(last);
            setPreview(null);
          }}
        />
      )}
    </>
  );
}
