// The worker's side of aside.js. `painter(canvas)` gives paint(time, value, held, width), which says true
// while a waiting reader's picture still needs more work: it then goes on until a newer moment comes.
const frame = () => new Promise((done) => (self.requestAnimationFrame ?? setTimeout)(done));

export function serve(painter) {
  let paint;
  let turn = 0;
  let shown = false;
  self.onmessage = async ({ data }) => {
    try {
      if (data.canvas) paint = painter(data.canvas);
      const draw = await paint;
      if (!data.draw) return self.postMessage({ ready: true });
      const mine = ++turn;
      let more = draw(...data.draw);
      if (!shown) for (let i = 0; i < 2; i += 1) await frame(); // then the picture has left for the screen
      self.postMessage({ shown: !shown });
      shown = true;
      while (more && mine === turn) {
        await new Promise((done) => setTimeout(done)); // a newer moment may be waiting
        if (mine === turn) more = draw(...data.draw);
      }
    } catch (error) {
      self.postMessage({ error: String(error) });
    }
  };
}
