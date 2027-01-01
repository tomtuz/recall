// The design's buttons for making an account stand in here (tools/adapt.mjs): shown only while the
// server lets people make one. The answer itself is kept in the design's signUp.ts.
import type { ReactNode } from "react";
import { useSignUpOpen } from "./signUp.ts";

export function WhenSignUpOpen({ children }: { children: ReactNode }) {
  return useSignUpOpen() ? children : null;
}
