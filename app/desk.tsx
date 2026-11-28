"use client";
import StaffPanel from "./staff-panel";
import { staffLabels, type Role } from "../lib/staff";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  CreditCard,
  DoorOpen,
  FingerprintPattern,
  LayoutDashboard,
  MapPin,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  dateLabel,
  endOfTerm,
  memberCode,
  membership,
  plans,
  paymentMethods,
  shiftDay,
  type Desk,
  type Entry,
  type Member,
} from "../lib/gym";

const tabs = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Members", icon: Users },
  { name: "Subscriptions", icon: CreditCard },
  { name: "Finance", icon: CreditCard },
  { name: "Attendance", icon: ClipboardList },
  { name: "Door simulator", icon: FingerprintPattern },
  { name: "Staff & backup", icon: Users },
] as const;
type Tab = (typeof tabs)[number]["name"];
type Panel = {
  kind: "create" | "edit" | "term" | "profile" | "manual" | "payment";
  termId?: string;
  member?: Member;
};
const timeLabel = (at: string) =>
  new Date(at).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });
const rupees = (n: number) => "₹" + n.toLocaleString("en-IN");
const planName = (id: string) => {
  const plan = plans.find((p) => p.id === id);
  return plan ? plan.name + " · " + plan.months + " mo" : id;
};
function Badge({ value }: { value: string }) {
  return (
    <span
      className={
        "badge " +
        (["Active", "Granted"].includes(value)
          ? "green"
          : value === "Scheduled"
            ? "blue"
            : "neutral")
      }
    >
      {value}
    </span>
  );
}
function Empty({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <b>{title}</b>
      {children && <p>{children}</p>}
    </div>
  );
}
function Dialog({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dlg-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header className="row">
        <h2 id="dlg-title">{title}</h2>
        <button className="icon" aria-label="Close" onClick={close}>
          <X size={19} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

async function api<T = Desk>(body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(
    "/api/desk",
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  if (res.status === 401)
    throw new Error("Your session has ended. Reload to sign in.");
  const result = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(result.error || "Could not load the desk.");
  return result;
}

export default function DeskApp({ role }: { role: Role }) {
  const canManageMembers = role !== "finance";
  const canRecordPayments = role !== "front_desk";
  const [desk, setDesk] = useState<Desk | null>(null),
    [tab, setTab] = useState<Tab>(role === "finance" ? "Finance" : "Overview");
  const [panel, setPanel] = useState<Panel | null>(null),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState("");
  const [message, setMessage] = useState(""),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false);
  const [readerId, setReaderId] = useState(""),
    [last, setLast] = useState<Entry | null>(null);
  const [attendanceSource, setAttendanceSource] = useState("manual");
  const [termStart, setTermStart] = useState(""),
    [plan, setPlan] = useState(plans[0].id);
  const pending = useRef(false),
    retryKey = useRef<{ payload: string; key: string } | null>(null);
  const load = useCallback(async () => {
    setDesk(await api());
  }, []);
  useEffect(() => {
    let live = true;
    const refresh = () => {
      if (!document.hidden && !pending.current)
        api()
          .then((d) => {
            if (live && !pending.current) setDesk(d);
          })
          .catch((e) => {
            if (live) setFailure(e.message);
          });
    };
    refresh();
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 60000);
    return () => {
      live = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  function go(next: Tab) {
    setAttendanceSource("manual");
    setTab(next);
    setSearch("");
    setFilter("");
    setMessage("");
    setFailure("");
    setPanel(null);
  }
  function open(next: Panel) {
    setMessage("");
    setFailure("");
    retryKey.current = null;
    if (next.kind === "term" && desk) {
      const end = desk.terms
        .filter((t) => t.member === next.member?.id)
        .map((t) => t.end)
        .sort()
        .pop();
      setTermStart(end && end > desk.today ? end : desk.today);
      setPlan(plans[0].id);
    }
    setPanel(next);
  }
  async function save(
    body: Record<string, unknown>,
    done: (result: any) => void,
  ) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailure("");
    setMessage("");
    const payload = JSON.stringify(body);
    if (retryKey.current?.payload !== payload)
      retryKey.current = { payload, key: crypto.randomUUID() };
    try {
      const result = await api<Entry & { id: number }>({
        ...body,
        key: retryKey.current.key,
      });
      done(result);
      retryKey.current = null;
      await load();
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Unable to save. Try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  const today = desk?.today || "";
  const members = desk?.members || [],
    terms = desk?.terms || [],
    events = desk?.entries || [];
  const status = (m: Member) => membership(m, terms, today);
  const payments = desk?.payments ?? [];
  const visits = events.filter(
    (e) =>
      (e.source === "manual" && e.decision === "Granted") ||
      (e.source === "k30" && e.decision === "Recorded"),
  );
  const todays = visits.filter((e) => e.day === today);
  const active = members.filter((m) => status(m) === "Active").length;
  const matches = (m: Member) =>
    [m.name, m.phone, memberCode(m.id)]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase());
  const profile =
    members.find((m) => m.id === panel?.member?.id) || panel?.member;
  function eventList(list: Entry[], simulation = false) {
    return list.length ? (
      <div className="entries">
        {list.map((e) => (
          <div key={e.id} className="event">
            <span className="avatar">
              {e.name
                .trim()
                .split(/\s+/)
                .map((s) => s[0])
                .slice(0, 2)
                .join("")
                .toUpperCase()}
            </span>
            <div className="grow">
              <strong>{e.name}</strong>
              <small>
                {memberCode(e.readerId)} · {dateLabel(e.day)}
              </small>
            </div>
            {simulation && <Badge value={e.decision} />}
            <span className="muted mono">{timeLabel(e.at)}</span>
          </div>
        ))}
      </div>
    ) : (
      <Empty
        title={simulation ? "No simulated scans yet" : "No check-ins here yet"}
      >
        {simulation
          ? "Run a test at the entrance reader."
          : "Successful check-ins for this view appear here."}
      </Empty>
    );
  }
  const navAction = (name: string, fn: () => void) => (
    <button className="link" onClick={fn}>
      {name}
      <ArrowRight size={15} />
    </button>
  );
  function memberList(subscription: boolean) {
    const filtered = members.filter(
      (m) => matches(m) && (!filter || status(m) === filter),
    );
    return (
      <section className="card">
        <div className="tools">
          <label className="search">
            <Search size={16} />
            <input
              aria-label="Search directory"
              placeholder="Search name, ID or phone"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter by membership"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            {[
              "Active",
              "Expired",
              "Paused",
              "Scheduled",
              "No subscription",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {filtered.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>{subscription ? "Latest subscription" : "Contact"}</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((m) => {
                  const latest = terms.find((t) => t.member === m.id);
                  return (
                    <tr key={m.id}>
                      <td>
                        <button
                          className="plain"
                          onClick={() => open({ kind: "profile", member: m })}
                        >
                          {m.name}
                        </button>
                        <small>{memberCode(m.id)}</small>
                      </td>
                      <td>
                        {subscription ? (
                          latest ? (
                            <>
                              {planName(latest.plan)}
                              <small>
                                {dateLabel(latest.start)} –{" "}
                                {dateLabel(shiftDay(latest.end, -1))}
                              </small>
                            </>
                          ) : (
                            "—"
                          )
                        ) : (
                          m.phone || "—"
                        )}
                      </td>
                      <td>
                        <Badge value={status(m)} />
                      </td>
                      <td>
                        {navAction(
                          subscription
                            ? latest
                              ? "Renew"
                              : "Add plan"
                            : "View",
                          () =>
                            open({
                              kind: subscription ? "term" : "profile",
                              member: m,
                            }),
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title={
              members.length
                ? "No matching members"
                : "Your member directory is empty"
            }
          >
            {members.length
              ? "Try another name or status."
              : navAction("Add your first member", () =>
                  open({ kind: "create" }),
                )}
          </Empty>
        )}
      </section>
    );
  }
  return (
    <div className="shell">
      <aside>
        <div className="brand">
          <img src="/lfg-mark.webp" alt="LFG" />
          <span>GYM DESK</span>
        </div>
        <div className="location">
          <MapPin size={16} /> Boisar
        </div>
        <nav aria-label="Main navigation">
          {tabs
            .filter((t) => {
              if (role === "finance") return t.name === "Finance";
              if (role === "front_desk")
                return t.name !== "Finance" && t.name !== "Staff & backup";
              return true;
            })
            .map((t) => (
              <button
                aria-current={tab === t.name ? "page" : undefined}
                className={tab === t.name ? "selected" : ""}
                key={t.name}
                onClick={() => go(t.name)}
              >
                <t.icon size={18} />
                {t.name}
              </button>
            ))}
        </nav>
        <div className="aside-foot">
          <span className="dot" /> Front desk{" "}
          <small>Lucky’s Fitness Gym · {staffLabels[role]}</small>
        </div>
      </aside>
      <main>
        <header className="top">
          <span>
            Gym desk <ChevronRight size={14} /> <b>{tab}</b>
          </span>
          {today && (
            <span>
              <CalendarDays size={15} />
              {dateLabel(today)}
            </span>
          )}
        </header>
        <div className="content">
          <div className="title">
            <div className="kicker">
              {tab === "Overview" ? "LFG / OPERATIONS" : "LFG / FRONT DESK"}
            </div>
            <div className="row">
              <h1>{tab === "Overview" ? "Front desk" : tab}</h1>
              {["Overview", "Members", "Subscriptions"].includes(tab) && (
                <button
                  className="primary"
                  onClick={() => open({ kind: "create" })}
                  disabled={!desk}
                >
                  <Plus size={17} />
                  Add member
                </button>
              )}
              {tab === "Attendance" && (
                <button
                  className="primary"
                  disabled={!members.length}
                  onClick={() => open({ kind: "manual" })}
                >
                  <Plus size={17} />
                  Check in
                </button>
              )}
            </div>
          </div>
          {failure && !panel && (
            <div role="alert" className="notice error">
              {failure}{" "}
              <button
                className="plain"
                onClick={() =>
                  load()
                    .then(() => setFailure(""))
                    .catch((e) => setFailure(e.message))
                }
              >
                Refresh
              </button>
            </div>
          )}
          {message && !panel && (
            <div className="notice" role="status">
              {message}
            </div>
          )}
          {!desk ? (
            <div className="card empty">Loading gym records…</div>
          ) : (
            <>
              {tab === "Overview" && (
                <>
                  <section className="stats">
                    {[
                      {
                        label: "Total members",
                        value: members.length,
                        Icon: Users,
                        tab: "Members",
                      },
                      {
                        label: "Active subscriptions",
                        value: active,
                        Icon: CreditCard,
                        tab: "Subscriptions",
                      },
                      {
                        label: "Check-ins today",
                        value: todays.length,
                        Icon: DoorOpen,
                        tab: "Attendance",
                      },
                    ].map(({ label, value, Icon, tab: dest }) => (
                      <button
                        className="stat"
                        key={label}
                        onClick={() => go(dest as Tab)}
                      >
                        <span>
                          <Icon size={18} />
                          {label}
                        </span>
                        <strong>{value.toLocaleString()}</strong>
                        <ArrowRight className="corner" size={17} />
                      </button>
                    ))}
                  </section>
                  <div className="split">
                    <section className="card chart">
                      <div className="row">
                        <h2>Attendance</h2>
                        <span className="chip">Last 7 days</span>
                      </div>
                      <div className="plot" aria-label="Daily staff check-ins">
                        {Array.from({ length: 7 }, (_, i) =>
                          shiftDay(today, i - 6),
                        ).map((d, _, days) => {
                          const count = (day: string) =>
                            visits.filter((e) => e.day === day).length;
                          const n = count(d);
                          return (
                            <div className="bar-col" key={d}>
                              <span>{n}</span>
                              <div className="bar-track">
                                <div
                                  className={
                                    "bar " + (d === today ? "current" : "")
                                  }
                                  style={{
                                    height:
                                      Math.max(
                                        2,
                                        (100 * n) /
                                          Math.max(1, ...days.map(count)),
                                      ) + "%",
                                  }}
                                />
                              </div>
                              <small>
                                {new Date(d + "T12:00:00Z").toLocaleDateString(
                                  "en-IN",
                                  { weekday: "short" },
                                )}
                              </small>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                    <section className="reader-card">
                      <div className="reader-top">
                        <span className="chip dark">
                          <i /> Simulation
                        </span>
                        <span className="mono">ENTRY / 01</span>
                      </div>
                      <FingerprintPattern className="print" strokeWidth={1.4} />
                      <h2>Entrance reader</h2>
                      <p>Test a member’s door access.</p>
                      <button
                        className="reader-button"
                        onClick={() => go("Door simulator")}
                      >
                        Open simulator <ArrowRight size={17} />
                      </button>
                    </section>
                  </div>
                  <section className="card">
                    <div className="row pad">
                      <h2>Latest check-ins</h2>
                      {navAction("Attendance", () => go("Attendance"))}
                    </div>
                    {eventList(visits.slice(0, 5))}
                  </section>
                </>
              )}
              {tab === "Staff & backup" && role === "owner" && <StaffPanel />}
              {tab === "Members" && memberList(false)}
              {tab === "Subscriptions" && memberList(true)}
              {tab === "Finance" && (
                <section className="card">
                  <div className="row pad">
                    <h2>Membership payments</h2>
                    <strong>
                      {rupees(
                        payments.reduce((sum, p) => sum + p.amountPaise, 0) /
                          100,
                      )}{" "}
                      recorded
                    </strong>
                  </div>
                  {payments.length ? (
                    <div className="scroll">
                      <table>
                        <thead>
                          <tr>
                            <th>Member</th>
                            <th>Amount</th>
                            <th>Method</th>
                            <th>Paid on</th>
                          </tr>
                        </thead>
                        <tbody>
                          {payments.map((payment) => {
                            const term = terms.find(
                              (t) => t.id === payment.termId,
                            );
                            const member = members.find(
                              (m) => m.id === term?.member,
                            );
                            return (
                              <tr key={payment.id}>
                                <td>
                                  {member ? (
                                    <button
                                      className="plain"
                                      onClick={() =>
                                        open({ kind: "profile", member })
                                      }
                                    >
                                      {member.name}
                                    </button>
                                  ) : (
                                    "—"
                                  )}
                                  {term && <small>{planName(term.plan)}</small>}
                                </td>
                                <td>{rupees(payment.amountPaise / 100)}</td>
                                <td>{payment.method}</td>
                                <td>{dateLabel(payment.paidOn)}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <Empty title="No payments recorded">
                      Open a member profile and select Record payment on a
                      subscription.
                    </Empty>
                  )}
                </section>
              )}
              {tab === "Attendance" && (
                <section className="card">
                  <div className="tools">
                    <h2>Check-in history</h2>
                    <select
                      aria-label="Attendance source"
                      value={attendanceSource}
                      onChange={(e) => setAttendanceSource(e.target.value)}
                    >
                      <option value="manual">Staff check-ins</option>
                      <option value="simulated">Simulated check-ins</option>
                      <option value="k30">K30 Pro punches</option>
                    </select>
                    <input
                      type="date"
                      aria-label="Attendance date"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                    />
                    {filter && navAction("All dates", () => setFilter(""))}
                  </div>
                  {eventList(
                    events.filter(
                      (e) =>
                        (e.source === "k30" || e.decision === "Granted") &&
                        e.source === attendanceSource &&
                        (!filter || e.day === filter),
                    ),
                  )}
                </section>
              )}
              {tab === "Door simulator" && (
                <>
                  <div className="split sim">
                    <section className="card scan">
                      <div className="row">
                        <h2>Test a scan</h2>
                        <span className="chip">Simulation</span>
                      </div>
                      <p>
                        Use a member’s numeric reader ID. Granted scans also
                        appear under simulated check-ins.
                      </p>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          setLast(null);
                          void save(
                            { action: "scan", member: Number(readerId) },
                            setLast,
                          );
                        }}
                      >
                        <label>
                          Reader ID
                          <input
                            type="number"
                            min="1"
                            max="2147483647"
                            required
                            value={readerId}
                            placeholder="e.g. 1"
                            onChange={(e) => {
                              setReaderId(e.target.value);
                              setLast(null);
                            }}
                            list="reader-ids"
                          />
                        </label>
                        <datalist id="reader-ids">
                          {members.map((m) => (
                            <option value={m.id} key={m.id}>
                              {m.name}
                            </option>
                          ))}
                        </datalist>
                        <button className="primary" disabled={busy}>
                          <FingerprintPattern size={17} />
                          Simulate scan
                        </button>
                      </form>
                    </section>
                    <section
                      className={
                        "reader-card result " +
                        (last && last.decision !== "Granted" ? "denied" : "")
                      }
                      aria-live="polite"
                    >
                      <div className="reader-top">
                        <span className="chip dark">Simulated door</span>
                        <span className="mono">ENTRY / 01</span>
                      </div>
                      {last?.decision === "Granted" ? (
                        <Check className="print" />
                      ) : (
                        <FingerprintPattern className="print" />
                      )}
                      <h2>
                        {last
                          ? last.decision === "Granted"
                            ? "Access granted"
                            : "Access denied"
                          : "Ready to scan"}
                      </h2>
                      <p>
                        {last
                          ? last.name +
                            " · " +
                            (last.decision === "Granted"
                              ? "Simulated unlock"
                              : last.decision + " · stays locked")
                          : "Waiting for a reader ID."}
                      </p>
                    </section>
                  </div>
                  <section className="card">
                    <h2 className="pad">Scan history</h2>
                    {eventList(
                      events.filter((e) => e.source === "simulated"),
                      true,
                    )}
                  </section>
                </>
              )}
            </>
          )}
        </div>
      </main>
      {panel && desk && (
        <Dialog
          title={
            panel.kind === "create"
              ? "Add member"
              : panel.kind === "edit"
                ? "Edit member"
                : panel.kind === "term"
                  ? "Add subscription"
                  : panel.kind === "manual"
                    ? "Staff check-in"
                    : panel.kind === "payment"
                      ? "Record payment"
                      : profile?.name || "Member"
          }
          close={() => {
            if (!busy) {
              setPanel(null);
              setFailure("");
            }
          }}
        >
          {failure && (
            <div className="notice error" role="alert">
              {failure}
            </div>
          )}
          {message && (
            <div className="notice" role="status">
              {message}
            </div>
          )}
          {(panel.kind === "create" || panel.kind === "edit") && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void save(
                  {
                    action: panel.kind,
                    name: f.get("name"),
                    phone: f.get("phone"),
                    member: profile?.id,
                  },
                  (r) => {
                    setPanel({
                      kind: "profile",
                      member: {
                        id: r.id,
                        name: String(f.get("name")),
                        phone: String(f.get("phone")),
                        paused: profile?.paused || 0,
                      },
                    });
                    setMessage(
                      panel.kind === "create"
                        ? "Member added. Assign a subscription to enable entry."
                        : "Member updated.",
                    );
                  },
                );
              }}
            >
              <label>
                Full name
                <input
                  autoFocus
                  required
                  name="name"
                  maxLength={80}
                  defaultValue={profile?.name}
                />
              </label>
              <label>
                Phone (optional)
                <input
                  type="tel"
                  name="phone"
                  maxLength={24}
                  defaultValue={profile?.phone}
                />
              </label>
              <button className="primary" disabled={busy}>
                <UserPlus size={16} />
                Save member
              </button>
            </form>
          )}
          {panel.kind === "profile" && profile && (
            <>
              <div className="row detail">
                <span className="mono">{memberCode(profile.id)}</span>
                <Badge value={status(profile)} />
              </div>
              <p>
                Reader ID <b>{profile.id}</b>
                {profile.phone && " · " + profile.phone}
              </p>
              {canManageMembers && (
                <div className="actions">
                  <button
                    className="primary"
                    onClick={() => open({ kind: "term", member: profile })}
                  >
                    Add subscription
                  </button>
                  <button
                    onClick={() => open({ kind: "edit", member: profile })}
                  >
                    Edit details
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      save(
                        {
                          action: "pause",
                          member: profile.id,
                          paused: !profile.paused,
                        },
                        () =>
                          setMessage(
                            profile.paused
                              ? "Member resumed."
                              : "Member paused.",
                          ),
                      )
                    }
                  >
                    {profile.paused ? "Resume" : "Pause"} access
                  </button>
                </div>
              )}
              <h3>Subscription history</h3>
              {terms
                .filter((t) => t.member === profile.id)
                .map((t) => (
                  <div className="history" key={t.id}>
                    <strong>{planName(t.plan)}</strong>
                    <small>
                      {dateLabel(t.start)} – {dateLabel(shiftDay(t.end, -1))}
                    </small>
                    {canRecordPayments && (
                      <>
                        <small>
                          {payments.some((p) => p.termId === t.id)
                            ? rupees(
                                payments
                                  .filter((p) => p.termId === t.id)
                                  .reduce((sum, p) => sum + p.amountPaise, 0) /
                                  100,
                              ) + " recorded"
                            : "No payment recorded"}
                        </small>
                        <button
                          className="plain"
                          onClick={() =>
                            open({
                              kind: "payment",
                              member: profile,
                              termId: t.id,
                            })
                          }
                        >
                          Record payment
                        </button>
                      </>
                    )}
                  </div>
                ))}
              {!terms.some((t) => t.member === profile.id) && (
                <p>No subscriptions yet.</p>
              )}
            </>
          )}
          {panel.kind === "term" && profile && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void save(
                  {
                    action: "term",
                    member: profile.id,
                    start: termStart,
                    plan,
                  },
                  () => {
                    setMessage("Subscription saved.");
                    setPanel({ kind: "profile", member: profile });
                  },
                );
              }}
            >
              <p>
                {profile.name} · {memberCode(profile.id)}
              </p>
              <label>
                Membership plan
                <select value={plan} onChange={(e) => setPlan(e.target.value)}>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.months} mo · {rupees(p.price)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Starts on
                <input
                  required
                  type="date"
                  min="2000-01-01"
                  max="2099-12-31"
                  value={termStart}
                  onChange={(e) => setTermStart(e.target.value)}
                />
              </label>
              {termStart && (
                <p>
                  Valid through{" "}
                  {dateLabel(
                    shiftDay(
                      endOfTerm(
                        termStart,
                        plans.find((p) => p.id === plan)!.months,
                      ),
                      -1,
                    ),
                  )}{" "}
                  (India time).
                </p>
              )}
              <button className="primary" disabled={busy}>
                Save subscription
              </button>
            </form>
          )}
          {panel.kind === "payment" && profile && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                void save(
                  {
                    action: "payment",
                    member: profile.id,
                    termId: panel.termId,
                    amount: form.get("amount"),
                    paidOn: form.get("paidOn"),
                    method: form.get("method"),
                  },
                  () => {
                    setMessage("Payment recorded.");
                    setPanel({ kind: "profile", member: profile });
                  },
                );
              }}
            >
              <p>
                {profile.name} ·{" "}
                {planName(terms.find((t) => t.id === panel.termId)?.plan ?? "")}
              </p>
              <label>
                Amount received (₹)
                <input
                  name="amount"
                  inputMode="decimal"
                  required
                  pattern="[0-9]{1,7}(\.[0-9]{1,2})?"
                />
              </label>
              <label>
                Paid on
                <input
                  name="paidOn"
                  type="date"
                  required
                  min="2000-01-01"
                  max={today}
                />
              </label>
              <label>
                Payment method
                <select name="method" required defaultValue="">
                  <option disabled value="">
                    Select method
                  </option>
                  {paymentMethods.map((method) => (
                    <option key={method}>{method}</option>
                  ))}
                </select>
              </label>
              <button className="primary" disabled={busy}>
                Save payment
              </button>
            </form>
          )}
          {panel.kind === "manual" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void save(
                  { action: "manual", member: Number(f.get("member")) },
                  (r) => {
                    setMessage(
                      r.decision === "Granted"
                        ? r.name + " checked in."
                        : "Check-in denied · " + r.decision,
                    );
                    setPanel(null);
                  },
                );
              }}
            >
              <label>
                Member
                <select name="member" required defaultValue="">
                  <option value="" disabled>
                    Select a member
                  </option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {memberCode(m.id)}
                    </option>
                  ))}
                </select>
              </label>
              <button className="primary" disabled={busy}>
                <Activity size={17} />
                Record check-in
              </button>
            </form>
          )}
        </Dialog>
      )}
    </div>
  );
}
