import { useCallback, useEffect, useRef, useState } from "react";

type FrameRow = Record<"start" | "duration" | "frames" | "fps" | "peak" | "late", number> & {
  label: string;
};

// Animation callbacks measure main-thread cadence. They cannot confirm GPU presentation.
export default function useFrameMeter() {
  const [enabled, setEnabled] = useState(false);
  const [rows, setRows] = useState<FrameRow[]>([]);
  const [interval, setIntervalMs] = useState(0);
  const frame = useRef(0);
  const stop = useCallback(() => cancelAnimationFrame(frame.current), []);
  useEffect(() => {
    if (!enabled) return;
    let id = 0;
    const samples: number[] = [];
    function calibrate(t: number) {
      samples.push(t);
      if (samples.length < 25) id = requestAnimationFrame(calibrate);
      else {
        const gaps = samples
          .slice(1)
          .map((v, i) => v - samples[i])
          .sort((a, b) => a - b);
        setIntervalMs(gaps[11]);
      }
    }
    setIntervalMs(0);
    id = requestAnimationFrame(calibrate);
    const hide = () => {
      if (document.hidden) stop();
    };
    document.addEventListener("visibilitychange", hide);
    return () => {
      stop();
      cancelAnimationFrame(id);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [enabled, stop]);
  function measure(label: string, duration: number) {
    stop();
    if (!enabled || !interval || !duration || document.hidden) return;
    const start = performance.now();
    let first: number | undefined;
    let last = 0;
    const gaps: number[] = [];
    function sample(now: number) {
      if (first === undefined) first = now;
      else if (now > last) gaps.push(now - last);
      last = now;
      const time = now - first;
      if (now - start < duration || !gaps.length || !time) {
        frame.current = requestAnimationFrame(sample);
        return;
      }
      const row = {
        start,
        label,
        duration,
        frames: gaps.length + 1,
        fps: Math.round((1000 * gaps.length) / time),
        peak: Math.round(Math.max(first - start, ...gaps)),
        late: [first - start, ...gaps].filter((g) => g > interval * 1.5).length,
      };
      setRows((prev) => [row, ...prev].slice(0, 12));
    }
    frame.current = requestAnimationFrame(sample);
  }
  return { enabled, setEnabled, interval, rows, clear: () => setRows([]), measure, stop };
}
