import { hasApplied } from "./application.ts";
import { evaluate, type Fit } from "./evaluation.ts";
import { type Job, type Workspace } from "./workspace.ts";

export function gapsFor(workspace: Workspace) {
  const counts = new Map<string, number>();
  for (const job of workspace.jobs.filter((job) => job.stage !== "Hidden")) {
    const fit = evaluate(job, workspace.profile, workspace.preferences);
    if (fit.conflicts.length) continue;
    for (const missing of fit.gaps)
      counts.set(missing.skill, (counts.get(missing.skill) ?? 0) + 1);
  }
  return [...counts.entries()].sort((left, right) => right[1] - left[1]);
}

export function coaching(job: Job, fit: Fit, name: string) {
  const term = fit.matched[0]?.skill || "your strongest skill";
  const gap = fit.gaps[0]?.skill || "an unfamiliar tool";
  const evidence = fit.matched.find(
    (item) => item.evidence.length > 30,
  )?.evidence;
  const topic = fit.matched
    .slice(0, 3)
    .map((item) => item.skill)
    .join(", ");
  const reference = `${job.title} at ${job.company}`;
  const hello = "Hello,\n\n";
  const close = `\n\nBest regards,\n${name}`;
  return {
    questions: [
      `What made you apply for the ${job.title} position at ${job.company}?`,
      `Walk me through a project where you used ${term}. What decision did you own?`,
      `What went wrong during that project, and how did you know the fix worked?`,
      `If the team asked you to use ${gap}, how would you get up to speed?`,
      "Describe a tradeoff you made with a teammate. What would you do differently?",
      "What would you like to learn from our team in your first month?",
    ],
    plan: `10 min: read the archived posting for ${reference}. Mark the top two responsibilities.\n\n20 min: prepare a situation, task, action and result for ${term}. ${evidence ? `Start from this evidence: ${evidence}` : "Add a real example to your profile."}\n\n15 min: rehearse an honest answer about ${gap}.\n\n10 min: ask about mentorship, success measures and team structure.`,
    research: `From the posting: ${job.description.split("\n")[0].slice(0, 440)}\n\nVerify on the company careers page: team goals, recent product updates, manager, interview format and compensation. Ask about on-call duties, contract duration and mentorship.`,
    outreach: {
      "Follow-up": `${hello}I wanted to follow up on my application for ${reference}. I am still interested in the work${topic ? ` involving ${term}` : ""}. Is there an updated timeline for next steps?${close}`,
      "Thank you": `${hello}Thank you for taking the time to discuss ${reference}. I appreciated learning about the team and would be glad to share more detail about my experience${topic ? ` with ${term}` : ""}.${close}`,
      Referral: `${hello}I am interested in ${reference}.${topic ? ` My background includes ${topic}.` : ""} Would you be open to a short conversation about the team and whether a referral would make sense?${close}`,
      Proposal: `Proposal for ${job.company}\n\nGoal: agree on the scope of the ${job.title} work.\nDeliverable: a small working example and written handoff${topic ? ` focused on ${term}` : ""}.\n\nCould we confirm the acceptance criteria, timeline and budget before I estimate the full project?${close}`,
      "Unposted role": `Speculative pitch (not an advertised vacancy)\n\n${hello}Would ${job.company} consider a project role${topic ? ` centered on ${term}` : ""}? I would like to identify one recurring task, agree on a useful measure of success and deliver a small pilot for your team to evaluate.${close}`,
      Negotiation: `${hello}Thank you for the offer for ${reference}. Could we review the breakdown of fixed pay, variable pay, benefits and the first compensation review? I would also like to discuss flexibility on the base salary given the role's responsibilities.${close}`,
    },
  };
}

export function replySuggestion(text: string) {
  const signals = [
    [
      /unfortunately|regret to|not (?:be )?(?:moving|proceeding)|other candidates|will not be/i,
      "Rejected",
    ],
    [
      /schedule (?:a|an|your)|invite you.*interview|interview availability/i,
      "Interview",
    ],
    [/assessment|take.home|coding test/i, "Assessment"],
    [/pleased to offer|offer letter|offer of employment/i, "Offer"],
  ] as const;
  const hits = signals.filter(([pattern]) => pattern.test(text));
  return hits.length === 1 ? hits[0][1] : null;
}

export function practiceFeedback(answer: string) {
  const missing = [
    !/\b(when|during|project|team|problem|at)\b/i.test(answer) &&
      "Set the scene in one sentence.",
    !/\b(goal|task|asked|needed|responsible|target)\b/i.test(answer) &&
      "Name the goal you owned.",
    !/\bi (?:[a-z]+ed|built|wrote|led|chose|made|ran|took)\b/i.test(answer) &&
      "Describe your own action with a concrete verb.",
    !/\b(result|improved|reduced|saved|learned|measured|increased)\b|\d/i.test(
      answer,
    ) && "Finish with a verifiable outcome or lesson.",
  ].filter(Boolean);
  return (
    missing.join(" ") ||
    "You covered context, goal, action and outcome. Rehearse in 90 seconds and check any numbers against your source."
  );
}

export function localAnswer(
  workspace: Workspace,
  prompt: string,
  selected?: Job,
) {
  const rankings = workspace.jobs
    .filter((job) => job.stage !== "Hidden" && !hasApplied(job))
    .map((job) => ({
      job,
      fit: evaluate(job, workspace.profile, workspace.preferences),
    }))
    .filter((item) => !item.fit.conflicts.length)
    .sort((left, right) => right.fit.score - left.fit.score);
  const job = selected || rankings[0]?.job;
  if (!job)
    return "No eligible jobs yet. Review the search preferences or add a posting.";
  const fit = evaluate(job, workspace.profile, workspace.preferences);
  const advice = coaching(job, fit, workspace.profile.name);
  if (/interview|practice|prep/i.test(prompt)) return advice.plan;
  if (/follow.up|follow up/i.test(prompt)) return advice.outreach["Follow-up"];
  if (/skill|gap|learn|training|project/i.test(prompt)) {
    const gaps = gapsFor(workspace);
    return gaps.length
      ? `Most frequent gaps: ${gaps
          .slice(0, 4)
          .map(([skill, count]) => `${skill} (${count} roles)`)
          .join(
            ", ",
          )}.\n\nStart with ${gaps[0][0]}. Read the introductory documentation, complete one guided exercise, then extend a real project and record the outcome. Add only completed work to your profile.`
      : "No uncovered skills found in the current eligible jobs.";
  }
  if (/compar|rank|best|shortlist/i.test(prompt))
    return rankings
      .slice(0, 5)
      .map(
        ({ job, fit }) =>
          `${job.company}: ${job.title} (${fit.score}% fit)${fit.gaps.length ? `, check ${fit.gaps[0].skill}` : ""}`,
      )
      .join("\n");
  if (/research|company/i.test(prompt)) return advice.research;
  return `${job.title} at ${job.company}: ${fit.score}% fit.\n\nEvidence: ${fit.matched.map((term) => term.skill).join(", ") || "No confirmed match"}.\nGaps: ${fit.gaps.map((term) => term.skill).join(", ") || "None detected"}.\n${[...fit.conflicts, ...fit.checks, ...fit.flags].join(" ")}`;
}
