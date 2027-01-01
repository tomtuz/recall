import { useState } from "react";
import { readVideo, videoLink, videoPlayer } from "../editor/videoAddress.ts";
import { IconPlay } from "./Icons.tsx";
import styles from "./VideoFrame.module.css";

/** A video in card text. Until it is pressed it is only a panel of the theme's own: nothing is
 *  loaded from YouTube or Vimeo, so a card stays quick, private and readable offline. Pressing
 *  play puts the player in the same box. */
export default function VideoFrame({ src, title = "" }: { src: string; title?: string }) {
  const [playing, setPlaying] = useState(false);
  const video = readVideo(src);
  if (!video)
    return (
      <div className={styles.frame} data-video-frame="">
        <span className={styles.missing}>This video link is not supported</span>
      </div>
    );
  const name = title || `${video.provider} video`;
  return (
    <div className={styles.frame} data-video-frame="">
      {playing ? (
        <iframe
          className={styles.player}
          src={videoPlayer(video)}
          title={name}
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
          sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
        />
      ) : (
        <button
          type="button"
          className={styles.play}
          aria-label={`Play video: ${name}`}
          title={videoLink(video)}
          onClick={() => setPlaying(true)}
        >
          <span className={styles.disc}>
            <IconPlay size={26} />
          </span>
          <span className={styles.name}>{name}</span>
          {title && <span className={styles.site}>{video.provider}</span>}
        </button>
      )}
    </div>
  );
}
