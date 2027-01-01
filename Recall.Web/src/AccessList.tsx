import { useEffect, useId, useState } from "react";
import people from "./AccessList.module.css";
import { request } from "./api.ts";
import type { ListResponse, UserDto } from "./apiTypes.ts";
import form from "./components/AuthDialog.module.css";
import Button from "./components/Button.tsx";
import fold from "./components/CardForm.module.css";
import Chip from "./components/Chip.tsx";
import Dialog from "./components/Dialog.tsx";
import hint from "./components/Field.module.css";
import Field from "./components/Field.tsx";
import { IconChevronDown, IconCopy } from "./components/Icons.tsx";
import Panel from "./components/Panel.tsx";
import rows from "./components/SessionsTable.module.css";
import { failure } from "./failure.ts";

type Event = { issuer: string; issuedAt: string; usedAt: string | null };
type Member = UserDto & { createdAt: string; history: Event[] };
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const date = (value: string) =>
  new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default function AccessList() {
  const [search, setSearch] = useState("");
  const [searchable, setSearchable] = useState(false);
  const [page, setPage] = useState(1);
  const [refresh, reload] = useState(0);
  const [result, setResult] = useState<ListResponse<Member>>();
  const [problem, setProblem] = useState("");
  const [member, open] = useState<Member>();
  useEffect(() => {
    let active = true;
    setProblem("");
    setResult(undefined);
    const timer = setTimeout(
      () => {
        request<ListResponse<Member>>("POST", `/admin/access?page=${page}&pageSize=10`, { search })
          .then((list) => {
            if (!active) return;
            if (!search) setSearchable(list.meta.totalItems >= 8);
            setResult(list);
          })
          .catch((error) => {
            if (active) setProblem(failure(error));
          });
      },
      search || (!refresh && page === 1) ? 250 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [page, search, refresh]);
  const pages = result?.meta.totalPages ?? 0;
  return (
    <div className={people.people}>
      <Panel
        title="People"
        action={<span className={hint.hint}>Only administrators see this.</span>}
        note="Everyone with a Recall account. If someone forgets their password, you can make them a link for a new one."
      >
        <div className={form.form}>
          {searchable && (
            <Field
              className={people.filter}
              type="search"
              label="Find a person"
              placeholder="Name or email"
              autoComplete="off"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          )}
          {problem ? (
            <p role="alert">{problem}</p>
          ) : !result ? (
            <p role="status">Loading…</p>
          ) : !result.data.length ? (
            <p role="status">No matches.</p>
          ) : (
            <div className={rows.frame}>
              <table className={`${rows.table} ${people.table}`}>
                <thead>
                  <tr>
                    <th scope="col">Name and email</th>
                    <th scope="col">Member since</th>
                    <th scope="col" className={people.role}>
                      Role
                    </th>
                    <th scope="col">
                      <span className={rows.srOnly}>Action</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.map((person) => (
                    <tr key={person.id}>
                      <td className={rows.deviceCell}>
                        <div className={people.identity}>
                          <strong>{person.displayName}</strong>
                          <span className={people.badge}>
                            <Chip tone="outline">{person.role}</Chip>
                          </span>
                        </div>
                        <p className={hint.hint}>{person.email}</p>
                      </td>
                      <td className={`${rows.when} ${people.since}`}>
                        <span className={rows.label}>Member since </span>
                        {day.format(new Date(person.createdAt))}
                      </td>
                      <td className={people.role}>
                        <Chip tone="outline">{person.role}</Chip>
                      </td>
                      <td className={rows.action}>
                        {(person.role !== "Administrator" || person.history.length > 0) && (
                          <Button
                            variant="quiet"
                            size="sm"
                            aria-label={`${person.role === "Administrator" ? "History" : "New password"} for ${person.email}`}
                            onClick={() => open(person)}
                          >
                            {person.role === "Administrator" ? "History" : "New password"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {pages > 1 && (
            <nav aria-label="People pages">
              <Button variant="ghost" disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              {page} / {pages}
              <Button variant="ghost" disabled={page === pages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </nav>
          )}
          {member && (
            <Person
              member={member}
              close={(issued) => {
                open(undefined);
                if (issued) reload((n) => n + 1);
              }}
            />
          )}
        </div>
      </Panel>
    </div>
  );
}

function Person({ member, close }: { member: Member; close: (issued: boolean) => void }) {
  const [link, setLink] = useState("");
  const [expanded, setExpanded] = useState(false);
  const historyId = useId();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  async function issue() {
    setBusy(true);
    setProblem("");
    try {
      const result = await request<{ token: string }>(
        "POST",
        `/admin/access/${member.id}/password-link`,
      );
      setLink(`${location.origin}/new-password#token=${result.token}`);
    } catch (error) {
      setProblem(failure(error));
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setProblem("");
    } catch {
      setProblem("Select the link and copy it by hand.");
    }
  }
  return (
    <Dialog
      size="sm"
      title={member.displayName}
      description={member.email}
      onRequestClose={() => close(!!link)}
    >
      <div className={form.form}>
        {member.role === "Administrator" ? (
          <p>Only the server operator can issue a link for an administrator.</p>
        ) : link ? (
          <>
            <Field
              label="Link for a new password"
              value={link}
              readOnly
              onFocus={(event) => {
                if (event.target instanceof HTMLInputElement) event.target.select();
              }}
            />
            <p>Works for 20 minutes, once. They also need the private link.</p>
            <p className={hint.hint}>Copy it now. You won’t see it again after closing.</p>
            <Button block variant="strong" icon={<IconCopy />} onClick={copy}>
              {copied ? "Copied" : "Copy link"}
            </Button>
          </>
        ) : (
          <>
            <p>Make sure it’s really them in person or by calling a number you know.</p>
            <p className={hint.hint}>
              They also need the private link. A new password link replaces the previous one.
            </p>
            <Button block variant="strong" onClick={issue} busy={busy}>
              Link for a new password
            </Button>
          </>
        )}
        {problem && <p role="alert">{problem}</p>}
        {!link && member.history.length > 0 && (
          <>
            <button
              type="button"
              className={fold.toggle}
              aria-expanded={expanded}
              aria-controls={historyId}
              onClick={() => setExpanded(!expanded)}
            >
              <IconChevronDown size={18} className={fold.chevron} />
              <span>Password links in the last 30 days</span>
            </button>
            <div id={historyId} hidden={!expanded}>
              {member.history.map((item) => (
                <p className={hint.hint} key={item.issuedAt}>
                  {item.issuer} issued a link on {date(item.issuedAt)}.
                  {item.usedAt && ` Used on ${date(item.usedAt)}.`}
                </p>
              ))}
            </div>
          </>
        )}
        <Button variant="ghost" onClick={() => close(!!link)}>
          Done
        </Button>
      </div>
    </Dialog>
  );
}
