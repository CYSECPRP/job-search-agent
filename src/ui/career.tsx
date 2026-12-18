import { useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  Check,
  ChevronRight,
  GraduationCap,
  MessageSquare,
  RefreshCw,
  Sparkles,
} from "lucide-react";
import {
  coaching,
  developmentPlan,
  gapsFor,
  interviewSignals,
  practiceFeedback,
} from "../domain/coach.ts";
import { contains, evaluate, termsIn } from "../domain/evaluation.ts";
import { type Job } from "../domain/workspace.ts";
import { Button, Empty, Field, interviewTabs, Logo, useApp } from "./shared";
import { CalendarFile } from "./follow";
import { PackageEditor } from "./compensation";

function Practice({ job }: { job: Job }) {
  const {
    data: { workspace },
    navigate,
    tab,
    open,
    run,
    busy,
  } = useApp();
  const section =
    interviewTabs.find((item) => item === tab) ??
    (job.stage === "Offer" ? "Offer" : "Plan");
  const setSection = (next: (typeof interviewTabs)[number]) =>
    navigate("interviews", job.id, next);
  const [round, setRound] = useState("Recruiter screen");
  const [position, setPosition] = useState(0);
  const [feedback, setFeedback] = useState("");
  const [answer, setAnswer] = useState("");
  const [notes, setNotes] = useState("");
  const [contract, setContract] = useState("");
  const kit = job.kits.find((item) => item.id === job.submittedKit);
  const basis = kit ? { ...job, description: kit.description } : job;
  const profile = kit
    ? {
        ...workspace.profile,
        proofs: [],
        layout: "standard" as const,
        cv: kit.docs[kit.docs.attach],
      }
    : workspace.profile;
  const fit = evaluate(basis, profile, workspace.preferences);
  const advice = coaching(basis, fit, profile.name);
  const stories = (workspace.profile.proofs ?? [])
    .filter((proof) => proof.interview)
    .map((proof) => ({
      proof,
      skills: fit.requirements.filter((item) =>
        contains(`${proof.fact} ${proof.interview}`, item.skill),
      ),
    }))
    .sort((left, right) => right.skills.length - left.skills.length);
  const rounds: Record<string, string> = {
    "Recruiter screen":
      "How do your availability, preferred work arrangement and goals fit this role?",
    "Technical round": `What would you test first when building a service using ${fit.matched[0]?.skill || "your preferred stack"}?`,
    "Hiring manager":
      "Tell me about a time you had to reprioritize work after feedback.",
    "Final round": "What would your first 30 days look like?",
  };
  const questions = [rounds[round], ...advice.questions];
  const next = () => {
    setPosition((previous) => (previous + 1) % questions.length);
    setAnswer("");
    setFeedback("");
  };
  return (
    <div className="stack">
      <div className="row">
        <Logo company={job.company} />
        <div>
          <h2>{job.title}</h2>
          <small>
            {job.company} · {kit ? "Submitted materials" : "Current profile"}
          </small>
        </div>
      </div>
      {job.stage === "Interview" && (
        <div className="actions">
          {job.interviewAt && (
            <>
              <strong>{new Date(job.interviewAt).toLocaleString()}</strong>
              <CalendarFile
                job={job}
                title="Interview"
                time={job.interviewAt}
              />
            </>
          )}
          <Button icon={CalendarDays} onClick={() => open("calendar", job.id)}>
            Schedule
          </Button>
        </div>
      )}
      <div className="tabs">
        {interviewTabs.map((tab) => (
          <button
            key={tab}
            aria-pressed={tab === section}
            onClick={() => setSection(tab)}
          >
            {tab}
          </button>
        ))}
      </div>
      {["Plan", "Practice"].includes(section) && (
        <Field label="Interview stage">
          <select
            value={round}
            onChange={(event) => {
              setRound(event.target.value);
              setPosition(0);
              setAnswer("");
              setFeedback("");
            }}
          >
            {Object.keys(rounds).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </Field>
      )}
      {section === "Plan" && (
        <>
          <h3>Preparation plan</h3>
          <strong>{rounds[round]}</strong>
          <p>{advice.plan}</p>
          <h3>Company and role checks</h3>
          <p>{advice.research}</p>
          {interviewSignals(job.description).map((signal) => (
            <p className="warning" key={signal}>
              {signal}
            </p>
          ))}
          <Button
            icon={CalendarDays}
            disabled={!!busy}
            onClick={() =>
              void run({
                action: "planTasks",
                items: [
                  {
                    category: "Practice",
                    job: job.id,
                    title: `${round}: ${job.company}`.slice(0, 250),
                    detail: `${rounds[round]}\n${advice.plan}`.slice(0, 1200),
                    due: job.interviewAt?.slice(0, 10) ?? "",
                  },
                ],
              })
            }
          >
            Add rehearsal to Today
          </Button>
          {!!stories.length && (
            <>
              <h3>Interview stories</h3>
              {stories.slice(0, 4).map(({ proof, skills }) => (
                <details key={proof.at}>
                  <summary>
                    {proof.title} /{" "}
                    {skills.map((item) => item.skill).join(", ") || "General"}
                  </summary>
                  <p>{proof.interview}</p>
                  <small>Source: {proof.reference}</small>
                </details>
              ))}
            </>
          )}
          <div className="actions">
            <Button icon={Sparkles} onClick={() => open("agent", job.id)}>
              Ask agent
            </Button>
            <Button
              icon={ArrowRight}
              primary
              onClick={() => setSection("Practice")}
            >
              Practice now
            </Button>
          </div>
        </>
      )}
      {section === "Practice" && (
        <>
          <span className="muted">
            Question {position + 1} of {questions.length}
          </span>
          <h3>{questions[position]}</h3>
          <Field label="Your answer">
            <textarea
              rows={5}
              maxLength={3000}
              value={answer}
              onChange={(event) => {
                setAnswer(event.target.value);
                setFeedback("");
              }}
            />
          </Field>
          {feedback && (
            <p className="inline-tip">
              {feedback}{" "}
              {!/learned|reflect|next time|differently/i.test(answer) &&
                "Add a reflection: what would you change next time?"}{" "}
              / {answer.trim().split(/\s+/).length} words
            </p>
          )}
          <div className="actions">
            <Button
              icon={MessageSquare}
              disabled={!answer.trim()}
              onClick={() => setFeedback(practiceFeedback(answer))}
            >
              Check STAR structure
            </Button>
            <Button
              primary
              disabled={!feedback || !!busy}
              icon={ChevronRight}
              onClick={async () => {
                if (
                  await run(
                    {
                      action: "note",
                      id: job.id,
                      practice: true,
                      note: `${round}: ${questions[position]}\n${answer}\n${feedback}`,
                    },
                    "Practice answer saved",
                  )
                )
                  next();
              }}
            >
              Save and continue
            </Button>
          </div>
        </>
      )}
      {section === "Debrief" && (
        <>
          {interviewSignals(notes).map((signal) => (
            <p className="warning" key={signal}>
              {signal}
            </p>
          ))}
          <Field label="Questions asked, what worked and gaps to revisit">
            <textarea
              rows={5}
              value={notes}
              maxLength={4500}
              onChange={(event) => setNotes(event.target.value)}
            />
          </Field>
          <div className="actions">
            <Button
              icon={Check}
              primary
              disabled={!notes.trim() || !!busy}
              onClick={async () => {
                if (
                  await run(
                    {
                      action: "note",
                      id: job.id,
                      practice: true,
                      note: `Debrief: ${notes}`,
                    },
                    "Debrief saved",
                  )
                )
                  setNotes("");
              }}
            >
              Save debrief
            </Button>
            <Button onClick={() => open("outreach", job.id)}>
              Thank-you draft
            </Button>
          </div>
          {job.events
            .filter((item) => item.type === "practice")
            .map((event, index) => (
              <p key={index} className="note">
                {event.text}
              </p>
            ))}
        </>
      )}
      {section === "Offer" && (
        <>
          <h3>Offer review</h3>
          <p>
            {job.salary || "Compensation unknown"} · {job.mode} · {job.location}
          </p>
          <PackageEditor job={job} />
          <Field label="Terms to review (processed in this browser)">
            <textarea
              rows={5}
              value={contract}
              onChange={(event) => setContract(event.target.value)}
            />
          </Field>
          {interviewSignals(contract).map((signal) => (
            <p className="warning" key={signal}>
              {signal}
            </p>
          ))}
          {[
            "probation",
            "notice",
            "non-compete",
            "relocation",
            "intellectual property",
            "repayment",
            "equity",
            "termination",
            "fixed term",
          ]
            .filter((term) => contract.toLowerCase().includes(term))
            .map((term) => (
              <p className="inline-tip" key={term}>
                Ask how the {term} clause applies, what it costs and when it
                ends.
              </p>
            ))}
          <p>
            Confirm fixed pay, bonus, vesting, work location, benefits and start
            date in writing. Review any binding restrictions with a qualified
            adviser.
          </p>
          <div className="actions">
            <Button onClick={() => open("compare", job.id)}>
              Compare roles
            </Button>
            <Button onClick={() => open("outreach", job.id)}>
              Draft negotiation
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

export function Interviews() {
  const {
    data: { workspace },
    jobId,
    navigate,
  } = useApp();
  const jobs = workspace.jobs.filter((job) => job.stage !== "Hidden");
  const selected =
    jobs.find((job) => job.id === jobId) ||
    jobs.find((job) => job.stage === "Interview") ||
    jobs[0];
  return (
    <section className="workspace-page stack readable">
      <h1>Interview prep</h1>
      {selected ? (
        <>
          <Field label="Target role">
            <select
              value={selected.id}
              onChange={(event) => navigate("interviews", event.target.value)}
            >
              {jobs.map((job) => (
                <option value={job.id} key={job.id}>
                  {job.company}: {job.title}
                </option>
              ))}
            </select>
          </Field>
          <Practice key={selected.id} job={selected} />
        </>
      ) : (
        <Empty title="No roles to practice yet">
          <Button onClick={() => navigate("matches")}>Find jobs</Button>
        </Empty>
      )}
    </section>
  );
}

export function Skills() {
  const {
    data: { workspace },
    open,
    run,
    busy,
    navigate,
  } = useApp();
  const [hours, setHours] = useState(5);
  const [chosen, setChosen] = useState("");
  const [idea, setIdea] = useState("");
  const gaps = gapsFor(workspace);
  const selected =
    gaps.find(([skill]) => skill === chosen)?.[0] || gaps[0]?.[0];
  const plan = selected ? developmentPlan(workspace, selected, hours) : [];
  const possible = {
    ...workspace.profile,
    cv: `${workspace.profile.cv}\n${selected}`,
  };
  const simulation = workspace.jobs
    .filter((job) => job.stage !== "Hidden")
    .map((job) => ({
      job,
      current: evaluate(job, workspace.profile, workspace.preferences),
      next: evaluate(job, possible, workspace.preferences),
    }))
    .filter((item) => item.next.score > item.current.score);
  const covered = termsIn(idea).filter((term) =>
    gaps.some(([name]) => term === name),
  );
  return (
    <section className="workspace-page stack">
      <div className="page-title">
        <h1>Skill gaps</h1>
        <Button icon={RefreshCw} onClick={() => open("profile")}>
          Update evidence
        </Button>
      </div>
      {!workspace.profile.confirmed || !gaps.length ? (
        <Empty icon={GraduationCap} title="No gap data yet" />
      ) : (
        <div className="learning-grid">
          <section className="stack">
            <h2>Recurring gaps</h2>
            <div className="gap-list">
              {gaps.slice(0, 20).map(([skill, count]) => (
                <button
                  key={skill}
                  aria-pressed={skill === selected}
                  onClick={() => setChosen(skill)}
                >
                  <strong>{skill}</strong>
                  <span>
                    {count} {count === 1 ? "job" : "jobs"}
                  </span>
                  <ChevronRight size={15} />
                </button>
              ))}
            </div>
          </section>
          <section className="stack">
            <h2>What if I learned {selected}?</h2>
            <small>Estimated fit only. Your profile has not changed.</small>
            {simulation.map(({ job, current, next }) => (
              <div key={job.id} className="row between">
                <strong>{job.company}</strong>
                <span className="row">
                  {current.score}% <ArrowRight size={15} />
                  {next.score}%
                </span>
              </div>
            ))}
            <h3>Learning plan</h3>
            <Field label={`Study time: ${hours} hours per week`}>
              <input
                type="range"
                min={1}
                max={15}
                value={hours}
                onChange={(event) => setHours(Number(event.target.value))}
              />
            </Field>
            {plan.map((step) => (
              <div key={step.title}>
                <strong>
                  {step.category} / {step.due}
                </strong>
                <p>{step.detail}</p>
              </div>
            ))}
            <div className="actions">
              <Button
                primary
                icon={CalendarDays}
                disabled={!plan.length || !!busy}
                onClick={() => void run({ action: "planTasks", items: plan })}
              >
                Schedule milestones
              </Button>
              <Button onClick={() => navigate("today")}>Today</Button>
              <Button onClick={() => navigate("tools", "evidence")}>
                Evidence
              </Button>
            </div>
            <a
              className="link"
              target="_blank"
              rel="noreferrer"
              href={`https://learn.microsoft.com/en-us/training/browse/?terms=${encodeURIComponent(selected)}`}
            >
              Find learning resources <ArrowRight size={15} />
            </a>
            <Field label="Evaluate a course or project outline">
              <textarea
                rows={3}
                value={idea}
                onChange={(event) => setIdea(event.target.value)}
              />
            </Field>
            {idea && (
              <p>
                Relevant gaps: {covered.join(", ") || "No direct skill matches"}
              </p>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
