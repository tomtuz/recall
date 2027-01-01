// All audio stays on this origin. Create the audio graph only after a gesture.
import { recall, remember } from "./persist.ts";

export const EVENTS = ["reveal", "again", "hard", "good", "easy", "complete"];
export const PACKS = ["Paper", "Wood", "Chime"];
const defaults = ["Paper", "Wood", "Wood", "Chime", "Chime", "Chime"];
export const initialSound = () => ({
  volume: 45,
  muted: false,
  study: false,
  map: Object.fromEntries(EVENTS.map((event, i) => [event, defaults[i]])),
});
export type SoundSettings = ReturnType<typeof initialSound> & { order?: string[] };
export const loadSound = () => recall<SoundSettings>("preview-sound") ?? initialSound();
export const saveSound = (value: SoundSettings) => remember("preview-sound", value);

let audio: AudioContext;
let output: GainNode | null = null;
let serial = 0;
let finishPreview: (() => void) | undefined;
const buffers = new Map<string, AudioBuffer>();
const notes = [
  [660, 880],
  [392, 330],
  [440, 494],
  [523, 659],
  [659, 988],
  [523, 659, 784, 1047],
];

export function stopCue() {
  serial++;
  finishPreview?.();
  finishPreview = undefined;
  if (output) {
    const node = output;
    output = null;
    node.gain.setTargetAtTime(0, audio.currentTime, 0.004);
    setTimeout(() => node.disconnect(), 35);
  }
}

/** Makes and wakes the sound inside the tap that asks for it: after a wait Safari no longer counts the tap
 *  and stays silent. Null where a browser has no sound of this kind. */
async function ensureContext() {
  if (!audio || audio.state === "closed") {
    if (typeof AudioContext === "undefined") return null;
    audio = new AudioContext();
  }
  if (audio.state !== "running") await audio.resume();
  return audio;
}

export async function unlock() {
  const context = await ensureContext();
  if (!context) throw Error("Audio is unavailable.");
  return context;
}

async function files<T>(operation: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("recall-preview-mp3", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("cues");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("cues", "readwrite");
      const request = operation(tx.objectStore("cues"));
      tx.oncomplete = () => resolve(request?.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
export async function imports() {
  const keys = await files((store) => store.getAllKeys());
  return keys.filter((key): key is string => EVENTS.includes(key as string));
}
export async function assignedFile(event: string) {
  return (await files<File>((store) => store.get(event)))?.name;
}

function openOutput(context: AudioContext, volume: number) {
  output = context.createGain();
  output.gain.value = (volume / 100) ** 1.5;
  output.connect(context.destination);
  return output;
}

export async function playVariation(blob: Blob, volume: number, finished?: () => void) {
  stopCue();
  if (!volume || !blob?.size) {
    finished?.();
    return;
  }
  const token = serial;
  finishPreview = finished;
  try {
    const context = await ensureContext();
    if (token !== serial) return;
    if (!context) return stopCue();
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    if (token !== serial) return;
    const out = openOutput(context, volume);
    const source = context.createBufferSource();
    source.buffer = decoded;
    source.connect(out);
    source.onended = () => {
      if (token === serial) stopCue();
    };
    source.start();
  } catch (error) {
    if (token === serial) finishPreview = undefined;
    throw error;
  }
}
export async function removeMp3(event?: string) {
  await files((store) => (event ? store.delete(event) : store.clear()));
  if (event) buffers.delete(event);
  else buffers.clear();
}
async function importMp3(event: string, file: File) {
  if (!file.name.toLowerCase().endsWith(".mp3")) throw Error("Choose an MP3 file.");
  const context = await unlock();
  const decoded = await context.decodeAudioData(await file.arrayBuffer());
  await files((store) => store.put(file, event));
  buffers.set(event, decoded);
}
export async function importBatch(files: Iterable<File>, target?: string) {
  const loaded: string[] = [];
  const failed: string[] = [];
  for (const file of files) {
    const event = target ?? file.name.toLowerCase().replace(/\.mp3$/, "");
    try {
      if (!EVENTS.includes(event)) throw Error();
      await importMp3(event, file);
      loaded.push(event);
    } catch {
      failed.push(file.name);
    }
  }
  const message = [
    loaded.length ? `Imported ${loaded.join(", ")}.` : "",
    failed.length ? `Check MP3 names or audio: ${failed.join(", ")}` : "",
  ].join(" ");
  return { loaded, message };
}

function envelope(
  source: OscillatorNode,
  start: number,
  length: number,
  level: number,
  attack: number,
  out: AudioNode,
) {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(level, start + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  source.connect(gain).connect(out);
  source.start(start);
  source.stop(start + length + 0.01);
}

function synth(pack: string, index: number, out: AudioNode) {
  const tones = notes[index];
  const now = audio.currentTime;
  for (const [i, note] of tones.entries()) {
    const time = now + i * (pack === "Chime" ? 0.086 : 0.056);
    if (pack === "Paper") {
      const source = audio.createBufferSource();
      const noise = audio.createBuffer(1, Math.floor(audio.sampleRate * 0.2), audio.sampleRate);
      const samples = noise.getChannelData(0);
      for (let j = 0; j < samples.length; j++) samples[j] = Math.random() * 2 - 1;
      source.buffer = noise;
      const band = audio.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.setValueAtTime(note * 3, time);
      band.frequency.exponentialRampToValueAtTime(note * 1.6, time + 0.1);
      const gain = audio.createGain();
      gain.gain.setValueAtTime(0, time);
      gain.gain.linearRampToValueAtTime(0.25, time + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.18);
      source.connect(band).connect(gain).connect(out);
      source.start(time);
    } else {
      const wood = pack === "Wood";
      for (const ratio of [1, wood ? 2.73 : 2.01]) {
        const source = audio.createOscillator();
        const pitch = note * ratio * (wood ? 0.68 : 1);
        source.frequency.setValueAtTime(pitch * (wood ? 1.12 : 1), time);
        if (wood) source.frequency.exponentialRampToValueAtTime(pitch, time + 0.018);
        envelope(
          source,
          time,
          wood ? 0.115 : 0.54,
          ratio === 1 ? 0.23 : 0.045,
          wood ? 0.002 : 0.009,
          out,
        );
      }
    }
  }
}

export async function playCue(event: string, settings: SoundSettings = loadSound()) {
  stopCue();
  const pack = settings.map?.[event];
  if (settings.muted || !settings.volume || !pack || pack === "Off") return;
  const index = EVENTS.indexOf(event);
  if (pack !== "MP3" && index === -1) return;
  const token = serial;
  const context = await ensureContext();
  if (!context || token !== serial) return;
  if (pack === "MP3" && !buffers.has(event)) {
    const file = await files<File>((store) => store.get(event));
    if (!file) throw Error("Reimport the local MP3.");
    const decoded = await context.decodeAudioData(await file.arrayBuffer());
    if (token !== serial) return;
    buffers.set(event, decoded);
  }
  if (token !== serial) return;
  const out = openOutput(context, settings.volume);
  if (pack !== "MP3") {
    synth(pack, index, out);
    return pack === "Chime" ? 0.82 : 0.4;
  }
  const source = context.createBufferSource();
  const sound = buffers.get(event);
  if (!sound) return;
  source.buffer = sound;
  source.connect(out);
  source.start();
  return sound.duration;
}

export function studyCue(event: string) {
  const settings = loadSound();
  if (settings.study) void playCue(event, settings).catch(() => {});
}
