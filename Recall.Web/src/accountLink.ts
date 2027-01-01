export type AccountLink = { token: string };

function read(): AccountLink | null {
  if (typeof window === "undefined" || location.pathname !== "/new-password") return null;
  const token = new URLSearchParams(location.hash.slice(1)).get("token") ?? "";
  history.replaceState(null, "", location.pathname);
  return { token };
}

// Clear the fragment before diagnostics, routing or rendering.
export const accountLink = read();
