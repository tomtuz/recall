/** Only the theme workshop traces where a setting comes from; the app never passes one of these. */
export type ThemeAssignments = {
  base: (choices: unknown, front: unknown) => void;
  study: (look: unknown) => void;
  group: (scope: unknown, name: "choices" | "front" | "study" | "colors", values?: object) => void;
  assign: (scope: unknown, key: unknown, path: string, value: unknown, reason?: string) => void;
};
