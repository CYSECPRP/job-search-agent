import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleAlert,
  Copy,
  FileUser,
  ListChecks,
  Mail,
  Target,
} from "lucide-react";
import { coaching, interviewSignals } from "../domain/coach.ts";
import {
  decisionBrief,
  outreachNote,
  publicContacts,
  roleReport,
} from "../domain/report.ts";
import { skillCoverage } from "../domain/job-agent.ts";
import { assessOpening } from "../domain/public-kit.ts";
import { emptyWorkspace, type Profile } from "../domain/workspace.ts";
import type { RoleDetail } from "../domain/public-jobs.ts";
import { Button, Field, IconButton } from "./shared";

function Description({ text }: { text: string }) {
  const parts = text
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
  return (
    <section className="public-description job-copy">
      {parts.length ? (
        parts.map((part, index) => {
          const heading =
            part.length < 85 &&
            !part.includes("\n") &&
            !/^[-*]/.test(part) &&
            (/^(?:who |what |why |about |our |your |the role|key |role |requirements|qualifications|responsibilities|preferred|minimum|benefits|experience|position |job |skills|duties|how |we are |you will|must.have|nice to have)/i.test(
              part,
            ) ||
              /:$/.test(part)) &&
            !/\.$/.test(part);
          if (heading) return <h3 key={index}>{part}</h3>;
          const lines = part.split(/\n/).filter(Boolean);
          if (lines.every((line) => /^[-*\u2022]\s/.test(line)))
            return (
              <ul key={index}>
                {lines.map((line, position) => (
                  <li key={position}>{line.slice(1).trim()}</li>
                ))}
              </ul>
            );
          return <p key={index}>{part}</p>;
        })
      ) : (
        <p>See the full description on the employer website.</p>
      )}
    </section>
  );
}

type Section = "Overview" | "Fit report" | "Outreach";
export function OpeningBrief({
  detail,
  skills,
  profile,
  edit,
  applied,
}: {
  detail: RoleDetail;
  skills: string[];
  profile?: Profile;
  edit: () => void;
  applied: boolean;
}) {
  const [section, select] = useState<Section>("Overview");
  const { job } = detail;
  const percentage = skillCoverage(job, skills);
  const matched = job.skills.filter((term) => skills.includes(term));
  const visible = (name: Section) => (
    <button
      type="button"
      aria-pressed={section === name}
      onClick={() => select(name)}
    >
      {name}
    </button>
  );
  return (
    <>
      <nav className="tabs" aria-label="Job information">
        {visible("Overview")}
        {visible("Fit report")}
        {visible("Outreach")}
      </nav>
      <div key={section} className="job-scroll stack">
        {job.captured && (
          <p className="note">
            Your imported posting / {new URL(job.url).hostname}. Availability
            not checked by Rolelane.
          </p>
        )}
        {section === "Overview" ? (
          <>
            {percentage !== undefined ? (
              <button
                className="match-strip"
                onClick={() => select("Fit report")}
              >
                <span
                  className="match-ring"
                  style={{
                    background: `conic-gradient(var(--green) ${percentage}%, var(--line) 0)`,
                  }}
                >
                  <strong>{percentage}%</strong>
                </span>
                <span>
                  <strong>Skill coverage</strong>
                  <small>
                    {matched.length} of {job.skills.length} role keywords
                    matched
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            ) : (
              <button
                className="brief-intro"
                onClick={() => select("Fit report")}
              >
                <span className="brief-sign">
                  <ListChecks size={22} />
                </span>
                <span>
                  <strong>Job brief</strong>
                  <small>
                    {job.skills.length} skill keywords / Requirements and
                    eligibility
                  </small>
                </span>
                <ChevronRight size={18} />
              </button>
            )}
            {!!job.skills.length && (
              <div className="tag-set job-keywords">
                {job.skills.slice(0, 8).map((skill) => (
                  <span
                    className={`tag${skills.includes(skill) ? " yes" : ""}`}
                    key={skill}
                  >
                    {skills.includes(skill) && <Check size={13} />}
                    {skill}
                  </span>
                ))}
                {job.skills.length > 8 && (
                  <button className="link" onClick={() => select("Fit report")}>
                    +{job.skills.length - 8} more
                  </button>
                )}
              </div>
            )}
            <Description text={detail.description} />
          </>
        ) : (
          <Report
            detail={detail}
            section={section}
            profile={profile}
            edit={edit}
            applied={applied}
            skills={skills}
          />
        )}
      </div>
    </>
  );
}

function Report({
  detail,
  section,
  profile,
  edit,
  applied,
  skills,
}: {
  detail: RoleDetail;
  section: Section;
  profile?: Profile;
  edit: () => void;
  applied: boolean;
  skills: string[];
}) {
  const workspace = emptyWorkspace();
  if (profile) workspace.profile = profile;
  const { job, fit } = assessOpening(detail, workspace.profile);
  if (section === "Outreach")
    return <Outreach detail={detail} profile={profile} applied={applied} />;
  const report = roleReport(job, workspace.profile);
  const brief = decisionBrief(workspace, job, fit);
  const concerns = [
    ...new Set([
      ...fit.flags,
      ...fit.checks,
      ...interviewSignals(job.description),
    ]),
  ];
  return (
    <>
      <div className="row between">
        <h3>
          {profile ? `${fit.coverage}% weighted coverage` : "Role requirements"}
        </h3>
        <Button icon={FileUser} onClick={edit}>
          {profile ? "Edit profile" : "Add resume"}
        </Button>
      </div>
      {concerns.map((reason) => (
        <div className="brief-alert" key={reason}>
          <CircleAlert size={16} />
          <span>{reason}</span>
        </div>
      ))}
      {!!fit.requirements.length && (
        <div className="stack compact">
          {fit.requirements.map((term) => (
            <details key={term.skill} className="role-evidence">
              <summary>
                <span className="row">
                  {term.evidence ? <Check size={16} /> : <Target size={16} />}
                  {term.skill}
                </span>
                <span
                  className={`tag${term.evidence ? " yes" : profile ? " attention" : ""}`}
                >
                  {term.evidence
                    ? "In resume"
                    : profile
                      ? "No evidence"
                      : skills.includes(term.skill)
                        ? "Selected"
                        : term.optional
                          ? "Preferred"
                          : "Check"}
                </span>
              </summary>
              <small>{term.basis}</small>
              <p>{term.sentence}</p>
              {term.evidence && <p className="note">{term.evidence}</p>}
            </details>
          ))}
        </div>
      )}
      {report.criteria.map((group) => (
        <section className="stack compact" key={group.name}>
          <h3>{group.name}</h3>
          {group.excerpts.map((text, index) => (
            <p key={index}>{text}</p>
          ))}
        </section>
      ))}
      {profile && (
        <details className="decision-brief">
          <summary>Decision brief / {brief.verdict}</summary>
          {brief.lines.map(([label, text]) => (
            <div key={label} className="py-2">
              <strong>{label}</strong>
              <p>{text}</p>
            </div>
          ))}
        </details>
      )}
    </>
  );
}

function Outreach({
  detail,
  profile,
  applied,
}: {
  detail: RoleDetail;
  profile?: Profile;
  applied: boolean;
}) {
  const { job, fit } = assessOpening(
    detail,
    profile ?? emptyWorkspace().profile,
  );
  const contacts = publicContacts(job.description, job.url);
  const advice = coaching(job, fit, profile?.name ?? "").outreach;
  const types = applied
    ? (["Follow-up", "Thank you", "Negotiation"] as const)
    : (["Referral", "Proposal"] as const);
  const [kind, setKind] = useState<keyof typeof advice>(types[0]);
  const [text, setText] = useState(advice[kind]);
  const [status, setStatus] = useState("");
  return (
    <>
      <h3>Recruiting contacts</h3>
      {!contacts.length && (
        <small>No hiring address was listed in this posting.</small>
      )}
      {contacts.map((contact) => (
        <div className="row between" key={contact.email}>
          <div>
            <strong>{contact.name}</strong>
            <p>{contact.email}</p>
            <a
              className="link"
              href={contact.source}
              rel="noreferrer"
              target="_blank"
            >
              Source
              <ArrowUpRight size={14} />
            </a>
          </div>
          <Button
            icon={Mail}
            onClick={() => {
              setText(outreachNote(contact, job, fit));
              setStatus("");
            }}
          >
            Draft note
          </Button>
        </div>
      ))}
      <div className="row between">
        <select
          className="text-input"
          aria-label="Outreach type"
          value={kind}
          onChange={(event) => {
            const value = event.target.value as keyof typeof advice;
            setKind(value);
            setText(advice[value]);
            setStatus("");
          }}
        >
          {types.map((option) => (
            <option key={option}>{option}</option>
          ))}
        </select>
        <IconButton
          icon={Copy}
          label="Copy outreach draft"
          disabled={!text.trim()}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(text);
              setStatus("Draft copied");
            } catch {
              setStatus("Select the text to copy it.");
            }
          }}
        />
      </div>
      <Field label="Unsent draft">
        <textarea
          rows={9}
          maxLength={4800}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setStatus("");
          }}
        />
      </Field>
      {status && <small role="status">{status}</small>}
    </>
  );
}
