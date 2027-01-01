// A video in a card is a link to YouTube or Vimeo, nothing else: the address is read into a
// checked id, and both the stored link and the player's address are built again from that id, so
// no text a card holds ever becomes an address by itself. Nothing is fetched until someone
// presses play (VideoFrame).
//   ::: video How HTTP works
//   https://youtu.be/dQw4w9WgXcQ?t=90
//   :::
import { Node } from "@tiptap/core";
import { VIDEO_EMBED } from "./rules.ts";
import { cleanTitle, readVideo, videoLink } from "./videoAddress.ts";

export { readVideo, videoLink };

export const VideoEmbed = Node.create({
  name: "videoEmbed",
  group: "block",
  atom: true,
  draggable: true,
  addAttributes() {
    return { src: { default: "" }, title: { default: "" } };
  },
  parseHTML() {
    return [
      {
        tag: "div[data-video]",
        getAttrs: (el: HTMLElement) => {
          const video = readVideo(el.dataset.video);
          return video && { src: videoLink(video), title: cleanTitle(el.dataset.title) };
        },
      },
    ];
  },
  renderHTML({ node }) {
    return ["div", { "data-video": node.attrs.src, "data-title": node.attrs.title }];
  },
  renderText: ({ node }) => node.attrs.src,
  ...VIDEO_EMBED,
  renderMarkdown: (node) => {
    const title = cleanTitle(node.attrs?.title);
    return `::: video${title ? ` ${title}` : ""}\n${node.attrs?.src}\n:::`;
  },
});
