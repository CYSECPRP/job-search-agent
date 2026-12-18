import {
  candidateFacts,
  contains,
  evidenceLines,
  type Fit,
} from "../domain/evaluation.ts";
import { Problem, type Job, type Profile } from "../domain/workspace.ts";

export const headings = [
  "Summary",
  "Education",
  "Experience",
  "Projects",
  "Product, Research & Technical Skills",
  "Achievements & Certifications",
];
const sections = [
  /^(?:professional )?(?:summary|profile)$/i,
  /^education$/i,
  /^(?:(?:work|professional|relevant) )?experience$/i,
  /^(?:selected )?projects$/i,
  /^(?:product, research & )?(?:technical )?skills$/i,
  /^(?:achievements(?: & certifications)?|certifications|awards)$/i,
];
const clean = (input: string) =>
  input
    .normalize("NFKC")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/(\d{4})\s*--\s*/g, "$1-")
    .replace(/\s+/g, " ")
    .trim();
const field = (input: string) => clean(input).replace(/^[\u2022*-]\s+/, "");
const splitRow = (row: string) => row.split(/\s+\|\s+/).map(clean);
const isBullet = (line: string) => /^[-*\u2022]\s+/.test(line);

export function letterSections(text: string) {
  const parts = headings.map(() => [] as string[]);
  let section = -1;
  for (const raw of text.split(/\r?\n/)) {
    const line = clean(raw);
    if (!line) continue;
    const match = sections.findIndex((test) =>
      test.test(line.replace(/:$/, "")),
    );
    if (match >= 0) section = match;
    else if (section >= 0) parts[section].push(line);
  }
  return parts;
}

function groups(lines: string[], project = false) {
  const result: { header: string[]; bullets: string[] }[] = [];
  for (const line of lines) {
    const last = result.at(-1);
    if (last && isBullet(line)) last.bullets.push(field(line));
    else if (
      last &&
      !project &&
      last.header.length === 1 &&
      !last.bullets.length
    )
      last.header.push(line);
    else result.push({ header: [field(line)], bullets: [] });
  }
  return result;
}

export function contactLines(profile: Profile) {
  const links = profile.links.split(/[\s,|;]+/).filter(Boolean);
  const linkedin = links.find((link) =>
    /^(?:https:\/\/)?(?:www\.)?linkedin\.com\/in\//i.test(link),
  );
  return [
    profile.name,
    [profile.phone, profile.email, linkedin].filter(Boolean).join(" | "),
    links.filter((link) => link !== linkedin).join(" | "),
  ].filter(Boolean);
}

export function targetedLetter(
  profile: Profile,
  job: Job,
  fit: Fit,
  density = 0,
) {
  const parts = letterSections(
    evidenceLines(candidateFacts(profile)).join("\n"),
  );
  const relevance = (text: string) =>
    fit.matched.reduce(
      (points, term) =>
        points + (contains(text, term.skill) ? (term.optional ? 1 : 3) : 0),
      0,
    );
  const rank = (items: string[]) =>
    [...items].sort((left, right) => relevance(right) - relevance(left));
  const facts = parts.slice(1).flat().join("\n");
  const keySkills = fit.matched
    .filter((term) => contains(facts, term.skill))
    .slice(0, density ? 4 : 6)
    .map((term) => term.skill);
  const focus = keySkills.length
    ? ` Relevant strengths include ${keySkills.join(", ")}.`
    : "";
  const roles = rank(
    groups(parts[2]).map((entry) => splitRow(entry.header[0])[0]),
  ).slice(0, 2);
  const background =
    roles.length && !density
      ? ` Experience includes ${roles.join(" and ")} roles.`
      : "";
  parts[0] = [
    clean(`Applying for ${job.title} at ${job.company}.${background}${focus}`),
  ];
  for (const section of [2, 3]) {
    const entries = groups(parts[section], section === 3);
    if (section === 3)
      entries.sort(
        (left, right) =>
          relevance(right.header.join(" ")) - relevance(left.header.join(" ")),
      );
    parts[section] = entries.flatMap((entry) => {
      const bullets = rank(entry.bullets);
      const count = density < 2 ? bullets.length : Math.max(1, 4 - density);
      return [
        ...entry.header,
        ...bullets.slice(0, count).map((bullet) => `- ${bullet}`),
      ];
    });
  }
  parts[4] = parts[4].map((line) => {
    const separator = line.indexOf(":");
    const prefix = separator < 0 ? "" : `${line.slice(0, separator)}: `;
    const values = line.slice(separator + 1).split(/,\s*(?![^()]*\))/);
    return (
      prefix +
      rank(values)
        .slice(0, density < 3 ? values.length : 7)
        .join(", ")
    );
  });
  parts[5] = rank(parts[5]).map((line) => `- ${field(line)}`);
  if (parts.some((part) => !part.length)) {
    throw new Problem(
      `Letter template needs: ${headings.filter((_name, index) => !parts[index].length).join(", ")}. Add confirmed entries or select the standard layout.`,
    );
  }
  return [
    contactLines(profile).join("\n"),
    ...parts.map((part, index) => `${headings[index]}\n${part.join("\n")}`),
  ].join("\n\n");
}

const escapeMap: Record<string, string> = {
  "\\": "\\textbackslash{}",
  "^": "\\textasciicircum{}",
  "~": "\\textasciitilde{}",
  "|": "\\textbar{}",
};
export function escapeTex(value: string) {
  return clean(value).replace(
    /[\\{}$&#_%~^|]/g,
    (char) => escapeMap[char] ?? `\\${char}`,
  );
}

function link(value: string, project = false) {
  const target =
    value.includes("@") && !value.includes("/")
      ? `mailto:${value}`
      : /^https:\/\//i.test(value)
        ? value
        : `https://${value}`;
  if (!/^(?:https:\/\/|mailto:)[a-zA-Z0-9@.\-_+~:/?=#%&]+$/.test(target))
    throw new Problem("Review a malformed contact or project URL.");
  const url = new URL(target);
  if (url.username || url.password || url.port)
    throw new Problem("Use a plain HTTPS project or profile URL.");
  const label = project
    ? "\\small [See Project]"
    : escapeTex(value.replace(/^https:\/\//i, "").replace(/\/$/, ""));
  return `\\href{${target.replace(/[%#&]/g, (char) => `\\${char}`)}}{\\underline{${label}}}`;
}

const preamble = String.raw`\documentclass[letterpaper,10pt]{article}
\usepackage[letterpaper,top=0.35in,bottom=0.35in,left=0.42in,right=0.42in]{geometry}
\usepackage[T1]{fontenc}
\usepackage{lmodern}
\usepackage{latexsym,titlesec,marvosym,verbatim,enumitem,fancyhdr,tabularx}
\usepackage[usenames,dvipsnames]{color}
\usepackage[hidelinks]{hyperref}
\input{glyphtounicode}
\pdfgentounicode=1
\pagestyle{fancy}
\fancyhf{}
\renewcommand{\headrulewidth}{0pt}
\renewcommand{\footrulewidth}{0pt}
\urlstyle{same}
\raggedbottom
\raggedright
\setlength{\tabcolsep}{0in}
\titleformat{\section}{\vspace{-5pt}\raggedright\large\bfseries}{}{0em}{}[\titlerule\vspace{-3pt}]
\newcommand{\resumeItem}[1]{\item\small{{#1\vspace{-1.5pt}}}}
\newcommand{\resumeSubheading}[4]{\vspace{-2pt}\item
\begin{tabular*}{0.98\textwidth}[t]{l@{\extracolsep{\fill}}r}
\textbf{#1} & #2 \\
\textit{\small #3} & \textit{\small #4} \\
\end{tabular*}\vspace{-5pt}}
\newcommand{\resumeProjectHeading}[2]{\vspace{-2pt}\item
\begin{tabular*}{0.98\textwidth}{l@{\extracolsep{\fill}}r}
\small #1 & #2 \\
\end{tabular*}\vspace{-5pt}}
\newcommand{\resumeSubHeadingListStart}{\begin{itemize}[leftmargin=0.15in,label={}]}
\newcommand{\resumeSubHeadingListEnd}{\end{itemize}}
\newcommand{\resumeItemListStart}{\begin{itemize}[itemsep=1.5pt,parsep=0pt,label={\small\textbullet}]}
\newcommand{\resumeItemListEnd}{\end{itemize}\vspace{-3pt}}
\begin{document}`;

export function letterTex(text: string, profile: Profile, skills: string[]) {
  const parts = letterSections(text);
  if (
    parts.some((part) => !part.length) ||
    !text.startsWith(contactLines(profile).join("\n") + "\n")
  )
    throw new Problem(
      "Keep the six resume sections and confirmed contact header. Edit contact details in your profile.",
    );
  const terms = skills
    .filter(Boolean)
    .sort((left, right) => right.length - left.length)
    .map((skill) => skill.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const emphasise = (line: string) => {
    if (!terms.length) return escapeTex(line);
    return clean(line)
      .split(new RegExp(`(?<![a-z0-9])(${terms.join("|")})(?![a-z0-9])`, "ig"))
      .map((word, index) =>
        index % 2
          ? `\\textbf{${escapeTex(word)}}`
          : word.replace(
              /[\\{}$&#_%~^|]/g,
              (char) => escapeMap[char] ?? `\\${char}`,
            ),
      )
      .join("");
  };
  const body = [
    preamble,
    "\\begin{center}",
    `\\textbf{\\Huge ${escapeTex(profile.name)}} \\\\ \\vspace{2pt}`,
  ];
  const contacts = contactLines(profile)
    .slice(1)
    .map((row) =>
      splitRow(row)
        .map((item) => (item === profile.phone ? escapeTex(item) : link(item)))
        .join(" \\textbar{} "),
    );
  body.push(
    `\\small ${contacts.join(" \\\\ \\vspace{1.5pt}\n\\small ")}`,
    "\\end{center}",
  );
  const labeled = (line: string) => {
    const position = line.indexOf(":");
    return position < 0
      ? escapeTex(line)
      : `\\textbf{${escapeTex(line.slice(0, position + 1))}} ${escapeTex(line.slice(position + 1))}`;
  };
  for (const [section, lines] of parts.entries()) {
    body.push(`\\section{${escapeTex(headings[section])}}`);
    if (!section)
      body.push(
        `\\vspace{1pt}{\\small ${emphasise(lines.join(" "))}\\par}\\vspace{-3pt}`,
      );
    else if (section < 4) {
      body.push("\\resumeSubHeadingListStart");
      for (const entry of groups(lines, section === 3)) {
        const [title, ...items] = splitRow(entry.header[0]);
        if (section === 3) {
          const url = items.at(-1)?.startsWith("https://")
            ? items.pop()
            : undefined;
          const stack = items.length
            ? ` \\textbar{} \\emph{${escapeTex(items.join(" | "))}}`
            : "";
          body.push(
            `\\resumeProjectHeading{\\textbf{${escapeTex(title)}}${stack}}{${url ? link(url, true) : ""}}`,
          );
        } else {
          const details = splitRow(entry.header[1] ?? "");
          const right = details.length > 1 ? details.pop()! : "";
          const fields = [title, items.join(" | "), details.join(" | "), right];
          body.push(
            `\\resumeSubheading${fields.map((value) => `{${escapeTex(value)}}`).join("")}`,
          );
        }
        if (entry.bullets.length)
          body.push(
            "\\resumeItemListStart",
            ...entry.bullets.map(
              (value) => `\\resumeItem{${emphasise(value)}}`,
            ),
            "\\resumeItemListEnd",
          );
      }
      body.push("\\resumeSubHeadingListEnd");
    } else if (section === 4) {
      body.push(
        "\\begin{itemize}[leftmargin=0.15in,label={}]",
        `\\small{\\item{${lines.map(labeled).join(" \\\\ \\vspace{1.5pt}\n")}}}`,
        "\\end{itemize}",
      );
    } else
      body.push(
        "\\resumeItemListStart",
        ...lines.map((line) => `\\resumeItem{${labeled(field(line))}}`),
        "\\resumeItemListEnd",
      );
  }
  return [...body, "\\end{document}", ""].join("\n");
}
