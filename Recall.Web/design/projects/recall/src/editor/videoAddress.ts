// Reads the address of a YouTube or Vimeo video and builds it again; needs nothing of the editor.

export type VideoInfo = {
  provider: "YouTube" | "Vimeo";
  id: string;
  start: number;
  hash: string;
};

const seconds = (value: string | null) => {
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(value ?? "");
  return m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
};

/** { provider, id, start, hash } of a YouTube or Vimeo address, else null. */
export function readVideo(text: unknown): VideoInfo | null {
  const raw = String(text ?? "").trim();
  if (!raw || /\s/.test(raw)) return null;
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(?:www|m|music)\./, "");
  const path = url.pathname;
  if (["youtube.com", "youtube-nocookie.com", "youtu.be"].includes(host)) {
    const id =
      host === "youtu.be"
        ? path.slice(1)
        : (/^\/(?:shorts|embed|live)\/([^/]+)/.exec(path)?.[1] ?? url.searchParams.get("v"));
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    const start = seconds(url.searchParams.get("t") ?? url.searchParams.get("start"));
    return { provider: "YouTube", id, start, hash: "" };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const m = /^\/(?:video\/)?(\d{5,12})(?:\/([0-9a-f]{6,20}))?\/?$/.exec(path);
    if (!m) return null;
    const asked = url.searchParams.get("h") ?? "";
    const hash = m[2] ?? (/^[0-9a-f]{6,20}$/.test(asked) ? asked : "");
    return { provider: "Vimeo", id: m[1], start: seconds(url.hash.replace(/^#t=/, "")), hash };
  }
  return null;
}

/** The short link that is stored. */
export const videoLink = ({ provider, id, start, hash }: VideoInfo) =>
  provider === "YouTube"
    ? `https://youtu.be/${id}${start ? `?t=${start}` : ""}`
    : `https://vimeo.com/${id}${hash ? `/${hash}` : ""}${start ? `#t=${start}` : ""}`;

/** The player's address, playing at once: it is only opened by a press on play. */
export const videoPlayer = ({ provider, id, start, hash }: VideoInfo) =>
  provider === "YouTube"
    ? `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0${start ? `&start=${start}` : ""}`
    : `https://player.vimeo.com/video/${id}?autoplay=1&dnt=1${hash ? `&h=${hash}` : ""}${start ? `#t=${start}s` : ""}`;

export const cleanTitle = (title: unknown) =>
  String(title ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 120);
