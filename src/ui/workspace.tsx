"use client";

import { useState } from "react";
import {
  Download,
  FileUser,
  LogOut,
  Settings2,
  Trash2,
  Upload,
} from "lucide-react";
import { evidenceLines, termsIn } from "../domain/evaluation.ts";
import { Board, ScanDialog } from "./board";
import { Interviews, Skills } from "./career";
import { DocumentsPage, Insights, Today, Tracker } from "./pipeline";
import { Button, CheckField, Field, Modal, saveBlob, useApp } from "./shared";

function ProfilePage() {
  const {
    data: { workspace },
    open,
  } = useApp();
  const { profile, preferences, sample } = workspace;
  const skills = termsIn(
    evidenceLines(profile.cv).join("\n"),
    preferences.keywords,
  );
  return (
    <section className="workspace-page stack readable">
      <div className="page-title">
        <h1>My profile</h1>
        <Button primary icon={Upload} onClick={() => open("profile")}>
          {sample || !profile.confirmed ? "Import my resume" : "Edit profile"}
        </Button>
      </div>
      {sample && (
        <p className="warning">
          Fictional sample profile and example postings. Applications cannot be
          sent from this workspace.
        </p>
      )}
      <div className="row">
        <FileUser size={30} />
        <div>
          <h2>{profile.name || "Profile not set up"}</h2>
          <small>
            {[profile.location, profile.email, profile.phone]
              .filter(Boolean)
              .join(" / ")}
          </small>
        </div>
      </div>
      <div className="row between">
        <h3>Job preferences</h3>
        <button className="link" onClick={() => open("preferences")}>
          Edit search
        </button>
      </div>
      <p>
        {preferences.roles || "Any role"}
        <br />
        {preferences.places || "Any location"} ·{" "}
        {preferences.types.join(", ") || "Any employment type"}
      </p>
      <h3>Confirmed skills</h3>
      <div className="tag-set">
        {skills.map((skill) => (
          <span key={skill} className="tag yes">
            {skill}
          </span>
        ))}
      </div>
      <h3>Master resume</h3>
      <p className="note">{profile.cv || "No resume imported."}</p>
    </section>
  );
}

function NotionExport() {
  const { data, run, busy } = useApp();
  const [approved, setApproved] = useState(false);
  const [url, setUrl] = useState("");
  const rows = data.workspace.jobs.filter(
    (job) => job.stage !== "Hidden" && job.source !== "Sample",
  );
  if (data.notion === undefined) return null;
  if (!data.notion)
    return (
      <div className="data-row">
        <div>
          <h3>Notion</h3>
          <small>Private snapshot · no documents or notes</small>
        </div>
        <Button
          disabled={!!busy}
          onClick={async () => {
            const result = await run({ action: "notionConnect" });
            if (result?.url) location.assign(result.url);
          }}
        >
          Connect Notion
        </Button>
      </div>
    );
  return (
    <div className="stack py-4">
      <div className="row between">
        <h3>Notion · {data.notion}</h3>
        <Button
          disabled={!!busy}
          onClick={() => void run({ action: "notionDisconnect" })}
        >
          Disconnect
        </Button>
      </div>
      <details>
        <summary>Preview {rows.length} rows</summary>
        {rows.map((job) => (
          <p key={job.id}>
            {[
              job.company,
              job.title,
              job.stage,
              job.deadline || "No deadline",
            ].join(" | ")}
          </p>
        ))}
      </details>
      <CheckField
        label="Export these employers, roles, stages and deadlines to a new private Notion page."
        checked={approved}
        onChange={setApproved}
      />
      <Button
        disabled={!approved || !rows.length || !!busy}
        loading={busy === "notionPublish"}
        onClick={async () => {
          const result = await run({ action: "notionPublish", confirm: true });
          setApproved(false);
          setUrl(result?.url || "");
        }}
      >
        Create snapshot
      </Button>
      {url && (
        <a className="link" href={url} target="_blank" rel="noreferrer">
          Open snapshot
        </a>
      )}
    </div>
  );
}

function Settings() {
  const { data, open, signOut } = useApp();
  const { workspace } = data;
  return (
    <section className="workspace-page stack readable">
      <h1>Settings</h1>
      <div className="data-list">
        <div className="data-row">
          <div>
            <h3>Account</h3>
            <small>
              {data.local
                ? "Local browser preview · 30-day browser cookie"
                : data.account}
            </small>
          </div>
          {!data.local && (
            <Button icon={LogOut} onClick={signOut}>
              Sign out
            </Button>
          )}
        </div>
        <div className="data-row">
          <div>
            <h3>Search agent</h3>
            <small>
              {workspace.preferences.interval
                ? `Every ${workspace.preferences.interval} hours${data.local ? " while this tab is open" : ""}`
                : "Manual scans"}{" "}
              · {workspace.preferences.boards.length} boards
            </small>
          </div>
          <Button icon={Settings2} onClick={() => open("preferences")}>
            Preferences
          </Button>
        </div>
        <div className="data-row">
          <div>
            <h3>AI usage</h3>
            <small>
              {data.ai
                ? `OpenAI · ${data.used} of ${data.limit} daily calls reserved · resets at 00:00 UTC`
                : "Hosted AI off · Local matching and tailoring available"}
            </small>
          </div>
          {data.ai && <progress max={data.limit} value={data.used} />}
        </div>
        <div className="data-row">
          <div>
            <h3>Gmail</h3>
            <small>
              {data.gmail
                ? "Send-only consent per application · No mailbox access"
                : "Not connected · Manual submission only"}
            </small>
          </div>
        </div>
        <NotionExport key={data.revision} />
      </div>
      <h2>Data and privacy</h2>
      <p>
        {data.local
          ? "Local workspaces are stored on this computer. Clearing cookies can disconnect this browser from its records. Reset the workspace first to erase its data."
          : "Resetting the workspace removes its records and files, not your sign-in account."}
      </p>
      <div className="actions">
        <Button
          icon={Download}
          onClick={() =>
            saveBlob(
              "rolelane-private.json",
              JSON.stringify(workspace, null, 2),
              "application/json",
            )
          }
        >
          Export my data
        </Button>
        <Button icon={Trash2} danger onClick={() => open("reset")}>
          Reset data
        </Button>
      </div>
      <a className="link" target="_blank" rel="noreferrer" href="/privacy">
        Privacy and data use
      </a>
    </section>
  );
}

function Reset() {
  const { busy, run, navigate } = useApp();
  const [scope, setScope] = useState<"all" | "profile" | "jobs">("all");
  const [confirmation, setConfirmation] = useState("");
  return (
    <Modal title="Reset data">
      <div className="stack">
        <Field label="Data to erase">
          <select
            value={scope}
            onChange={(event) => {
              setScope(event.target.value as typeof scope);
              setConfirmation("");
            }}
          >
            <option value="all">Whole workspace</option>
            <option value="profile">Master resume and profile only</option>
            <option value="jobs">Jobs and applications only</option>
          </select>
        </Field>
        <p className="warning">
          {scope === "profile"
            ? "Existing application kits and their copies of your information will remain."
            : scope === "jobs"
              ? "All postings, drafts, interview notes and application history will be deleted."
              : "All profile data, campaigns, scheduled searches, applications and documents will be removed."}{" "}
          Chat history will also be erased. This cannot be undone.
        </p>
        <Field label="Type RESET to confirm">
          <input
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </Field>
        <Button
          danger
          icon={Trash2}
          disabled={confirmation !== "RESET" || !!busy}
          onClick={async () => {
            if (await run({ action: "reset", scope, confirm: "RESET" }))
              navigate("matches");
          }}
        >
          Erase selected data
        </Button>
      </div>
    </Modal>
  );
}

export function WorkspaceView() {
  const { view, dialog, jobId } = useApp();
  const body = () => {
    switch (view) {
      case "matches":
      case "saved":
        return (
          <Board
            key={`${view}:${dialog?.kind === "scan" || dialog?.kind === "add" ? "discovery" : "list"}`}
          />
        );
      case "tracker":
        return jobId ? <Board key={view} /> : <Tracker />;
      case "today":
        return <Today />;
      case "documents":
        return <DocumentsPage />;
      case "interviews":
        return <Interviews />;
      case "insights":
        return <Insights />;
      case "skills":
        return <Skills />;
      case "settings":
        return <Settings />;
      case "profile":
        return <ProfilePage />;
    }
  };
  return (
    <>
      {body()}
      {dialog?.kind === "reset" && <Reset />}
      {dialog?.kind === "scan" && <ScanDialog />}
    </>
  );
}
