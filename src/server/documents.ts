import { join } from "node:path";
import PDFDocument from "pdfkit";
import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { extractText, getDocumentProxy } from "unpdf";
import { unzipSync } from "fflate";
import mammoth from "mammoth";
import { literal } from "../domain/evaluation.ts";
import {
  Problem,
  type Audit,
  type DocumentKind,
  type Documents,
  type Profile,
} from "../domain/workspace.ts";

export async function importText(file: File) {
  if (!file.size || file.size > 4000000)
    throw new Problem("Use a text-based file under 4 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let text: string;
  try {
    if (/\.pdf$/i.test(file.name)) {
      const source = await getDocumentProxy(bytes, { maxImageSize: 8000000 });
      try {
        if (source.numPages > 25)
          throw new Problem("Use a resume of 25 pages or fewer.");
        const result = await extractText(source, { mergePages: false });
        text = result.text.join("\n\n");
      } finally {
        await source.loadingTask.destroy();
      }
    } else if (/\.docx$/i.test(file.name)) {
      let expanded = 0;
      unzipSync(bytes, {
        filter: (item) => {
          expanded += item.originalSize;
          if (expanded > 16000000 || item.name.includes(".."))
            throw new Error();
          return false;
        },
      });
      text = (await mammoth.extractRawText({ buffer: Buffer.from(bytes) }))
        .value;
    } else if (/\.(txt|md|tex)$/i.test(file.name)) {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      if (/\.tex$/i.test(file.name))
        text = text
          .replace(/^[\s\S]*?\\begin\{document\}/, "")
          .replace(/\\(?:begin|end)\{\w+\}/g, "")
          .replace(
            /\\(?:section|subsection|textbf|emph|item|small|large)\*?/gi,
            "",
          )
          .replace(/[{}]/g, "");
    } else throw new Problem("Choose PDF, DOCX, Markdown, TeX or plain text.");
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem(
      "Could not read this file. Paste the resume text instead.",
    );
  }
  const cleaned = text
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B-\u001F\u200B-\u200F\u202A-\u202E]/g, "")
    .trim();
  if (cleaned.length < 25 || cleaned.length > 32000)
    throw new Problem(
      "Use a searchable resume between 25 and 32,000 characters or paste a shorter version.",
    );
  return cleaned;
}

const heading = (line: string) =>
  /^[A-Z][A-Z &/]{2,39}$/.test(line) ||
  /^(?:professional |technical |work |relevant )?(?:profile|summary|skills|experience|projects|education|certifications|awards|publications|languages|volunteering|achievements|competencies|highlights|research|training|interests|qualifications)\s*:?$/i.test(
    line,
  );
const linesOf = (text: string) =>
  text
    .replace(/\r/g, "")
    .trim()
    .split("\n")
    .map((line) => line.trim());
const normalize = (text: string) => text.normalize("NFKC").replace(/\s+/g, "");
export const pageLimits: Record<DocumentKind, number> = {
  Resume: 1,
  CV: 2,
  "Cover letter": 1,
};

export function pdf(
  text: string,
  style: Documents["style"],
  created: string,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const output = new PDFDocument({
      size: "A4",
      margin: 48,
      info: { CreationDate: new Date(created), Title: "Application" },
      compress: true,
    });
    const font = (weight: number) =>
      join(
        process.cwd(),
        "node_modules/@fontsource/noto-sans/files",
        `noto-sans-latin-${weight}-normal.woff`,
      );
    output.registerFont("regular", font(400)).registerFont("bold", font(700));
    const chunks: Buffer[] = [];
    output.on("data", (chunk) => chunks.push(chunk));
    output.on("error", reject);
    output.on("end", () => resolve(Buffer.concat(chunks)));
    const lines = linesOf(text);
    const size = style === "Compact" ? 10 : 10.8;
    const accent = style === "Editorial" ? "#135a55" : "#16222f";
    for (const [index, line] of lines.entries()) {
      if (!line) {
        output.moveDown(0.42);
        continue;
      }
      const section = heading(line);
      output
        .font(!index || section ? "bold" : "regular")
        .fillColor(section || !index ? accent : "#20272c")
        .fontSize(!index ? 19 : section ? 12 : size);
      const spacing = section ? 7 : 2;
      const options = {
        lineGap: style === "Compact" ? 0 : 1.6,
        width: output.page.width - 96,
      };
      const height = output.heightOfString(line, options);
      const keepWithNext =
        section ||
        (/\b(?:19|20)\d\d\b/.test(line) &&
          line.length < 110 &&
          /^[-*]/.test(lines[index + 1] ?? ""));
      if (
        output.y > 48 &&
        output.y + height + spacing + (keepWithNext ? 42 : 0) >
          output.page.height - 48
      )
        output.addPage();
      if (output.y > 48) output.y += spacing;
      output.text(line, options);
    }
    output.end();
  });
}

export async function inspect(
  text: string,
  kind: DocumentKind,
  style: Documents["style"],
  created: string,
  profile: Profile,
  terms: string[],
): Promise<Audit> {
  const bytes = await pdf(text, style, created);
  const parsed = await extractText(new Uint8Array(bytes), {
    mergePages: false,
  });
  const extracted = parsed.text.join("\n");
  const flat = normalize(extracted);
  const checks = [
    {
      label: `Page limit (${pageLimits[kind]})`,
      pass: parsed.totalPages <= pageLimits[kind],
    },
    {
      label: "Selectable text",
      pass: !!flat && !/\ufffd|\(cid:\d+\)|\u0000/.test(extracted),
    },
    { label: "Content and reading order", pass: normalize(text) === flat },
    {
      label: "Contact details",
      pass:
        !!profile.email &&
        [
          profile.name,
          profile.email,
          profile.phone,
          kind === "Cover letter" ? "" : profile.links,
        ]
          .filter(Boolean)
          .every((value) => flat.includes(normalize(value))),
    },
    { label: "Date ranges", pass: !/\d{4}\s*[\u2013\u2014]/.test(extracted) },
    {
      label: "Section breaks",
      pass: parsed.text.every(
        (page) =>
          !/\b(?:EXPERIENCE|EDUCATION|PROJECTS|SKILLS|SUMMARY)\s*$/.test(page),
      ),
    },
  ];
  return {
    pages: parsed.totalPages,
    text: extracted,
    checks,
    covered: terms.filter((term) => literal(extracted, term)),
    missing: terms.filter((term) => !literal(extracted, term)),
  };
}

export async function word(text: string) {
  const children = linesOf(text).map(
    (line, index) =>
      new Paragraph({
        heading: !index
          ? HeadingLevel.TITLE
          : heading(line)
            ? HeadingLevel.HEADING_1
            : undefined,
        keepNext: heading(line),
        spacing: { after: 65 },
        children: [
          new TextRun({
            text: line,
            size: !index ? 34 : heading(line) ? 24 : 21,
            bold: !index || heading(line),
            color: "172525",
          }),
        ],
      }),
  );
  return Packer.toBuffer(new Document({ sections: [{ children }] }));
}

export function latex(text: string) {
  const symbols: Record<string, string> = {
    "\\": "\\textbackslash{}",
    "^": "\\textasciicircum{}",
    "~": "\\textasciitilde{}",
  };
  const body = linesOf(text).map((line, index) => {
    const escaped = line.replace(
      /[\\{}$&#_%~^]/g,
      (char) => symbols[char] ?? `\\${char}`,
    );
    return !index
      ? `{\\LARGE\\bfseries ${escaped}}\\par`
      : heading(line)
        ? `\\section*{${escaped}}`
        : `${escaped}\\par`;
  });
  return [
    "\\documentclass[11pt,a4paper]{article}",
    "\\usepackage[margin=20mm]{geometry}",
    "\\setlength{\\parindent}{0pt}",
    "\\begin{document}",
    ...body,
    "\\end{document}",
  ].join("\n");
}
