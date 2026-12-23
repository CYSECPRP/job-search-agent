"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  createClient,
  type Session as UserSession,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { ArrowRight, CircleAlert, LoaderCircle, RefreshCw } from "lucide-react";
import {
  App,
  Brand,
  Button,
  Field,
  interviewTabs,
  saveBlob,
  type DialogState,
  type Notice,
  type Tab,
  type View,
  views,
} from "./shared";
import type {
  Command,
  IntegrationCommand,
  Result,
} from "../domain/commands.ts";
import { draftBudget, type Snapshot } from "../domain/workspace.ts";

function SignIn({ auth }: { auth: SupabaseClient }) {
  const [mode, setMode] = useState<"Sign in" | "Create account" | "Email link">(
    "Sign in",
  );
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <main className="sign-page">
      <div className="sign-form">
        <Brand />
        <h1>{mode}</h1>
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const email = String(fields.get("email")).trim();
            const password = String(fields.get("password"));
            setPending(true);
            setMessage("");
            try {
              const { error } =
                mode === "Create account"
                  ? await auth.auth.signUp({ email, password })
                  : mode === "Email link"
                    ? await auth.auth.signInWithOtp({
                        email,
                        options: { shouldCreateUser: false },
                      })
                    : await auth.auth.signInWithPassword({ email, password });
              setMessage(
                error?.message || "Check your email to complete sign-in.",
              );
            } catch {
              setMessage("Could not reach the sign-in service.");
            } finally {
              setPending(false);
            }
          }}
        >
          <Field label="Email">
            <input type="email" name="email" required autoComplete="email" />
          </Field>
          {mode !== "Email link" && (
            <Field label="Password">
              <input
                type="password"
                name="password"
                required
                minLength={10}
                autoComplete={
                  mode === "Create account"
                    ? "new-password"
                    : "current-password"
                }
              />
            </Field>
          )}
          {message && <p role="status">{message}</p>}
          <Button primary submit icon={ArrowRight} loading={pending}>
            {mode === "Email link" ? "Send sign-in link" : mode}
          </Button>
          <Button
            onClick={async () => {
              const { error } = await auth.auth.signInWithOAuth({
                provider: "google",
                options: { redirectTo: location.origin },
              });
              if (error) setMessage(error.message);
            }}
          >
            Continue with Google
          </Button>
          {process.env.NEXT_PUBLIC_LINKEDIN_OIDC === "1" && (
            <Button
              onClick={async () => {
                const { error } = await auth.auth.signInWithOAuth({
                  provider: "linkedin_oidc",
                  options: {
                    redirectTo: location.origin,
                    scopes: "openid profile email",
                  },
                });
                if (error) setMessage(error.message);
              }}
            >
              Continue with LinkedIn
            </Button>
          )}
          <div className="row between">
            <button
              type="button"
              className="link"
              onClick={() =>
                setMode(mode === "Sign in" ? "Create account" : "Sign in")
              }
            >
              {mode === "Sign in" ? "Create account" : "Sign in"}
            </button>
            {mode === "Sign in" && (
              <button
                type="button"
                className="link"
                onClick={() => setMode("Email link")}
              >
                Email me a link
              </button>
            )}
          </div>
          <a className="muted" href="/privacy">
            Privacy and data use
          </a>
        </form>
      </div>
    </main>
  );
}

function route() {
  const [first, id = "", tab = "Overview"] = location.hash.slice(1).split("/");
  const tabs =
    first === "interviews"
      ? interviewTabs
      : ["Overview", "Match report", "Application kit", "Activity"];
  return {
    view: (Object.hasOwn(views, first) ? first : "matches") as View,
    id,
    tab: (tabs.find((name) => encodeURIComponent(name) === tab) ||
      "Overview") as Tab,
  };
}

export function Session({
  children,
  local,
}: {
  children: ReactNode;
  local: boolean;
}) {
  const [auth] = useState(() =>
    !local &&
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
      ? createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
        )
      : null,
  );
  const [account, setAccount] = useState<string | null | undefined>(
    local ? "local" : undefined,
  );
  const [data, setData] = useState<Snapshot>();
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState("");
  const lock = useRef(false);
  const epoch = useRef(0);
  const [current, setCurrent] = useState<{ view: View; id: string; tab: Tab }>({
    view: "matches",
    id: "",
    tab: "Overview",
  });
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const notify = (text: string, error = false) => setNotice({ text, error });
  const close = () => {
    setDialog(null);
    setNotice(null);
  };
  const open = (
    kind: DialogState["kind"],
    id?: string,
    start?: DialogState["start"],
  ) => {
    setDialog({ kind, id, start });
    setNotice(null);
  };
  function navigate(view: View, id = "", tab: Tab = "Overview") {
    if (view !== current.view) setQuery("");
    close();
    location.hash = `${view}${id ? `/${id}/${encodeURIComponent(tab)}` : ""}`;
    setCurrent({ view, id, tab });
  }
  useEffect(() => {
    const change = () => {
      setCurrent(route());
      close();
    };
    change();
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, []);
  useEffect(() => {
    if (!auth) return;
    let seen: string | null | undefined;
    const { data: subscription } = auth.auth.onAuthStateChange(
      (_event, session: UserSession | null) => {
        const id = session?.user.id ?? null;
        if (id === seen) return;
        seen = id;
        epoch.current++;
        setData(undefined);
        setAccount(id);
        setQuery("");
        setLoadError("");
        close();
      },
    );
    return () => subscription.subscription.unsubscribe();
  }, [auth]);

  async function api(
    body?: string | FormData,
    signal?: AbortSignal,
    revision?: number,
  ) {
    const headers = new Headers({ "X-Rolelane": "workspace" });
    if (revision !== undefined) headers.set("If-None-Match", `"${revision}"`);
    if (auth) {
      const {
        data: { session },
      } = await auth.auth.getSession();
      if (!session || session.user.id !== account)
        throw new Error("Reopen your account.");
      headers.set("Authorization", `Bearer ${session.access_token}`);
    }
    if (typeof body === "string")
      headers.set("Content-Type", "application/json");
    const response = await fetch("/api/workspace", {
      headers,
      method: body ? "POST" : "GET",
      body,
      signal,
      cache: "no-store",
    });
    if (!response.ok && response.status !== 304) {
      const error = await response.json().catch(() => null);
      throw new Error(
        error?.error ||
          `Request failed (${response.status}). Refresh and check again.`,
      );
    }
    return response;
  }
  useEffect(() => {
    if (!account) return;
    const abort = new AbortController();
    void api(undefined, abort.signal)
      .then((response) => response.json())
      .then((response) => {
        if (!abort.signal.aborted) setData(response.snapshot);
      })
      .catch((error) => {
        if (!abort.signal.aborted) setLoadError(error.message);
      });
    return () => abort.abort();
  }, [account]);
  useEffect(() => {
    if (!notice || notice.error) return;
    const timer = setTimeout(() => setNotice(null), 3400);
    return () => clearTimeout(timer);
  }, [notice]);

  async function run(
    command: Command | IntegrationCommand,
    success?: string,
  ): Promise<Result | undefined> {
    if (lock.current || !data) return;
    const requestEpoch = epoch.current;
    lock.current = true;
    setBusy(command.action);
    setNotice(null);
    try {
      const response = await api(
        JSON.stringify({
          revision: data.revision,
          command,
          reviewKey:
            "id" in command ? data.reviewKeys?.[command.id] : undefined,
        }),
      );
      if (requestEpoch !== epoch.current) return;
      if (command.action === "file") {
        const job = data.workspace.jobs.find((item) => item.id === command.id);
        const label =
          command.format === "zip"
            ? `private-kit-${command.version.slice(0, 8)}`
            : command.kind;
        const slug = `${job?.company}-${job?.title}-${label}`.replace(
          /[^a-zA-Z0-9]+/g,
          "-",
        );
        saveBlob(`${slug}.${command.format}`, await response.blob());
        return {};
      }
      const result: Result = await response.json();
      if (requestEpoch !== epoch.current) return;
      if (result.snapshot) setData(result.snapshot);
      if (result.notice || success) notify(result.notice || success!);
      return result;
    } catch (error) {
      if (requestEpoch === epoch.current)
        notify(
          error instanceof Error ? error.message : "Request failed.",
          true,
        );
    } finally {
      setBusy("");
      lock.current = false;
    }
  }

  async function upload(file: File) {
    if (lock.current) return;
    const form = new FormData();
    form.set("resume", file);
    lock.current = true;
    setBusy("upload");
    setNotice(null);
    try {
      return (await (await api(form)).json()).text as string;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Import failed.", true);
    } finally {
      lock.current = false;
      setBusy("");
    }
  }
  useEffect(() => {
    if (!data || dialog || busy) return;
    const { workspace } = data;
    const { interval, autoDraft } = workspace.preferences;
    const abort = new AbortController();
    const timer = setInterval(
      async () => {
        if (lock.current) return;
        if (!local) {
          if (document.visibilityState !== "visible") return;
          try {
            const response = await api(undefined, abort.signal, data.revision);
            if (response.status === 304) return;
            const result: Result = await response.json();
            if (!abort.signal.aborted && !lock.current && result.snapshot)
              setData(result.snapshot);
          } catch {
            return;
          }
        } else if (
          interval &&
          Date.now() - Date.parse(workspace.lastScan || "1970-01-01") >=
            interval * 3600000
        ) {
          void run({ action: "scan" }, "Scheduled scan complete");
        } else if (
          !workspace.sample &&
          workspace.profile.confirmed &&
          autoDraft &&
          !draftBudget(workspace).resume &&
          workspace.jobs.some(
            (job) =>
              job.automation?.state === "queued" &&
              (!job.automation.retry ||
                Date.parse(job.automation.retry) <= Date.now()),
          )
        ) {
          void run({ action: "prepareNext" });
        }
      },
      local ? 8000 : 20000,
    );
    return () => {
      clearInterval(timer);
      abort.abort();
    };
  }, [local, data, dialog, busy, account]);

  if (!local && !auth)
    return (
      <main className="status-page">
        <Brand />
        Hosting needs a configured sign-in provider.
      </main>
    );
  if (account === null && auth) return <SignIn auth={auth} />;
  if (!data)
    return (
      <main className="status-page">
        <Brand />
        {loadError ? (
          <>
            <p>{loadError}</p>
            <Button icon={RefreshCw} onClick={() => location.reload()}>
              Reload
            </Button>
          </>
        ) : (
          <LoaderCircle className="spin" aria-label="Opening workspace" />
        )}
      </main>
    );
  const previewFile = async (
    command: Extract<Command, { action: "file" }>,
    signal: AbortSignal,
  ) => {
    const response = await api(
      JSON.stringify({ revision: data.revision, command }),
      signal,
    );
    return response.arrayBuffer();
  };
  return (
    <App.Provider
      value={{
        data,
        run,
        busy,
        upload,
        previewFile,
        notice,
        notify,
        dialog,
        open,
        close,
        view: current.view,
        jobId: current.id,
        tab: current.tab,
        query,
        setQuery,
        navigate,
        linkLinkedIn: async () => {
          if (!auth) return;
          const { error } = await auth.auth.linkIdentity({
            provider: "linkedin_oidc",
            options: {
              redirectTo: location.origin,
              scopes: "openid profile email",
            },
          });
          if (error) notify(error.message, true);
        },
        signOut: () => void auth?.auth.signOut({ scope: "local" }),
      }}
    >
      {children}
      {notice && !dialog && (
        <button
          className={`toast ${notice.error ? "alert" : ""}`}
          role="status"
          onClick={() => setNotice(null)}
        >
          {notice.error && <CircleAlert size={18} />}
          {notice.text}
        </button>
      )}
    </App.Provider>
  );
}
