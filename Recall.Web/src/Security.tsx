import type { ComponentProps } from "react";
import AccessList from "./AccessList.tsx";
import AccountSecurity from "./components/AccountSecurity.tsx";

export { TwoFactorChip } from "./components/AccountSecurity.tsx";

export default function Security(props: ComponentProps<typeof AccountSecurity>) {
  return (
    <>
      <AccountSecurity {...props} />
      {props.app.account && props.app.viewer.role === "Administrator" && (
        <AccessList key={props.app.viewer.id} />
      )}
    </>
  );
}
