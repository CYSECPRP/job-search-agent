export const references = {
  career: {
    name: "Career-Ops",
    repo: "career-ops-hq/career-ops",
    release: "career-ops-v2.0.0",
    commit: "9ab43b4eeb5e24db7629983a81a960da5f1c46db",
  },
  jobs: {
    name: "AI Job Search",
    repo: "ai-job-search-dev/ai-job-search",
    release: "v2.3.0",
    commit: "babd3443e7f6b109d621108dfda1016cc595c089",
  },
} as const;
export type Reference = keyof typeof references;
export type VersionReport = {
  project: Reference;
  version: string;
  tools: string[];
  missing: string[];
  unavailable?: boolean;
};

export const toolGroups = [
  {
    label: "Candidate profile",
    target: "profile",
    career: "intake master-profile interview add",
    jobs: "setup",
    scope: "Guided entry",
  },
  {
    label: "Evidence and voice",
    target: "evidence",
    career: "expand",
    jobs: "expand",
    scope: "Confirmed sources",
  },
  {
    label: "Board discovery",
    target: "scan",
    career: "discover scan",
    jobs: "scrape",
    scope: "Opt-in Map and feeds",
  },
  {
    label: "Portal registration",
    target: "sources",
    career: "",
    jobs: "add-portal",
    scope: "Data packs only",
  },
  {
    label: "Capture a posting",
    target: "capture",
    career: "capture auto-pipeline",
    jobs: "",
    scope: "JD and enabled links",
  },
  {
    label: "Rank and batch",
    target: "triage",
    career: "pipeline triage batch",
    jobs: "rank",
    scope: "Private queue",
  },
  {
    label: "Evaluate and compare",
    target: "report",
    career: "oferta ofertas titles eu-swe",
    jobs: "",
    scope: "Role brief and regional checks",
  },
  {
    label: "Employer research",
    target: "research",
    career: "deep",
    jobs: "",
    scope: "Approved pages",
  },
  {
    label: "Hiring contacts",
    target: "contacts",
    career: "contacto",
    jobs: "",
    scope: "Published or confirmed details",
  },
  {
    label: "Unposted role",
    target: "pitch",
    career: "gambit",
    jobs: "",
    scope: "Speculative pitch",
  },
  {
    label: "Project proposal",
    target: "proposal",
    career: "proposal",
    jobs: "",
    scope: "Pilot and outcome",
  },
  {
    label: "Follow-up",
    target: "followup",
    career: "followup",
    jobs: "",
    scope: "Drafts only",
  },
  {
    label: "Resume and letters",
    target: "draft",
    career: "",
    jobs: "apply",
    scope: "Fixed Letter or standard",
  },
  {
    label: "Cover letter",
    target: "cover",
    career: "cover",
    jobs: "",
    scope: "Role-specific angle",
  },
  {
    label: "Application email",
    target: "message",
    career: "email",
    jobs: "",
    scope: "Draft only",
  },
  {
    label: "PDF preview",
    target: "pdf",
    career: "pdf",
    jobs: "",
    scope: "Page and layout review",
  },
  {
    label: "LaTeX export",
    target: "tex",
    career: "latex latex-tex",
    jobs: "",
    scope: "Generated source",
  },
  {
    label: "Text export",
    target: "text",
    career: "text",
    jobs: "",
    scope: "Plain text",
  },
  {
    label: "ATS review",
    target: "ats",
    career: "ats",
    jobs: "",
    scope: "Extracted text and evidence",
  },
  {
    label: "Template library",
    target: "templates",
    career: "",
    jobs: "add-template",
    scope: "Data packs only",
  },
  {
    label: "Form assistance",
    target: "forms",
    career: "apply",
    jobs: "",
    scope: "Permitted pages",
  },
  {
    label: "Application outcomes",
    target: "tracker",
    career: "tracker outcome",
    jobs: "outcome",
    scope: "Confirmed records",
  },
  {
    label: "Reply matching",
    target: "mail",
    career: "reply-watch",
    jobs: "gmail-sync",
    scope: "On demand",
  },
  {
    label: "Notion",
    target: "settings",
    career: "",
    jobs: "notion-sync",
    scope: "Connection required",
  },
  {
    label: "Interview plan",
    target: "Plan",
    career: "interview-prep interview/plan interview-redflag",
    jobs: "interview",
    scope: "Round preparation and red flags",
  },
  {
    label: "Interview practice",
    target: "Practice",
    career: "interview/practice",
    jobs: "",
    scope: "Role-specific STAR rehearsal",
  },
  {
    label: "Interview debrief",
    target: "Debrief",
    career: "interview/debrief",
    jobs: "",
    scope: "Round notes and follow-up",
  },
  {
    label: "Offer review",
    target: "Offer",
    career: "offer-prep",
    jobs: "",
    scope: "Package, terms and negotiation",
  },
  {
    label: "Career development",
    target: "skills",
    career: "training project ideas upskill",
    jobs: "upskill",
    scope: "Gap-led milestones",
  },
  {
    label: "Funnel and calibration",
    target: "insights",
    career: "retro patterns calibrate",
    jobs: "html-report",
    scope: "Historical data",
  },
  {
    label: "Task inbox",
    target: "today",
    career: "agent-inbox inbox",
    jobs: "",
    scope: "Manual resolution",
  },
  {
    label: "Privacy and erasure",
    target: "reset",
    career: "",
    jobs: "reset",
    scope: "Confirmation required",
  },
  {
    label: "Version review",
    target: "releases",
    career: "update",
    jobs: "",
    scope: "Operator installs updates",
  },
] as const;

export type ToolTarget = (typeof toolGroups)[number]["target"];

export function nativeNames(project: Reference) {
  return new Set(
    toolGroups.flatMap((group) => group[project].split(" ")).filter(Boolean),
  );
}
