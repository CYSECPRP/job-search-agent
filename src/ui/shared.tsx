import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import {
  BadgeCheck,
  Bookmark,
  Building2,
  Check,
  ChevronDown,
  LoaderCircle,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  siCloudflare,
  siDatabricks,
  siMongodb,
  siOkta,
  siPostman,
  siRazorpay,
  siStripe,
  siAtlassian,
  siZoho,
  siNotion,
  siDatadog,
  siAirbnb,
  siSentry,
  siGitlab,
  siCoinbase,
  siFigma,
  siCisco,
  siShopify,
  type SimpleIcon,
} from "simple-icons";
import type { ToolTarget } from "../domain/catalog.ts";
import type {
  Command,
  IntegrationCommand,
  Result,
} from "../domain/commands.ts";
import { day, type Job, type Snapshot } from "../domain/workspace.ts";

export const views = {
  matches: "Live jobs",
  automation: "Automation",
  approvals: "Approval inbox",
  tools: "Workbench",
  today: "Today",
  saved: "Saved jobs",
  tracker: "Applications",
  documents: "Documents",
  interviews: "Interview prep",
  insights: "Insights",
  skills: "Skill gaps",
  profile: "My profile",
  settings: "Settings",
} as const;
export type View = keyof typeof views;
export type DialogKey =
  | "add"
  | "filters"
  | "agent"
  | "preferences"
  | "scan"
  | "profile"
  | "compare"
  | "review"
  | "update"
  | "tracker"
  | "outreach"
  | "details"
  | "reset"
  | "history"
  | "reply"
  | "calendar"
  | "delete"
  | "kit"
  | "email";
export type DialogState = { kind: DialogKey; id?: string; start?: ToolTarget };
export const interviewTabs = ["Plan", "Practice", "Debrief", "Offer"] as const;
export type Tab =
  | "Overview"
  | "Match report"
  | "Application kit"
  | "Activity"
  | (typeof interviewTabs)[number];
export type Notice = { text: string; error: boolean };

export type Context = {
  data: Snapshot;
  busy: string;
  view: View;
  jobId: string;
  tab: Tab;
  query: string;
  setQuery: (value: string) => void;
  navigate: (view: View, id?: string, tab?: Tab) => void;
  dialog: DialogState | null;
  open: (kind: DialogKey, id?: string, start?: ToolTarget) => void;
  close: () => void;
  notice: Notice | null;
  notify: (text: string, error?: boolean) => void;
  run: (
    command: Command | IntegrationCommand,
    success?: string,
  ) => Promise<Result | undefined>;
  upload: (file: File) => Promise<string | undefined>;
  previewFile: (
    command: Extract<Command, { action: "file" }>,
    signal: AbortSignal,
  ) => Promise<ArrayBuffer>;
  signOut: () => void;
  linkLinkedIn: () => void;
};
export const App = createContext<Context | null>(null);
export function useApp() {
  const context = useContext(App);
  if (!context) throw new Error("Workspace unavailable");
  return context;
}

const brands: Record<string, SimpleIcon> = {
  cloudflare: siCloudflare,
  databricks: siDatabricks,
  mongodb: siMongodb,
  okta: siOkta,
  stripe: siStripe,
  postman: siPostman,
  atlassian: siAtlassian,
  razorpay: siRazorpay,
  notion: siNotion,
  datadog: siDatadog,
  gitlab: siGitlab,
  cisco: siCisco,
  figma: siFigma,
  zoho: siZoho,
  shopify: siShopify,
  sentry: siSentry,
  coinbase: siCoinbase,
  airbnb: siAirbnb,
};
export function Logo({
  company,
  large = false,
}: {
  company: string;
  large?: boolean;
}) {
  const brand = brands[company.toLowerCase()];
  return (
    <span className={`company-logo${large ? " large" : ""}`} aria-hidden="true">
      {brand ? (
        <svg viewBox="0 0 24 24" fill={`#${brand.hex}`}>
          <path d={brand.path} />
        </svg>
      ) : company ? (
        company.slice(0, 1).toUpperCase()
      ) : (
        <Building2 />
      )}
    </span>
  );
}
export function Brand() {
  return (
    <span className="brand">
      <img src="./rolelane.svg" width="33" height="33" alt="" />
      Rolelane
    </span>
  );
}
export function IconButton({
  icon: Icon,
  label,
  onClick,
  active,
  disabled,
  className = "",
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={`icon-btn ${className}`}
    >
      <Icon size={18} strokeWidth={1.8} />
    </button>
  );
}
export function Save({ job }: { job: Job }) {
  const { run, busy } = useApp();
  return (
    <IconButton
      icon={Bookmark}
      className="bookmark"
      label={`${job.saved ? "Unsave" : "Save"} ${job.company} role`}
      active={job.saved}
      disabled={!!busy}
      onClick={() =>
        void run(
          { action: "bookmark", id: job.id },
          job.saved ? "Removed from saved jobs" : "Saved to your shortlist",
        )
      }
    />
  );
}
export function EmployerContext({ job }: { job: Job }) {
  const { data, run, busy } = useApp();
  const source = data.researchSources?.[job.id];
  const research = job.research?.url === source ? job.research : undefined;
  if (!source)
    return (
      <small>Independent employer research unavailable for this posting.</small>
    );
  return (
    <details className="stack compact">
      <summary>Company research · {new URL(source).hostname}</summary>
      <div className="stack compact py-2">
        <a className="link" target="_blank" rel="noreferrer" href={source}>
          Official company page
        </a>
        {research && (
          <>
            <small>
              Retrieved {dateLabel(research.checked)}
              {Date.now() - Date.parse(research.checked) > 7 * day &&
                " · Expired"}
            </small>
            {!!research.unavailable && (
              <small>{research.unavailable} approved sources unavailable</small>
            )}
            {research.pages?.length
              ? research.pages.map((page) => (
                  <section key={page.url}>
                    <a
                      className="link"
                      href={page.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {new URL(page.url).pathname}
                    </a>
                    {page.excerpts.map((line, index) => (
                      <p key={index}>
                        <strong>
                          {/machine learning|\bai\b|model|engineering|technology/i.test(
                            line,
                          )
                            ? "Technology"
                            : /release|launch|expand|announce/i.test(line)
                              ? "Developments"
                              : /culture|team|mentor|people/i.test(line)
                                ? "Culture"
                                : "Company"}{" "}
                          /{" "}
                        </strong>
                        {line}
                      </p>
                    ))}
                  </section>
                ))
              : research.excerpts.map((excerpt, index) => (
                  <p key={index}>{excerpt}</p>
                ))}
            {!!research.contacts?.length && (
              <small>
                {research.contacts.length} published contact references in
                Outreach
              </small>
            )}
          </>
        )}
        <Button
          disabled={!!busy}
          loading={busy === "research"}
          onClick={() =>
            void run(
              { action: "research", id: job.id },
              "Updated employer excerpts",
            )
          }
        >
          {research ? "Refresh" : "Retrieve"} company excerpts
        </Button>
      </div>
    </details>
  );
}
export function Button({
  icon: Icon,
  children,
  primary,
  disabled,
  onClick,
  submit,
  loading,
  danger,
  className = "",
}: {
  icon?: LucideIcon;
  children: ReactNode;
  primary?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  submit?: boolean;
  loading?: boolean;
  danger?: boolean;
  className?: string;
}) {
  return (
    <button
      type={submit ? "submit" : "button"}
      disabled={disabled || loading}
      className={`btn ${primary ? "primary" : ""} ${danger ? "danger" : ""} ${className}`}
      onClick={onClick}
    >
      {loading ? (
        <LoaderCircle size={16} className="spin" />
      ) : (
        Icon && <Icon size={16} />
      )}
      {children}
    </button>
  );
}
export function Modal({
  title,
  children,
  wide = false,
  className = "",
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
  className?: string;
}) {
  const { close, busy, notice } = useApp();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const modal = ref.current!;
    modal.showModal();
    return () => modal.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`modal ${wide ? "wide" : ""} ${className}`}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      onClick={(event) => {
        if (event.target === ref.current && !busy) close();
      }}
    >
      <div className="modal-frame">
        <header>
          <h2>{title}</h2>
          <IconButton
            icon={X}
            label="Close dialog"
            disabled={!!busy}
            onClick={close}
          />
        </header>
        {notice && (
          <div
            className={`inline-notice ${notice.error ? "warning" : ""}`}
            role="status"
          >
            {notice.text}
          </div>
        )}
        <div className="modal-body">{children}</div>
      </div>
    </dialog>
  );
}
export function Field({
  label,
  children,
  full,
}: {
  label: string;
  children: ReactNode;
  full?: boolean;
}) {
  return (
    <label className={`field${full ? " full" : ""}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}
export function CheckField({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="check-field">
      <input
        type="checkbox"
        disabled={disabled}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}
export function Select({
  value,
  options,
  label,
  onChange,
}: {
  value: string;
  options: readonly string[];
  label: string;
  onChange: (value: string) => void;
}) {
  return (
    <span className="select-shell">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={option}>{option}</option>
        ))}
      </select>
      <ChevronDown size={15} />
    </span>
  );
}
export function Empty({
  icon: Icon = BadgeCheck,
  title,
  children,
}: {
  icon?: LucideIcon;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="empty">
      <Icon size={29} />
      <h3>{title}</h3>
      {children}
    </div>
  );
}
export function FitLabel({ score }: { score: number }) {
  return (
    <span
      className={`score ${score >= 85 ? "strong" : score >= 70 ? "good" : "partial"}`}
    >
      <i>
        <b />
        <b />
        <b />
      </i>
      {score}% match
    </span>
  );
}
export function Copy({ text }: { text: string }) {
  const { notify } = useApp();
  return (
    <Button
      icon={Check}
      onClick={() =>
        void navigator.clipboard
          .writeText(text)
          .then(() => notify("Copied"))
          .catch(() =>
            notify("Clipboard unavailable. Select the text instead.", true),
          )
      }
    >
      Copy text
    </Button>
  );
}
export const dateLabel = (at: string) =>
  at
    ? new Date(at.length === 10 ? `${at}T12:00:00` : at).toLocaleDateString(
        "en-GB",
        {
          day: "numeric",
          month: "short",
          year: "numeric",
        },
      )
    : "Unknown";
export function age(at: string) {
  const elapsed = Math.max(0, Date.now() - new Date(at).getTime());
  return elapsed < 60000
    ? "Just now"
    : elapsed < 3600000
      ? `${Math.floor(elapsed / 60000)}m ago`
      : elapsed < day
        ? `${Math.floor(elapsed / 3600000)}h ago`
        : `${Math.floor(elapsed / day)}d ago`;
}
export function saveBlob(
  name: string,
  content: Blob | string,
  type = "text/plain",
) {
  const url = URL.createObjectURL(
    typeof content === "string" ? new Blob([content], { type }) : content,
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
