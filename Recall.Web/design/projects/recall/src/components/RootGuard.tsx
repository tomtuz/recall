import { Component, type ReactNode } from "react";
import RecallTheme from "../SiteTheme.tsx";
import { lookClass } from "../themes/look.ts";
import { THEMES } from "../themes/themes.ts";
import PageTrouble from "./PageTrouble.tsx";
import styles from "./RootGuard.module.css";

type RootGuardProps = {
  /** the address: another one is tried again */
  at: string;
  design?: string;
  children: ReactNode;
};

/** The last guard, around the whole app: a fault while drawing shows a page that says so in the
 *  theme's colours, never a blank one, and never the fault's own text. */
export default class RootGuard extends Component<RootGuardProps, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  componentDidUpdate(before: RootGuardProps) {
    if (this.state.broken && before.at !== this.props.at) this.setState({ broken: false });
  }

  render() {
    if (!this.state.broken) return this.props.children;
    const { design = "books" } = this.props;
    return (
      <RecallTheme
        theme={THEMES[design]?.scheme}
        design={design === "books" ? undefined : design}
        className={`${lookClass(design)} ${styles.page}`}
      >
        <main>
          <PageTrouble kind="broken" />
        </main>
      </RecallTheme>
    );
  }
}
