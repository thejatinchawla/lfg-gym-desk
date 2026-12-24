"use client";
import StaffPanel from "./staff-panel";
import LoadingIndicator from "./loading-indicator";
import LfgBrand from "./lfg-brand";
import PaginatedRows from "./paginated-rows";
import { MemberPhotoCapture, MemberPortrait, uploadMemberPhoto } from "./member-photo";
import { browserAuth } from "../lib/supabase-browser";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { staffLabels, type Role } from "../lib/staff";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useMobileMenuFocus } from "./use-mobile-menu-focus";
import { useOverviewCheckInHighlight } from "./check-in-toast";
import { deskTabHref, type DeskTab } from "../lib/desk-navigation";
import {
  Activity,
  ArrowRight,
  ChartNoAxesCombined,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardList,
  CreditCard,
  DoorOpen,
  FingerprintPattern,
  LayoutDashboard,
  MapPin,
  Menu,
  Plus,
  Search,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  dateLabel,
  endOfTerm,
  feeExempt,
  memberCode,
  memberRoleLabels,
  memberRoles,
  membership,
  newTermPricePaise,
  plans,
  paymentMethods,
  paidPaise,
  shiftDay,
  termPaid,
  termListPricePaise,
  termPricePaise,
  termSettled,
  type Desk,
  type Entry,
  type Member,
  type MemberRole,
  type Term,
} from "../lib/gym";

const tabs = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Analytics", icon: ChartNoAxesCombined },
  { name: "Members", icon: Users },
  { name: "Subscriptions", icon: CreditCard },
  { name: "Finance", icon: CreditCard },
  { name: "Attendance", icon: ClipboardList },
  { name: "Door simulator", icon: FingerprintPattern },
  { name: "Staff & backup", icon: Users },
] as const;
type Tab = DeskTab;
type Panel = {
  kind: "create" | "edit" | "term" | "enroll" | "profile" | "delete" | "manual" | "payment" | "deletePayment";
  termId?: string;
  paymentId?: string;
  planId?: string;
  member?: Member;
  onboarding?: boolean;
};
const timeLabel = (at: string) =>
  new Date(at).toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
  });
const rupees = (n: number) =>
  "₹" +
  n.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: 2,
  });
const planName = (id: string) => {
  const plan = plans.find((p) => p.id === id);
  return plan ? plan.name + " · " + plan.months + " mo" : id;
};
const planLengths = [...new Set(plans.map((plan) => plan.months))];
const monthsByPlan = new Map(plans.map((plan) => [plan.id, plan.months]));
function Badge({ value }: { value: string }) {
  return (
    <span
      className={
        "badge " +
        (["Active", "Free access", "Granted", "Enrolled"].includes(value)
          ? "green"
          : value === "Payment pending" || value === "Scan pending"
            ? "amber"
          : value === "Scheduled"
            ? "blue"
            : "neutral")
      }
    >
      {value}
    </span>
  );
}
function SetupSteps({ current, free, done = false }: { current: 1 | 2 | 3 | 4; free: boolean; done?: boolean }) {
  const labels = free
    ? ["Member details", "No fee needed", "Fingerprint"]
    : ["Member details", "Subscription", "Payment", "Fingerprint"];
  return (
    <ol className="setup-steps" aria-label="Member setup progress">
      {labels.map((label, index) => (
        <li key={label} className={index + 1 < current || (index === labels.length - 1 && done) ? "complete" : index + 1 === current ? "current" : ""}>
          <span aria-hidden="true">{index + 1 < current || (index === labels.length - 1 && done) ? <Check size={14} /> : index + 1}</span>
          {label}
        </li>
      ))}
    </ol>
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
  page = false,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
  page?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (page) return;
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, [page]);
  if (page) return (
    <main className="member-workspace">
      <header className="member-workspace-header">
        <div><span className="kicker">LFG / MEMBER RECORD</span><h1>{title}</h1></div>
        <button onClick={close}><ArrowRight size={16} className="back-arrow" /> Back</button>
      </header>
      <div className="member-workspace-body">{children}</div>
    </main>
  );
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

export default function DeskApp({ role, memberPageId, initialAction, initialTermId, initialTab, analytics }: { role: Role; memberPageId?: number; initialAction?: "edit" | "term" | "enroll" | "payment" | "delete"; initialTermId?: string; initialTab?: Tab; analytics?: ReactNode }) {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const menuCloseRef = useRef<HTMLButtonElement>(null);
  const menuSidebarRef = useRef<HTMLElement>(null);
  const onMenuKeyDown = useMobileMenuFocus(menuSidebarRef, setMenuOpen);
  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    const trigger = menuTriggerRef.current;
    document.body.style.overflow = "hidden";
    menuCloseRef.current?.focus();
    const media = window.matchMedia("(max-width: 700px)");
    const onResize = () => { if (!media.matches) setMenuOpen(false); };
    media.addEventListener("change", onResize);
    return () => { document.body.style.overflow = previousOverflow; media.removeEventListener("change", onResize); trigger?.focus(); };
  }, [menuOpen]);
  const canManageMembers = role !== "finance";
  const canRecordPayments = role !== "front_desk";
  const canChangeAccess = role === "owner";
  const showPaymentAmounts = role !== "front_desk";
  const [desk, setDesk] = useState<Desk | null>(null);
  const tab = initialTab ?? (role === "finance" ? "Finance" : "Overview");
  useOverviewCheckInHighlight(!memberPageId && tab === "Overview");
  const [panel, setPanel] = useState<Panel | null>(memberPageId ? { kind: initialAction ?? "profile", termId: initialTermId, onboarding: initialAction === "term" || initialAction === "enroll" } : null),
    [search, setSearch] = useState(""),
    [filter, setFilter] = useState(""),
    [planLength, setPlanLength] = useState(""),
    [memberSort, setMemberSort] = useState("name-asc");
  const [message, setMessage] = useState(""),
    [failure, setFailure] = useState(""),
    [busy, setBusy] = useState(false);
  const [fingerprintWarning, setFingerprintWarning] = useState<Member | null>(null);
  const [arrivalEvents, setArrivalEvents] = useState<Entry[] | null>(null);
  const [arrivalHighlight, setArrivalHighlight] = useState<Entry | null>(null);
  const [arrivalError, setArrivalError] = useState(false);
  const [readerId, setReaderId] = useState(""),
    [last, setLast] = useState<Entry | null>(null);
  const [newMemberPhoto, setNewMemberPhoto] = useState<File | null>(null);
  const [attendancePendingOnly, setAttendancePendingOnly] = useState(false);
  const [termStartInput, setTermStart] = useState(""),
    [plan, setPlan] = useState(plans[0].id),
    [newRole, setNewRole] = useState<MemberRole>("member");
  const pending = useRef(false),
    retryKey = useRef<{ payload: string; key: string } | null>(null);
  const load = useCallback(async () => {
    setDesk(await api());
  }, []);
  useEffect(() => {
    if (tab === "Analytics") return;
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
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("gym-desk:changed", refresh);
    return () => {
      live = false;
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("gym-desk:changed", refresh);
    };
  }, [memberPageId, tab]);
  useEffect(() => {
    if (memberPageId || tab !== "Overview") return;
    let live = true;
    let inFlight = false;
    let queued = false;
    let newestId: string | null | undefined;
    const controller = new AbortController();
    const refreshArrivals = async () => {
      if (document.hidden) return;
      if (inFlight) { queued = true; return; }
      inFlight = true;
      try {
        const response = await fetch("/api/arrivals", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Could not check new arrivals.");
        const result = await response.json() as { entries: Entry[] };
        if (!live) return;
        const newest = result.entries[0];
        if (newestId !== undefined && newest && newest.id !== newestId && Date.now() - Date.parse(newest.at) < 120000) {
          setArrivalHighlight(newest);
        }
        newestId = newest?.id ?? null;
        setArrivalEvents(result.entries);
        setArrivalError(false);
      } catch {
        if (live && !controller.signal.aborted) setArrivalError(true);
      } finally {
        inFlight = false;
        if (queued && live) {
          queued = false;
          void refreshArrivals();
        }
      }
    };
    void refreshArrivals();
    window.addEventListener("gym-desk:changed", refreshArrivals);
    document.addEventListener("visibilitychange", refreshArrivals);
    return () => {
      live = false;
      controller.abort();
      window.removeEventListener("gym-desk:changed", refreshArrivals);
      document.removeEventListener("visibilitychange", refreshArrivals);
    };
  }, [memberPageId, tab]);
  useEffect(() => {
    if (!arrivalHighlight) return;
    const timer = setTimeout(() => setArrivalHighlight(null), 12000);
    return () => clearTimeout(timer);
  }, [arrivalHighlight]);
  useEffect(() => {
    if (panel?.kind !== "enroll") return;
    const id = panel.member?.id ?? memberPageId;
    if (!id) return;
    const controller = new AbortController();
    const refreshFingerprint = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch(`/api/members/${id}/fingerprint`, {
          cache: "no-store", signal: controller.signal,
        });
        if (!response.ok) return;
        const result = await response.json() as Pick<Member, "id" | "fingerprintEnrolled" | "fingerprintCheckedAt" | "fingerprintResetPending">;
        if (controller.signal.aborted) return;
        setDesk((current) => current && ({
          ...current,
          members: current.members.map((member) => member.id === result.id
            ? { ...member, fingerprintEnrolled: result.fingerprintEnrolled, fingerprintCheckedAt: result.fingerprintCheckedAt, fingerprintResetPending: result.fingerprintResetPending }
            : member),
        }));
      } catch {
        // The regular desk refresh remains available after a reconnect or focus.
      }
    };
    void refreshFingerprint();
    window.addEventListener("gym-desk:changed", refreshFingerprint);
    document.addEventListener("visibilitychange", refreshFingerprint);
    return () => {
      controller.abort();
      window.removeEventListener("gym-desk:changed", refreshFingerprint);
      document.removeEventListener("visibilitychange", refreshFingerprint);
    };
  }, [panel?.kind, panel?.member?.id, memberPageId]);
  function go(next: Tab) {
    setArrivalEvents(null);
    setArrivalHighlight(null);
    setArrivalError(false);
    setAttendancePendingOnly(false);
    if (!memberPageId) router.push(deskTabHref(next));
    setSearch("");
    setFilter("");
    setPlanLength("");
    setMessage("");
    setFailure("");
    setPanel(null);
  }
  function open(next: Panel) {
    if (!memberPageId && next.member?.id && next.kind !== "create" && next.kind !== "manual") {
      const query = new URLSearchParams();
      if (next.kind !== "profile") query.set("setup", next.kind);
      if (next.termId) query.set("term", next.termId);
      router.push(`/members/${next.member.id}${query.size ? `?${query}` : ""}`);
      return;
    }
    setMessage("");
    setFailure("");
    if (next.kind === "create") {
      setNewRole("member");
      setNewMemberPhoto(null);
    }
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
  async function save<T>(
    body: Record<string, unknown>,
    done: (result: T) => void | Promise<void>,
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
      const result = await api<T>({
        ...body,
        key: retryKey.current.key,
      });
      await done(result);
      retryKey.current = null;
      await load();
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Unable to save. Try again.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  function replaceFingerprint(member: Member) {
    if (!window.confirm(`Replace ${member.name}'s fingerprint? The K30 will remove the current finger before you enroll a new one. Door access will pause until the new finger is saved.`)) return;
    void save<{ queued: boolean }>(
      { action: "replaceFingerprint", member: member.id },
      () => {
        setPanel({ kind: "enroll", member: { ...member, fingerprintEnrolled: 0, fingerprintResetPending: 1 } });
        setMessage("Removing the old fingerprint from the K30. Wait for confirmation before scanning the new finger.");
      },
    );
  }
  const today = desk?.today || "";
  const members = desk?.members || [],
    terms = desk?.terms || [],
    events = desk?.entries || [];
  const payments = desk?.payments ?? [];
  const paidTermIds = desk?.paidTermIds ?? [];
  const status = (m: Member) => membership(m, terms, payments, today, paidTermIds);
  const pendingTerms = (m: Member) =>
    m.archivedAt || feeExempt(m.role) ? [] : terms.filter((t) => t.member === m.id && !termSettled(t, payments, paidTermIds));
  const fingerprintTerm = (m: Member) => terms.find((t) => t.member === m.id && t.start <= today && today < t.end)
    ?? terms.filter((t) => t.member === m.id && t.start > today).sort((a, b) => a.start.localeCompare(b.start))[0];
  const needsFingerprintWarning = (m: Member) => {
    const term = fingerprintTerm(m);
    return Boolean(!m.archivedAt && !feeExempt(m.role) && term && !term.fingerprintAccessApprovedAt && !termSettled(term, payments, paidTermIds));
  };
  const fingerprintAccessApproved = (m: Member) => Boolean(fingerprintTerm(m)?.fingerprintAccessApprovedAt);
  const outstanding = terms.filter((t) => {
    const member = members.find((m) => m.id === t.member);
    return member && !member.archivedAt && !feeExempt(member.role) && !termSettled(t, payments, paidTermIds);
  });
  const currentMembers = members.filter((m) => !m.archivedAt);
  const archivedCount = members.length - currentMembers.length;
  const visits = events.filter(
    (e) =>
      (e.source === "manual" && e.decision === "Granted") ||
      (e.source === "k30" && e.decision === "Recorded"),
  );
  const pendingMemberIds = attendancePendingOnly ? new Set(outstanding.map((term) => term.member)) : null;
  const attendanceBalances = new Map<number, number>();
  if (tab === "Attendance" && attendancePendingOnly && showPaymentAmounts) {
    for (const term of outstanding) {
      const paid = desk?.paidByTerm?.[term.id] ?? paidPaise(term.id, payments);
      const remaining = Math.max(0, termPricePaise(term) - paid);
      if (Number.isFinite(remaining) && remaining > 0) {
        attendanceBalances.set(term.member, (attendanceBalances.get(term.member) ?? 0) + remaining);
      }
    }
  }
  const attendance = tab === "Attendance" ? events.filter((entry) => (
    entry.source === "k30" || (entry.source === "manual" && entry.decision === "Granted")
  ) && (
    !pendingMemberIds || (entry.decision !== "Unknown ID" && pendingMemberIds.has(entry.readerId))
  )) : [];
  const todays = visits.filter((e) => e.day === today);
  const recentArrivals = arrivalEvents ?? todays.slice(0, 8);
  const lastCheckIn = arrivalEvents?.[0] && (!visits[0] || arrivalEvents[0].at > visits[0].at)
    ? arrivalEvents[0] : visits[0];
  const lastCheckInMember = members.find((member) => member.id === lastCheckIn?.readerId);
  const highlightedMember = members.find((member) => member.id === arrivalHighlight?.readerId);
  const active = currentMembers.filter((m) =>
    ["Active", "Free access"].includes(status(m)),
  ).length;
  const expiringSoon = currentMembers.flatMap((member) => {
    if (status(member) !== "Active") return [];
    const currentTerm = terms.find((term) =>
      term.member === member.id && term.start <= today && today < term.end && termSettled(term, payments, paidTermIds));
    if (!currentTerm || currentTerm.end > shiftDay(today, 2)) return [];
    const renewed = terms.some((term) =>
      term.member === member.id && term.start <= currentTerm.end && term.end > currentTerm.end && termSettled(term, payments, paidTermIds));
    return renewed ? [] : [{ member, term: currentTerm }];
  }).sort((a, b) => a.term.end.localeCompare(b.term.end) || a.member.name.localeCompare(b.member.name));
  const matches = (m: Member) =>
    [m.name, m.phone, memberCode(m.id), memberRoleLabels[m.role]]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase());
  const profile =
    members.find((m) => m.id === (panel?.member?.id ?? memberPageId)) || panel?.member;
  useEffect(() => {
    if (!memberPageId && panel?.kind === "profile" && panel.member?.id) {
      router.push(`/members/${panel.member.id}`);
    }
  }, [memberPageId, panel, router]);
  const profileSync = profile && desk?.deviceSync?.[profile.id];
  const paymentTerm = terms.find((term) => term.id === panel?.termId);
  const selectedPayment = payments.find((payment) => payment.id === panel?.paymentId && payment.termId === panel?.termId);
  const paymentPlanId = paymentTerm?.plan ?? panel?.planId;
  const paymentBalancePaise = panel?.termId && paymentPlanId
    ? Math.max(0, (paymentTerm ? termPricePaise(paymentTerm) : newTermPricePaise(paymentPlanId, today)) - paidPaise(panel.termId, payments))
    : null;
  const latestTermEnd = memberPageId && panel?.kind === "term" && desk
    ? desk.terms.filter((term) => term.member === memberPageId).map((term) => term.end).sort().pop()
    : undefined;
  const termStart = termStartInput || (memberPageId && panel?.kind === "term" && desk
    ? latestTermEnd && latestTermEnd > desk.today ? latestTermEnd : desk.today
    : "");
  const resumeMessage = (member: Member) => {
    const next = membership({ ...member, paused: 0 }, terms, payments, today, paidTermIds);
    if (next === "Payment due") return fingerprintAccessApproved(member)
      ? "Member resumed. Fingerprint access follows the approval for this subscription on the next K30 sync. The balance is still due."
      : "Member resumed. Confirm fingerprint access or record full payment to enable the K30 fingerprint.";
    if (next === "Scheduled") return "Member resumed. Access starts when the paid subscription begins.";
    if (next !== "Active" && next !== "Free access") return "Member resumed. An active paid subscription is required for access.";
    if (!member.fingerprintEnrolled) return "Member resumed. Enroll their fingerprint on the K30 before it can work.";
    return "Member resumed. The K30 will restore the fingerprint on the next sync.";
  };
  function eventList(list: Entry[], mode: "attendance" | "simulation") {
    const simulation = mode === "simulation";
    const rolesByReaderId = new Map(members.map((member) => [member.id, member.role]));
    return list.length ? (
      <PaginatedRows rows={list} label={simulation ? "Simulated scans pages" : "Check-in history pages"}
        key={simulation ? "simulation" : String(attendancePendingOnly)}>{(pageRows) => <div className="entries">
        {pageRows.map((e) => {
          const accessRole = simulation || e.decision === "Unknown ID" ? undefined : rolesByReaderId.get(e.readerId);
          const balance = simulation ? undefined : attendanceBalances.get(e.readerId);
          return (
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
                  {memberCode(e.readerId)}{accessRole && ` · ${memberRoleLabels[accessRole]}`} · {!simulation && e.day === today ? "Today" : dateLabel(e.day)}
                </small>
              </div>
              {simulation ? <Badge value={e.decision} /> : <span className="chip">{e.source === "k30" ? "K30" : "Staff check-in"}</span>}
              {balance !== undefined && <Badge value={`${rupees(balance / 100)} due`} />}
              <span className="muted mono">{timeLabel(e.at)}</span>
            </div>
          );
        })}
      </div>}</PaginatedRows>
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
    const fingerprintPendingCount = currentMembers.filter((member) => !member.fingerprintEnrolled).length;
    const showingArchived = filter === "Archived";
    const listedCount = showingArchived ? archivedCount : currentMembers.length;
    const latestTermByMember = new Map<number, Term>();
    for (const term of terms) {
      if (!latestTermByMember.has(term.member)) latestTermByMember.set(term.member, term);
    }
    const filtered = members.filter((m) => matches(m) && (
      !planLength || (!feeExempt(m.role) && monthsByPlan.get(latestTermByMember.get(m.id)?.plan ?? "") === Number(planLength))
    ) && (
      filter === "Payment pending" ? pendingTerms(m).length > 0
      : filter === "Fingerprint pending" ? !m.archivedAt && !m.fingerprintEnrolled
      : filter ? status(m) === filter : !m.archivedAt
    )).sort((a, b) => {
      if (memberSort === "id-asc") return a.id - b.id;
      if (memberSort === "id-desc") return b.id - a.id;
      const byName = a.name.localeCompare(b.name, "en-IN", { sensitivity: "base" });
      return (memberSort === "name-desc" ? -byName : byName) || a.id - b.id;
    });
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
            <option value="">Current members</option>
            {[
              "Active",
              "Payment due",
              "Payment pending",
              "Fingerprint pending",
              "Free access",
              "Expired",
              "Paused",
              "Scheduled",
              "No subscription",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
            <option value="Archived">Archived ({archivedCount})</option>
          </select>
          <select aria-label="Filter by plan length" value={planLength} onChange={(event) => setPlanLength(event.target.value)}>
            <option value="">All plan lengths</option>
            {planLengths.map((months) => <option key={months} value={months}>
              {months === 12 ? "Yearly (12 months)" : months === 1 ? "1 month" : `${months} months`}
            </option>)}
          </select>
          <select aria-label="Sort members" value={memberSort} onChange={(event) => setMemberSort(event.target.value)}>
            <option value="name-asc">Name A–Z</option>
            <option value="name-desc">Name Z–A</option>
            <option value="id-asc">Reader ID: low to high</option>
            <option value="id-desc">Reader ID: high to low</option>
          </select>
        </div>
        <div className="member-list-summary" aria-live="polite">
          <span>Showing <strong>{filtered.length}</strong> of <strong>{listedCount}</strong> {showingArchived ? "archived" : "current"} members</span>
          <button type="button" className="plain" onClick={() => setFilter("Fingerprint pending")}>{fingerprintPendingCount} fingerprint{fingerprintPendingCount === 1 ? "" : "s"} pending</button>
        </div>
        {filtered.length ? (
          <PaginatedRows rows={filtered} label={subscription ? "Subscriptions pages" : "Members pages"}
            key={JSON.stringify([subscription, search, filter, planLength, memberSort])}>{(pageRows) => <div className="scroll">
            <table className={subscription ? "subscription-table" : undefined}>
              <thead>
                <tr>
                  <th>Member</th>
                  <th>{subscription ? "Latest subscription" : "Contact"}</th>
                  {subscription && showPaymentAmounts && <><th className="money-cell">Paid</th><th className="money-cell">Remaining</th></>}
                  <th>Status</th>
                  <th>Fingerprint</th>
                  <th>Action</th>
                  {subscription && showPaymentAmounts && <th>Payment</th>}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((m) => {
                  const latest = latestTermByMember.get(m.id);
                  const pendingTerm = pendingTerms(m).at(-1);
                  const amountPaid = latest ? desk?.paidByTerm?.[latest.id] ?? paidPaise(latest.id, payments) : 0;
                  const remainingPaise = latest ? Math.max(0, termPricePaise(latest) - amountPaid) : 0;
                  return (
                    <tr key={m.id}>
                      <td><div className="member-list-identity">
                        <MemberPortrait key={m.photoUpdatedAt ?? "none"} member={m} small />
                        <span><button className="plain" onClick={() => open({ kind: "profile", member: m })}>{m.name}</button>
                        <small>{memberCode(m.id)} · {memberRoleLabels[m.role]}</small></span>
                      </div></td>
                      <td>
                        {subscription ? (
                          feeExempt(m.role) ? (
                            "No subscription required"
                          ) : latest ? (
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
                      {subscription && showPaymentAmounts && <>
                        <td className="money-cell">{latest && !feeExempt(m.role) ? rupees(amountPaid / 100) : "—"}</td>
                        <td className="money-cell">{latest && !feeExempt(m.role) ? rupees(remainingPaise / 100) : "—"}</td>
                      </>}
                      <td>
                        <Badge value={status(m) === "Payment due" ? "Payment pending" : status(m)} />
                        {pendingTerm && status(m) !== "Payment due" && <> <Badge value="Payment pending" /></>}
                      </td>
                      <td><Badge value={m.archivedAt ? "Archived" : m.fingerprintEnrolled ? "Enrolled" : "Scan pending"} /></td>
                      <td>
                        {navAction(
                          pendingTerm && canRecordPayments
                            ? "Record payment"
                            : subscription && !m.archivedAt && !feeExempt(m.role)
                            ? latest
                              ? "Renew"
                              : "Add plan"
                            : "View",
                          () =>
                            open({
                              kind: pendingTerm && canRecordPayments ? "payment" : subscription && !m.archivedAt && !feeExempt(m.role) ? "term" : "profile",
                              member: m,
                              termId: pendingTerm?.id,
                            }),
                        )}
                      </td>
                      {subscription && showPaymentAmounts && <td>{latest && !feeExempt(m.role) ? (
                          <button
                            type="button"
                            className={`payment-state ${remainingPaise === 0 ? "payment-state-paid" : "payment-state-due"}`}
                            onClick={() => open(remainingPaise > 0 && canRecordPayments
                              ? { kind: "payment", member: m, termId: latest.id }
                              : { kind: "profile", member: m })}
                          >
                            {remainingPaise === 0 ? <><Check size={15} aria-hidden="true" /> Fully paid</> : `${rupees(remainingPaise / 100)} remaining`}
                          </button>
                      ) : "—"}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>}</PaginatedRows>
        ) : (
          <Empty
            title={
              listedCount ? "No matching members" : showingArchived ? "No archived members" : "No current members"
            }
          >
            {showingArchived || listedCount
              ? "Try another name, status, or plan length."
              : navAction("Add a member", () =>
                  open({ kind: "create" }),
                )}
          </Empty>
        )}
      </section>
    );
  }
  return (
    <div className="shell">
      {busy && <LoadingIndicator label="Updating gym records…" floating />}
      <div className="mobile-header">
        <button ref={menuTriggerRef} type="button" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="desk-sidebar" onClick={() => setMenuOpen(true)}><Menu size={21} /><span>Menu</span></button>
        <strong className="lfg-wordmark"><LfgBrand /></strong>
      </div>
      {menuOpen && <button className="mobile-scrim" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}
      <aside id="desk-sidebar" ref={menuSidebarRef} className={`app-sidebar${menuOpen ? " open" : ""}`} onKeyDown={onMenuKeyDown}>
        <button ref={menuCloseRef} className="mobile-menu-close" type="button" aria-label="Close menu" onClick={() => setMenuOpen(false)}><X size={20} /></button>
        <div className="brand">
          <strong className="lfg-wordmark"><LfgBrand /></strong>
        </div>
        <div className="location">
          <MapPin size={16} /> Boisar
        </div>
        <nav aria-label="Main navigation">
          {tabs
            .filter((t) => {
              if (role === "finance") return t.name === "Finance";
              if (role === "front_desk")
                return t.name !== "Finance" && t.name !== "Staff & backup" && t.name !== "Analytics";
              return true;
            })
            .map((t) => (
              <button
                aria-current={(memberPageId ? t.name === (role === "finance" ? "Finance" : "Members") : tab === t.name) ? "page" : undefined}
                className={(memberPageId ? t.name === (role === "finance" ? "Finance" : "Members") : tab === t.name) ? "selected" : ""}
                key={t.name}
                onClick={() => { setMenuOpen(false); if (memberPageId) router.push(deskTabHref(t.name)); else go(t.name); }}
              >
                <t.icon size={18} />
                {t.name}
              </button>
            ))}
          {role === "owner" && <Link href="/supplements" onClick={() => setMenuOpen(false)}>Supplements</Link>}
        </nav>
        <div className="aside-foot">
          <span className="dot" /> Front desk{" "}
          <small>Lucky’s Fitness Gym · {staffLabels[role]}</small>
          <Link href="/account" onClick={() => setMenuOpen(false)}>Account settings</Link>
          <button type="button" onClick={async () => {
            setMenuOpen(false);
            await browserAuth().auth.signOut();
            router.replace("/login");
            router.refresh();
          }}>Sign out</button>
        </div>
      </aside>
      {!memberPageId && <main>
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
              {tab === "Overview" || tab === "Analytics" ? "LFG / OPERATIONS" : "LFG / FRONT DESK"}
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
                  disabled={!currentMembers.length}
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
          {tab === "Analytics" ? analytics : !desk ? (
            <div className="card empty"><LoadingIndicator label="Loading gym records…" /></div>
          ) : (
            <>
              {tab === "Overview" && (
                <>
                  <section className="stats">
                    {[
                      {
                        label: "Total members",
                        value: currentMembers.length,
                        Icon: Users,
                        tab: "Members",
                      },
                      {
                        label: "Active access",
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
                  {arrivalHighlight && (
                    <section className="arrival-highlight" role="status">
                      {highlightedMember ? <MemberPortrait member={highlightedMember} /> : <span className="avatar" aria-hidden="true">?</span>}
                      <div className="arrival-highlight-details">
                        <span className="kicker">Just checked in</span>
                        <h2>{highlightedMember?.name ?? arrivalHighlight.name}</h2>
                        <p>{memberCode(arrivalHighlight.readerId)}{highlightedMember?.phone ? ` · ${highlightedMember.phone}` : ""} · {timeLabel(arrivalHighlight.at)}</p>
                        {highlightedMember && <button className="plain" onClick={() => open({ kind: "profile", member: highlightedMember })}>View member profile</button>}
                      </div>
                      <button className="icon" aria-label="Dismiss new check-in" onClick={() => setArrivalHighlight(null)}><X size={18} /></button>
                    </section>
                  )}
                  <section className="card last-checkin-card">
                    <div className="row pad">
                      <div>
                        <h2>Last check-in</h2>
                        <p>Most recent member arrival</p>
                      </div>
                      {navAction("View attendance", () => go("Attendance"))}
                    </div>
                    {lastCheckIn ? (
                      <div className="last-checkin-details">
                        {lastCheckInMember ? <MemberPortrait member={lastCheckInMember} /> : <span className="avatar" aria-hidden="true">?</span>}
                        <div className="last-checkin-member">
                          {lastCheckInMember
                            ? <button className="plain" onClick={() => open({ kind: "profile", member: lastCheckInMember })}>{lastCheckInMember.name}</button>
                            : <strong>{lastCheckIn.name}</strong>}
                          <small>{memberCode(lastCheckIn.readerId)} · {lastCheckIn.source === "k30" ? "K30 Pro" : "Staff check-in"}</small>
                        </div>
                        <div className="arrival-meta">
                          <strong>{timeLabel(lastCheckIn.at)}</strong>
                          <small>{dateLabel(lastCheckIn.day)}</small>
                        </div>
                      </div>
                    ) : <Empty title="No check-ins yet">The latest member check-in will appear here.</Empty>}
                  </section>
                  <section className="card arrivals-card">
                    <div className="row pad">
                      <div>
                        <h2>Today’s arrivals</h2>
                        <p>{arrivalError ? "Live updates paused. Retrying…" : "Members who checked in today"}</p>
                      </div>
                      {navAction("View attendance", () => go("Attendance"))}
                    </div>
                    {recentArrivals.length ? (
                      <div className="arrival-list">
                        {recentArrivals.map((entry) => {
                          const member = members.find((item) => item.id === entry.readerId);
                          return (
                            <div className="arrival" key={entry.id}>
                              {member ? <MemberPortrait member={member} small /> : <span className="avatar" aria-hidden="true">?</span>}
                              <div className="arrival-details">
                                {member
                                  ? <button className="plain" onClick={() => open({ kind: "profile", member })}>{member.name}</button>
                                  : <strong>{entry.name}</strong>}
                                <small>{memberCode(entry.readerId)}{member?.phone ? ` · ${member.phone}` : ""}</small>
                              </div>
                              <div className="arrival-meta">
                                <strong>{timeLabel(entry.at)}</strong>
                                <small>{entry.source === "k30" ? "K30 Pro" : "Staff check-in"}</small>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : <Empty title="No check-ins today">New arrivals will appear here after a check-in is recorded.</Empty>}
                  </section>
                  <section className="card expiry-card">
                    <div className="row pad">
                      <div>
                        <h2>Memberships expiring in 2 days</h2>
                        <p>{expiringSoon.length} member{expiringSoon.length === 1 ? "" : "s"} with access ending soon</p>
                      </div>
                      {navAction("View subscriptions", () => go("Subscriptions"))}
                    </div>
                    {expiringSoon.length ? (
                      <div className="expiry-list">
                        {expiringSoon.map(({ member, term }) => (
                          <div className="expiry-row" key={member.id}>
                            <MemberPortrait member={member} small />
                            <div className="arrival-details">
                              <button className="plain" onClick={() => open({ kind: "profile", member })}>{member.name}</button>
                              <small>{memberCode(member.id)} · {planName(term.plan)}</small>
                            </div>
                            <strong>Last day {dateLabel(shiftDay(term.end, -1))}</strong>
                            <button className="link" onClick={() => open({ kind: "term", member })}>Renew <ArrowRight size={15} /></button>
                          </div>
                        ))}
                      </div>
                    ) : <Empty title="No memberships expiring soon">No active paid memberships end in the next 2 days.</Empty>}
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
                </>
              )}
              {tab === "Staff & backup" && role === "owner" && <StaffPanel />}
              {tab === "Members" && memberList(false)}
              {tab === "Subscriptions" && memberList(true)}
              {tab === "Finance" && (
                <div className="finance-stack">
                {role === "owner" && <section className="card pad finance-report-card">
                  <div className="finance-report-intro">
                    <span className="finance-report-icon" aria-hidden="true"><CalendarDays size={24} /></span>
                    <div><h2>Monthly finances</h2><p>See what came in, what went out, and what’s left each month.</p></div>
                  </div>
                  <Link className="finance-report-action" href="/finance/monthly">
                    Open monthly report <ArrowRight size={17} aria-hidden="true" />
                  </Link>
                </section>}
                <section className="card finance-ledger">
                  <div className="pad finance-ledger-heading">
                    <h2>Pending payments</h2>
                    <strong className="finance-ledger-total finance-ledger-due">{outstanding.length} subscription{outstanding.length === 1 ? "" : "s"}</strong>
                  </div>
                  {outstanding.length ? (
                    <PaginatedRows rows={outstanding} label="Pending payments pages">{(pageRows) => <div className="scroll"><table>
                      <thead><tr><th>Member</th><th>Plan</th><th>Balance due</th><th>Action</th></tr></thead>
                      <tbody>{pageRows.map((term) => {
                        const member = members.find((m) => m.id === term.member)!;
                        return <tr key={term.id}>
                          <td>{member.name}<small>{memberCode(member.id)}</small></td>
                          <td>{planName(term.plan)}<small>Starts {dateLabel(term.start)}</small></td>
                          <td className="finance-balance">{rupees(Math.max(0, termPricePaise(term) - paidPaise(term.id, payments)) / 100)}</td>
                          <td>{canRecordPayments && navAction("Record payment", () => open({ kind: "payment", member, termId: term.id }))}</td>
                        </tr>;
                      })}</tbody>
                    </table></div>}</PaginatedRows>
                  ) : <Empty title="No payments pending">All recorded subscriptions are paid in full.</Empty>}
                </section>
                <section className="card finance-ledger">
                  <div className="pad finance-ledger-heading">
                    <h2>Membership payments</h2>
                    <strong className="finance-ledger-total">
                      {rupees(
                        payments.reduce((sum, p) => sum + p.amountPaise, 0) /
                          100,
                      )}{" "}
                      recorded
                    </strong>
                  </div>
                  {payments.length ? (
                    <PaginatedRows rows={payments} label="Membership payments pages">{(pageRows) => <div className="scroll">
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
                          {pageRows.map((payment) => {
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
                    </div>}</PaginatedRows>
                  ) : (
                    <Empty title="No payments recorded">
                      Open a member profile and select Record payment on a
                      subscription.
                    </Empty>
                  )}
                </section>
                </div>
              )}
              {tab === "Attendance" && (
                <section className="card">
                  <div className="tools">
                    <h2>Check-in history</h2>
                    <span className="muted">Today: <strong>{attendance.filter((entry) => entry.day === today).length}</strong></span>
                    <button type="button" aria-pressed={attendancePendingOnly}
                      className={attendancePendingOnly ? "primary" : undefined}
                      onClick={() => setAttendancePendingOnly((selected) => !selected)}>
                      Payment pending only
                    </button>
                  </div>
                  {attendancePendingOnly && !attendance.length
                    ? <Empty title="No matching check-ins">No members with a pending payment have a recorded check-in.</Empty>
                    : eventList(attendance, "attendance")}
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
                        Check the app’s access rules with a numeric reader ID. This checks payment of the listed or agreed price,
                        pause status, and recorded fingerprint enrollment. It does not scan the K30 or unlock a door.
                        Granted results appear under simulated check-ins.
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
                          {currentMembers.map((m) => (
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
                            ? "Simulation passed"
                            : "Simulation blocked"
                          : "Ready to scan"}
                      </h2>
                      <p>
                        {last
                          ? last.name +
                            " · " +
                            (last.decision === "Granted"
                              ? "Eligible by app rules · no device action"
                              : last.decision + " · no device action")
                          : "Waiting for a reader ID."}
                      </p>
                    </section>
                  </div>
                  <section className="card">
                    <h2 className="pad">Scan history</h2>
                    {eventList(
                      events.filter((e) => e.source === "simulated"),
                      "simulation",
                    )}
                  </section>
                </>
              )}
            </>
          )}
        </div>
      </main>}
      {memberPageId && !desk && <main className="member-workspace"><LoadingIndicator label="Loading member record…" /></main>}
      {memberPageId && desk && !profile && <main className="member-workspace"><h1>Member not found</h1><p>This member may have been deleted.</p><Link href="/">Back to LFG Fitness</Link></main>}
      {fingerprintWarning && (
        <Dialog title="Membership fee pending" close={() => setFingerprintWarning(null)}>
          {canChangeAccess ? <>
            <p>{fingerprintWarning.name} has not paid the full membership fee. Confirming will allow their fingerprint to work on the K30 during this subscription once it is saved, even while the balance is unpaid.</p>
            <p>The unpaid balance will remain visible. A paused, expired, or not yet active subscription will still prevent door access.</p>
          </> : <p>{fingerprintWarning.name} has a payment pending. You can set up their fingerprint, but the owner must approve access or record full payment before it works at the door.</p>}
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => setFingerprintWarning(null)}>Cancel</button>
            <button type="button" className="primary" disabled={busy} onClick={() => {
              const member = fingerprintWarning;
              if (!canChangeAccess) {
                setFingerprintWarning(null);
                open({ kind: "enroll", member });
                return;
              }
              const term = fingerprintTerm(member);
              if (!term) return;
              void save<{ approved: boolean }>({ action: "approveFingerprintAccess", member: member.id, termId: term.id }, () => {
                setFingerprintWarning(null);
                open({ kind: "enroll", member });
                setMessage("Fingerprint access approved for this subscription. The K30 is updating now.");
              });
            }}>{canChangeAccess ? "Confirm fingerprint access" : "Continue setup"}</button>
          </div>
        </Dialog>
      )}
      {panel && desk && (panel.kind !== "profile" || Boolean(memberPageId)) && (
        <Dialog
          page={Boolean(memberPageId)}
          title={
            panel.kind === "create"
              ? "Add member"
              : panel.kind === "edit"
                ? "Edit member"
                : panel.kind === "term"
                  ? "Add subscription"
                  : panel.kind === "enroll"
                    ? "Fingerprint setup"
                  : panel.kind === "delete"
                    ? "Delete member"
                  : panel.kind === "deletePayment"
                    ? "Remove payment record"
                  : panel.kind === "manual"
                    ? "Staff check-in"
                    : panel.kind === "payment"
                      ? "Record payment"
                      : profile?.name || "Member"
          }
          close={() => {
            if (!busy) {
              if (memberPageId) {
                if (panel.kind === "profile") router.push("/");
                else setPanel({ kind: "profile" });
              } else setPanel(null);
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
                    ...(role === "owner" ? {
                      birthDate: f.get("birthDate"),
                      whatsappOptIn: Boolean(profile?.whatsappOptIn),
                      birthdayOptIn: Boolean(profile?.birthdayOptIn),
                    } : {}),
                    memberRole: role === "owner" ? f.get("memberRole") : profile?.role ?? "member",
                    member: profile?.id,
                  },
                  async (r: { id: number }) => {
                    const memberRole = (role === "owner" ? String(f.get("memberRole")) : profile?.role ?? "member") as MemberRole;
                    const savedMember: Member = {
                      id: r.id,
                      name: String(f.get("name")),
                      phone: String(f.get("phone")),
                      birthDate: String(f.get("birthDate")) || null,
                      whatsappOptIn: profile?.whatsappOptIn || 0,
                      birthdayOptIn: profile?.birthdayOptIn || 0,
                      role: memberRole,
                      paused: profile?.paused || 0,
                      archivedAt: null,
                      fingerprintEnrolled: profile?.fingerprintEnrolled || 0,
                      fingerprintCheckedAt: profile?.fingerprintCheckedAt || null,
                      photoUpdatedAt: profile?.photoUpdatedAt || null,
                    };
                    if (panel.kind === "create") {
                      if (newMemberPhoto) {
                        try {
                          savedMember.photoUpdatedAt = await uploadMemberPhoto(savedMember.id, newMemberPhoto);
                        } catch (cause) {
                          throw new Error(`Member saved, but the photo failed: ${cause instanceof Error ? cause.message : "try again"}. Select Save member again to retry.`);
                        }
                      }
                      setNewMemberPhoto(null);
                      router.push(`/members/${savedMember.id}?setup=${feeExempt(memberRole) ? "enroll" : "term"}`);
                    } else {
                      setPanel({ kind: "profile", member: savedMember });
                      setMessage("Member updated.");
                    }
                  },
                );
              }}
            >
              {panel.kind === "create" && <SetupSteps current={1} free={feeExempt(newRole)} />}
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
              {role === "owner" && <label>
                Date of birth (optional)
                <input type="date" name="birthDate" max={desk.today} defaultValue={profile?.birthDate ?? ""} />
              </label>}
              {panel.kind === "create" && <label>
                Client photo (optional)
                <input type="file" accept="image/*" capture="environment" onChange={(event) => setNewMemberPhoto(event.target.files?.[0] ?? null)} />
                <small>On mobile, tap to use the camera. The photo appears on the member page after saving.</small>
              </label>}
              {role === "owner" && <label>
                Access role
                <select
                  name="memberRole"
                  defaultValue={profile?.role ?? "member"}
                  onChange={(event) => setNewRole(event.target.value as MemberRole)}
                >
                  {memberRoles.map((memberRole) => (
                    <option key={memberRole} value={memberRole}>
                      {memberRoleLabels[memberRole]}
                    </option>
                  ))}
                </select>
              </label>}
              <button className="primary" disabled={busy}>
                <UserPlus size={16} />
                Save member
              </button>
            </form>
          )}
          {panel.kind === "profile" && profile && (
            <>
              <section className="member-hero">
                <MemberPortrait key={profile.photoUpdatedAt ?? "none"} member={profile} />
                <div className="member-hero-details">
              <div className="row detail">
                <span className="mono">{memberCode(profile.id)}</span>
                <Badge value={status(profile) === "Payment due" ? "Payment pending" : status(profile)} />
                {pendingTerms(profile).length > 0 && status(profile) !== "Payment due" && <Badge value="Payment pending" />}
              </div>
              <p>
                Reader ID <b>{profile.id}</b>
                {" · " + memberRoleLabels[profile.role]}
                {profile.phone && " · " + profile.phone}
                {role === "owner" && profile.birthDate && " · Born " + dateLabel(profile.birthDate)}
              </p>
              {canManageMembers && (canChangeAccess || profile.role === "member") && !profile.archivedAt && <MemberPhotoCapture member={profile} onSaved={load} />}
                </div>
              </section>
              <div className="member-grid">
              <section className="member-card">
                <div className="member-card-heading"><span className="kicker">01 / ACCESS</span><h2>Fingerprint & door</h2></div>
              {!profile.archivedAt && (
                <p>
                  Fingerprint: <b>{profile.fingerprintResetPending ? "Removing old fingerprint" : profile.fingerprintEnrolled ? needsFingerprintWarning(profile) ? canChangeAccess ? "Recorded; confirm access while payment is due" : "Recorded; owner approval needed" : "Enrolled on K30" : "Waiting for enrollment"}</b>
                  {profile.fingerprintCheckedAt && " · Last checked " + timeLabel(profile.fingerprintCheckedAt)}
                </p>
              )}
              <div className="sync-state" role="status">
                <strong>K30 sync: {profile.fingerprintResetPending ? "Removing old fingerprint"
                  : profileSync?.state === "current" ? "Up to date"
                  : profileSync?.state === "failed" ? "Failed"
                  : profileSync?.state === "pending" ? "Change pending"
                  : profileSync?.state === "unseen" ? "Waiting for device user"
                  : "Bridge unavailable"}</strong>
                <small>{profile.fingerprintResetPending
                  ? "Wait for the bridge to confirm removal before enrolling the new finger."
                  : profileSync?.state === "failed"
                  ? "Check the K30 bridge and retry the sync."
                  : profileSync?.state === "pending"
                    ? "The latest member access change has not been confirmed by the K30."
                    : profileSync?.state === "unseen"
                      ? "Create this reader ID on the K30 and keep the bridge running."
                      : profileSync?.state === "disabled"
                        ? "Configure and run the K30 bridge to sync access."
                        : "The K30 confirmed the current access settings."}</small>
                {profileSync?.confirmedAt && <small>Last confirmed: {new Date(profileSync.confirmedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</small>}
              </div>
              {profile.archivedAt && (
                <p>
                  Archived on {new Date(profile.archivedAt).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}.
                  Attendance, subscriptions, and payments are preserved.
                </p>
              )}
              </section>
              <section className="member-card">
                <div className="member-card-heading"><span className="kicker">02 / MANAGE</span><h2>Member actions</h2></div>
              {canManageMembers && (
                <div className="actions">
                  {!profile.archivedAt && !feeExempt(profile.role) && (
                    <button
                      className="primary"
                      onClick={() => open({ kind: "term", member: profile })}
                    >
                      Add subscription
                    </button>
                  )}
                  {!profile.archivedAt && (canChangeAccess || profile.role === "member") && (
                    <button onClick={() => open({ kind: "edit", member: profile })}>
                      Edit details
                    </button>
                  )}
                  {!profile.archivedAt && (canChangeAccess || profile.role === "member") &&
                    (feeExempt(profile.role) || terms.some((term) => term.member === profile.id)) && (
                      <button onClick={() => needsFingerprintWarning(profile) ? setFingerprintWarning(profile) : open({ kind: "enroll", member: profile })}>
                        {profile.fingerprintEnrolled ? "View fingerprint setup" : "Set up fingerprint"}
                      </button>
                    )}
                  {canChangeAccess && !profile.archivedAt && Boolean(profile.fingerprintEnrolled) && (
                    <button disabled={busy || Boolean(profile.fingerprintResetPending)} onClick={() => replaceFingerprint(profile)}>
                      Replace fingerprint
                    </button>
                  )}
                  {canChangeAccess && !profile.archivedAt && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        save(
                          {
                            action: "pause",
                            member: profile.id,
                            paused: !profile.paused,
                          },
                          () => setMessage(profile.paused
                            ? resumeMessage(profile)
                            : "Member paused. The K30 will remove the fingerprint on the next sync."),
                        )
                      }
                    >
                      {profile.paused ? "Resume" : "Pause"} access
                    </button>
                  )}
                  {canChangeAccess && <button
                    disabled={busy}
                    onClick={() => {
                      if (
                        !profile.archivedAt &&
                        !window.confirm(`Archive ${profile.name}? Their K30 fingerprint access will be blocked on the next sync. Their records will be kept.`)
                      ) return;
                      void save(
                        { action: "archive", member: profile.id, archived: !profile.archivedAt },
                        () => setMessage(
                          profile.archivedAt
                            ? "Member restored. K30 access follows their role, agreed payment, fingerprint enrollment, and pause status on the next sync."
                            : "Member archived. The K30 will remove their fingerprint on the next sync.",
                        ),
                      );
                    }}
                  >
                    {profile.archivedAt ? "Restore member" : "Archive member"}
                  </button>}
                  {role === "owner" && (
                    <button className="danger-outline" onClick={() => open({ kind: "delete", member: profile })}>
                      Delete member
                    </button>
                  )}
                </div>
              )}
              {!canManageMembers && <p>Payment records are available in the subscription section.</p>}
              </section>
              <section className="member-card member-card-wide">
              <div className="member-card-heading"><span className="kicker">03 / {showPaymentAmounts ? "BILLING" : "SUBSCRIPTION"}</span>
              <h3>Subscription history</h3>
              </div>
              {terms
                .filter((t) => t.member === profile.id)
                .map((t) => (
                  <div className="history" key={t.id}>
                    <strong>{planName(t.plan)}</strong>
                    <small>
                      {dateLabel(t.start)} – {dateLabel(shiftDay(t.end, -1))}
                    </small>
                    {canChangeAccess && !profile.archivedAt && !feeExempt(profile.role) && t.start > today && (
                      <button
                        className="plain"
                        disabled={busy}
                        onClick={() =>
                          save(
                            {
                              action: "startNow",
                              member: profile.id,
                              termId: t.id,
                            },
                            () =>
                              setMessage(
                                "Subscription starts today. K30 access requires payment of the listed or agreed price, an enrolled fingerprint, and resumed access.",
                              ),
                          )
                        }
                      >
                        Start today
                      </button>
                    )}
                    {canRecordPayments && (
                      <>
                        <small>{rupees(paidPaise(t.id, payments) / 100)} of {rupees(termPricePaise(t) / 100)} {t.agreedPricePaise === null ? "recorded" : "agreed price recorded"}
                          {t.agreedPricePaise !== null && ` · ${rupees((termListPricePaise(t) - t.agreedPricePaise) / 100)} discount`}
                          {!termPaid(t, payments) && ` · ${rupees(Math.max(0, termPricePaise(t) - paidPaise(t.id, payments)) / 100)} due before access`}
                        </small>
                        {!profile.archivedAt && !feeExempt(profile.role) && !termPaid(t, payments) && (
                          <div className="subscription-payment-actions">
                            <button className="plain" onClick={() => open({ kind: "payment", member: profile, termId: t.id })}>Record payment</button>
                            <button className="primary" disabled={busy || paidPaise(t.id, payments) === 0} onClick={() => void save<{ paid: boolean; agreedPricePaise?: number; alreadyPaid?: boolean; welcome?: string }>(
                              { action: "markFullyPaid", member: profile.id, termId: t.id },
                              (result) => setMessage(result.alreadyPaid
                                ? "This subscription is already fully paid. The member page has been refreshed."
                                : `Agreed price set to ${rupees((result.agreedPricePaise ?? 0) / 100)} using payments already recorded. No new payment was added. K30 access updates on the next successful sync.${result.welcome === "sent" ? " WhatsApp welcome sent." : result.welcome === "failed" ? " WhatsApp welcome could not be sent." : result.welcome === "unconfigured" ? " WhatsApp welcome is not configured." : ""}`),
                            )}>Fully paid</button>
                            <small>After recording the discounted amount, choose Fully paid to accept it as the agreed price. No extra payment is added.</small>
                          </div>
                        )}
                        <div className="member-payments">
                          {payments.filter((payment) => payment.termId === t.id).map((payment) => (
                            <div className="member-payment" key={payment.id}>
                              <span><strong>{rupees(payment.amountPaise / 100)}</strong><small>{payment.method} · {dateLabel(payment.paidOn)}</small></span>
                              <button className="plain danger-text" onClick={() => open({ kind: "deletePayment", member: profile, termId: t.id, paymentId: payment.id })}>Remove payment</button>
                            </div>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                ))}
              {!terms.some((t) => t.member === profile.id) && (
                <p>{feeExempt(profile.role) ? "No subscription required for this role." : "No subscriptions yet."}</p>
              )}
              </section>
              </div>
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
                  (result: { id: string }) => {
                    setPanel({ kind: "payment", member: profile, termId: result.id, planId: plan, onboarding: panel.onboarding });
                    setMessage("Subscription saved. Record the listed or agreed discounted price to enable access.");
                  },
                );
              }}
            >
              {panel.onboarding && <SetupSteps current={2} free={false} />}
              <p>
                {profile.name} · {memberCode(profile.id)}
              </p>
              <label>
                Membership plan
                <select value={plan} onChange={(e) => setPlan(e.target.value)}>
                  {plans.filter((p) => p.id !== "early-12").map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.months} mo · {rupees(newTermPricePaise(p.id, today) / 100)}{newTermPricePaise(p.id, today) < p.price * 100 ? " (Christmas–New Year offer)" : ""}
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
          {panel.kind === "enroll" && profile && (
            <div className="enrollment-flow">
              <SetupSteps current={feeExempt(profile.role) ? 3 : 4} free={feeExempt(profile.role)} done={Boolean(profile.fingerprintEnrolled) && !profile.fingerprintResetPending} />
              <p>
                Use reader ID <strong>{profile.id}</strong> for {profile.name} on the K30 Pro.
                Enroll their finger under this ID and follow the terminal prompts.
              </p>
              {profile.fingerprintResetPending ? (
                <div className="enrollment-wait" role="status">
                  <span className="waiting-pulse" aria-hidden="true" />
                  <div>
                    <strong>Removing the old fingerprint on the K30</strong>
                    <small>Wait until this message changes before enrolling the new finger under reader ID {profile.id}.</small>
                  </div>
                </div>
              ) : profile.fingerprintEnrolled ? (
                <div className="enrollment-success" role="status">
                  <span className="success-tick"><Check size={35} strokeWidth={3} /></span>
                  <h3>Done</h3>
                  <p>{needsFingerprintWarning(profile)
                    ? canChangeAccess ? "Fingerprint recorded. Confirm access to let it work while payment is due." : "Fingerprint recorded. Owner approval or full payment is needed for door access."
                    : "Fingerprint enrollment confirmed by the K30."}</p>
                  {status(profile) === "Scheduled" && <p>Access starts when the subscription begins.</p>}
                  {status(profile) === "Paused" && <p>Access remains paused.</p>}
                  {canChangeAccess && needsFingerprintWarning(profile) && <button onClick={() => setFingerprintWarning(profile)}>Confirm fingerprint access</button>}
                  {fingerprintAccessApproved(profile) && status(profile) === "Payment due" && <p>Fingerprint access approved for this subscription. The balance is still due.</p>}
                </div>
              ) : (
                <div className="enrollment-wait" role="status">
                  <span className="waiting-pulse" aria-hidden="true" />
                  <div>
                    <strong>{profileSync?.state === "unseen" ? `K30 has not confirmed reader ID ${profile.id}` : "Waiting for fingerprint enrollment"}</strong>
                    <small>{profileSync?.state === "unseen"
                      ? `The bridge is preparing user ID ${profile.id} on the K30. Once it appears, save the finger under that exact numeric ID. Keep the bridge running.`
                      : "The K30 reports a completed enrollment to the bridge. Keep the bridge running while the member enrolls."}</small>
                    {status(profile) === "Scheduled" && <small>The fingerprint can be saved now; door access starts when the subscription begins.</small>}
                    {needsFingerprintWarning(profile) && <small>{canChangeAccess ? "Confirm the warning to allow fingerprint access while payment is due." : "Owner approval or full payment is needed for door access."}</small>}
                    {fingerprintAccessApproved(profile) && status(profile) === "Payment due" && <small>Fingerprint access is approved for this subscription while payment is due.</small>}
                  </div>
                </div>
              )}
              <div className="actions">
                {canChangeAccess && Boolean(profile.fingerprintEnrolled) && !profile.fingerprintResetPending && (
                  <button disabled={busy} onClick={() => replaceFingerprint(profile)}>Replace fingerprint</button>
                )}
                <button className="primary" onClick={() => setPanel({ kind: "profile", member: profile })}>
                  View member
                </button>
                <button onClick={() => memberPageId ? setPanel({ kind: "profile" }) : setPanel(null)}>{profile.fingerprintEnrolled ? "Done" : "Finish later"}</button>
              </div>
            </div>
          )}
          {panel.kind === "delete" && profile && role === "owner" && (
            <form onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void save<{ deleted: boolean }>(
                { action: "delete", member: profile.id, confirmName: form.get("confirmName") },
                () => {
                  if (memberPageId) router.push("/");
                  else setPanel(null);
                  setMessage(`${profile.name} was deleted. K30 removal is queued for the next bridge sync.`);
                },
              );
            }}>
              <p>This permanently removes {profile.name}, their subscriptions, payments, and attendance history from LFG Fitness. The K30 bridge will delete their device user and encrypted fingerprint backup on its next sync. Existing exported backups are unchanged.</p>
              <label>
                <span>Type <strong>{profile.name}</strong> to confirm</span>
                <input name="confirmName" autoComplete="off" required />
              </label>
              <div className="actions">
                <button type="button" onClick={() => setPanel({ kind: "profile", member: profile })}>Cancel</button>
                <button className="danger" disabled={busy}>Delete permanently</button>
              </div>
            </form>
          )}
          {panel.kind === "deletePayment" && profile && selectedPayment && paymentTerm && canRecordPayments && (
            <form onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void save<{ deleted: boolean }>({
                action: "deletePayment", member: profile.id,
                paymentId: selectedPayment.id,
                confirmAmountPaise: selectedPayment.amountPaise,
                confirmPaidOn: selectedPayment.paidOn,
                confirmText: form.get("confirmText"),
              }, () => {
                setPanel({ kind: "profile", member: profile });
                setMessage("Payment record removed. The balance is updated; K30 access follows on the next successful bridge sync.");
              });
            }}>
              <p>Remove the {rupees(selectedPayment.amountPaise / 100)} {selectedPayment.method} payment recorded on {dateLabel(selectedPayment.paidOn)} for {profile.name}’s {planName(paymentTerm.plan)} subscription?</p>
              <p>This changes LFG Fitness’s balance only. It does not refund money. If the subscription becomes unpaid, K30 fingerprint access follows any approval recorded for this subscription.</p>
              <label>Type DELETE to confirm<input name="confirmText" required autoComplete="off" pattern="DELETE" /></label>
              <div className="actions">
                <button type="button" onClick={() => setPanel({ kind: "profile", member: profile })}>Cancel</button>
                <button className="danger" disabled={busy}>Remove payment record</button>
              </div>
            </form>
          )}
          {panel.kind === "deletePayment" && profile && (!selectedPayment || !paymentTerm) && <p>This payment record is no longer available. Return to the member page and refresh.</p>}
          {panel.kind === "payment" && profile && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = new FormData(e.currentTarget);
                const amountPaise = Math.round(Number(form.get("amount")) * 100);
                const fullyPaid = paymentBalancePaise !== null && amountPaise >= paymentBalancePaise;
                void save(
                  {
                    action: "payment",
                    member: profile.id,
                    termId: panel.termId,
                    amount: form.get("amount"),
                    paidOn: form.get("paidOn"),
                    method: form.get("method"),
                  },
                  (result: { welcome?: string }) => {
                    setMessage(fullyPaid
                      ? `Full payment recorded. Eligible fingerprint access updates on the next K30 sync.${result.welcome === "sent" ? " WhatsApp welcome sent." : result.welcome === "failed" ? " WhatsApp welcome could not be sent." : result.welcome === "unconfigured" ? " WhatsApp welcome is not configured." : ""}`
                      : "Partial payment recorded. The remaining balance is still due; fingerprint access follows any approval for this subscription.");
                    setPanel(fullyPaid && panel.onboarding && !profile.fingerprintEnrolled
                      ? { kind: "enroll", member: profile, onboarding: true }
                      : { kind: "profile", member: profile });
                  },
                );
              }}
            >
              {panel.onboarding && <SetupSteps current={3} free={false} />}
              <p>
                {profile.name} ·{" "}
                {planName(paymentPlanId ?? "")}
              </p>
              {paymentBalancePaise !== null && <p>Balance due: {rupees(paymentBalancePaise / 100)}</p>}
              <label>
                Amount received (₹)
                <input
                  name="amount"
                  inputMode="decimal"
                  required
                  pattern="[0-9]{1,7}(\.[0-9]{1,2})?"
                  defaultValue={paymentBalancePaise === null ? "" : paymentBalancePaise / 100}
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
                  defaultValue={today}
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
              <div className="actions">
                <button className="primary" disabled={busy}>Save payment</button>
                <button type="button" disabled={busy} onClick={() => {
                  setPanel({ kind: "profile", member: profile });
                  setMessage("Payment pending. Record the fee from this member page or Finance when it is received.");
                }}>Pay later</button>
              </div>
            </form>
          )}
          {panel.kind === "manual" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void save(
                  { action: "manual", member: Number(f.get("member")) },
                  (r: Entry) => {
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
                  {currentMembers.map((m) => (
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
