// A 2D scene drawn beside the page, by a worker that belongs to it alone. `start` opens the worker;
// `here` gives the same painter for a browser that cannot hand a canvas over.
const frame = () => new Promise((done) => requestAnimationFrame(done));

/** scene.canvas of such a scene. The worker gets only the newest moment, and no two at once. */
export const aside = (start, here) => (canvas) => {
  const wide = () => Math.min(1200, Math.round(canvas.clientWidth * devicePixelRatio)) || 960;
  let ended = false;
  let latest = null;
  let busy = true;
  let hand;
  let worker = null;
  const send = () => {
    if (ended || !latest) return;
    const now = latest;
    latest = null;
    busy = true;
    hand(now);
  };
  const draw = (time, value, held) => {
    latest = [time, value, held, wide()];
    if (!busy) send();
  };
  const next = () => {
    busy = false;
    send();
  };
  const first = new Promise((done, fail) => {
    if (canvas.transferControlToOffscreen && globalThis.Worker) {
      worker = start();
      worker.onmessage = ({ data }) => {
        if (data.error) return fail(new Error(data.error));
        if (data.shown) done();
        next();
      };
      worker.onerror = () => fail(new Error("The drawing helper did not start."));
      const theirs = canvas.transferControlToOffscreen();
      worker.postMessage({ canvas: theirs }, [theirs]);
      hand = (now) => worker.postMessage({ draw: now });
    } else
      here()
        .then((painter) => painter(canvas))
        .then((paint) => {
          hand = (now) => {
            if (paint(...now)) latest ??= now; // a waiting reader's picture needs more work
            done();
            requestAnimationFrame(next);
          };
          next();
        }, fail);
  });
  // ready = the first picture is on the screen
  draw.ready = first.then(frame).then(frame);
  draw.end = () => {
    ended = true;
    worker?.terminate();
  };
  return draw;
};
