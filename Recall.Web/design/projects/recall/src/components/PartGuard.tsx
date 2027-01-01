import { Component, type ReactNode } from "react";
import { MissingPart } from "../onDemand.ts";
import Button from "./Button.tsx";
import EmptyState from "./EmptyState.tsx";

type PartGuardProps = {
  /** where the reader is: moving on clears the note */
  at?: string;
  /** places the note, or draws something else for the part */
  lost?: (note: ReactNode) => ReactNode;
  children: ReactNode;
};
type PartGuardState = { error: unknown; busy: boolean; stuck: boolean };

/** Whether the server can be reached: older browsers (Chrome before 156, Firefox before 155) never
 *  ask twice for a file that failed, so then only a reload brings the part. */
const answers = () =>
  fetch(window.location.pathname, { method: "HEAD", cache: "no-store" }).then(
    (reply) => reply.ok,
    () => false,
  );

/** Says in its own place that a part of the page did not arrive; the rest, and what is typed there,
 *  stays. The part is asked for again by hand, when the connection is back or on the next visit. */
export default class PartGuard extends Component<PartGuardProps, PartGuardState> {
  private asked = 0; // an answer to an older question, or for another page, says nothing
  state: PartGuardState = { error: null, busy: false, stuck: false };

  static getDerivedStateFromError(error: unknown): Partial<PartGuardState> {
    return { error };
  }

  componentDidMount() {
    window.addEventListener("online", this.again);
    this.meet();
  }

  componentDidUpdate(before: PartGuardProps, was: PartGuardState) {
    const { error, busy, stuck } = this.state;
    if (before.at !== this.props.at && (error || busy || stuck)) {
      this.asked++;
      this.setState({ error: null, busy: false, stuck: false });
    } else if (this.state.error !== was.error) this.meet();
  }

  componentWillUnmount() {
    this.asked++;
    window.removeEventListener("online", this.again);
  }

  /** React keeps a failure for good: one that was shown before is asked for again, once. */
  meet() {
    const { error } = this.state;
    if (!(error instanceof MissingPart)) return;
    if (error.shown) this.again();
    error.shown = true;
  }

  again = () => {
    const { error, busy } = this.state;
    if (busy || !(error instanceof MissingPart)) return;
    this.setState({ busy: true });
    const mine = ++this.asked;
    const say = (next: PartGuardState) => mine === this.asked && this.setState(next);
    error.again().then(
      () => say({ error: null, busy: false, stuck: false }),
      async () => say({ error, busy: false, stuck: await answers() }),
    );
  };

  render() {
    const { error, busy, stuck } = this.state;
    const { lost = (note) => note, children } = this.props;
    if (!error) return children;
    if (!(error instanceof MissingPart)) throw error;
    return lost(
      <EmptyState
        compact
        tone="error"
        title="This part did not load"
        actions={
          <Button
            variant="quiet"
            size="sm"
            busy={busy}
            onClick={stuck ? () => window.location.reload() : this.again}
          >
            {stuck ? "Reload the page" : "Try again"}
          </Button>
        }
      >
        {stuck
          ? "The connection works, but this browser needs the page loaded again."
          : "Check your connection. The rest of the page still works."}
      </EmptyState>,
    );
  }
}
