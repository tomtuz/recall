/** An older build could keep a two-factor secret under this name; the page drops it when it starts. */
export function clearSimulatorSecret() {
  try {
    localStorage.removeItem("recall.lab.totpSecret");
  } catch {
    /* storage blocked */
  }
}
