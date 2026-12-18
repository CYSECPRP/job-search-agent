import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import PDFDocument from "pdfkit";
import { extractText, getDocumentProxy } from "unpdf";
import { literal } from "../domain/evaluation.ts";
import {
  Problem,
  type Audit,
  type Kit,
  type Profile,
} from "../domain/workspace.ts";
import { contactLines, headings, letterSections, letterTex } from "./letter.ts";

const run = promisify(execFile);
export const digest = (bytes: Uint8Array | string) =>
  createHash("sha256").update(bytes).digest("hex");

async function compile(source: string, created: string) {
  const directory = await mkdtemp(join(tmpdir(), "rolelane-"));
  try {
    await writeFile(join(directory, "resume.tex"), source, { mode: 0o600 });
    const settings = {
      cwd: directory,
      windowsHide: true,
      timeout: 12000,
      maxBuffer: 524288,
      env: {
        NODE_ENV: process.env.NODE_ENV,
        PATH: process.env.PATH,
        SystemRoot: process.env.SystemRoot,
        HOME: directory,
        TEMP: directory,
        TMP: directory,
        TEXMFOUTPUT: directory,
        TEXMFHOME: directory,
        openin_any: "p",
        openout_any: "p",
        shell_escape: "f",
        SOURCE_DATE_EPOCH: String(Math.floor(Date.parse(created) / 1000)),
        FORCE_SOURCE_DATE: "1",
      },
    };
    const engine = process.env.JOB_AGENT_PDFLATEX || "pdflatex";
    const args = [
      "-no-shell-escape",
      "-halt-on-error",
      "-interaction=nonstopmode",
      "-file-line-error",
      "resume.tex",
    ];
    await run(engine, args, settings);
    const { stdout } = await run(engine, args, settings);
    const bytes = await readFile(join(directory, "resume.pdf"));
    if (
      bytes.length > 2000000 ||
      !bytes.subarray(0, 5).equals(Buffer.from("%PDF-"))
    )
      throw new Error();
    return {
      bytes,
      overflow: /Overfull \\[hv]box|Missing character:/i.test(stdout),
    };
  } catch (error) {
    if (
      (error as NodeJS.ErrnoException).code === "ENOENT" &&
      !process.env.JOB_AGENT_PDFLATEX &&
      !process.env.JOB_AGENT_DATABASE_URL &&
      process.env.JOB_AGENT_REQUIRE_TEX !== "1"
    )
      return null;
    throw new Problem(
      "pdfLaTeX could not build the resume. Check font support, TeX packages and the document fields.",
      422,
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function proofPdf(text: string, profile: Profile, created: string) {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "LETTER",
      margins: { top: 25.2, bottom: 25.2, left: 30.24, right: 30.24 },
      info: { Title: "Resume", CreationDate: new Date(created) },
    });
    const blocks: Buffer[] = [];
    doc.on("data", (block) => blocks.push(block));
    doc.on("end", () => resolve(Buffer.concat(blocks)));
    doc.on("error", reject);
    doc.font("Times-Bold").fontSize(23).text(profile.name, { align: "center" });
    for (const line of contactLines(profile).slice(1)) {
      doc.font("Times-Roman").fontSize(9);
      const start = doc.y;
      let left = (612 - doc.widthOfString(line)) / 2;
      doc.text(line, 30.24, start, { align: "center", lineGap: 1 });
      for (const value of line.split(" | ")) {
        const width = doc.widthOfString(value);
        if (value !== profile.phone)
          doc.link(
            left,
            start,
            width,
            10,
            value === profile.email ? `mailto:${value}` : value,
          );
        left += width + doc.widthOfString(" | ");
      }
    }
    for (const [index, lines] of letterSections(text).entries()) {
      doc
        .moveDown(0.45)
        .font("Times-Bold")
        .fontSize(12)
        .text(headings[index], 30.24);
      doc.moveTo(30.24, doc.y).lineTo(581.76, doc.y).lineWidth(0.5).stroke();
      doc.y += 3;
      for (const line of lines) {
        const row = line.split(" | ");
        if (row.length > 1 && index > 0 && index < 4) {
          const right = row.pop()!;
          const href = right.startsWith("https://");
          const start = doc.y;
          doc
            .font("Times-Bold")
            .fontSize(9.6)
            .text(row.join(" | "), 40, start, { width: 409 });
          const end = doc.y;
          doc
            .font("Times-Italic")
            .fontSize(9)
            .text(href ? "[See Project]" : right, 451, start, {
              width: 125,
              align: "right",
              link: href ? right : undefined,
            });
          doc.y = Math.max(end, doc.y) + 1;
        } else
          doc
            .font("Times-Roman")
            .fontSize(9.3)
            .text(line, index ? 41 : 30.24, doc.y, {
              width: index ? 535 : 551,
              indent: line.startsWith("- ") ? 7 : 0,
              lineGap: 0.7,
              paragraphGap: 1,
            });
      }
    }
    doc.end();
  });
}

const normalized = (value: string) =>
  value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "");

export async function renderLetter(
  text: string,
  profile: Profile,
  terms: string[],
  highlights: string[],
  created: string,
) {
  const source = letterTex(text, profile, highlights);
  const native = await compile(source, created);
  const bytes = native?.bytes ?? (await proofPdf(text, profile, created));
  const letter: NonNullable<Kit["letter"]> = {
    source,
    format: "letter-v1",
    digest: digest(bytes),
    engine: native ? "pdfLaTeX" : "Letter preview",
  };
  const document = await getDocumentProxy(Uint8Array.from(bytes));
  try {
    const page = await document.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    const { text: extracted } = await extractText(document, {
      mergePages: true,
    });
    const flat = normalized(extracted);
    let cursor = 0;
    const ordered = headings.every((name) => {
      const position = flat.indexOf(normalized(name), cursor);
      cursor = position + normalized(name).length;
      return position >= 0;
    });
    const links = (await page.getAnnotations())
      .map((item) => item.url as string | undefined)
      .filter(Boolean);
    const fields = [
      profile.name,
      profile.email,
      profile.phone,
      ...profile.links
        .split(/[\s|,;]+/)
        .map((link) => link.replace(/^https:\/\//, "")),
    ];
    const addresses = [
      `mailto:${profile.email}`,
      ...(text.match(/https:\/\/[^\s|]+/g) ?? []),
    ];
    const lines = letterSections(text)
      .flat()
      .flatMap((line) => line.split(" | "))
      .filter((value) => !value.startsWith("https://"));
    const audit: Audit = {
      pages: document.numPages,
      text: extracted,
      covered: terms.filter((term) => literal(extracted, term)),
      missing: terms.filter((term) => !literal(extracted, term)),
      checks: [
        {
          label: "One Letter page",
          pass:
            document.numPages === 1 &&
            Math.abs(viewport.width - 612) < 1 &&
            Math.abs(viewport.height - 792) < 1,
        },
        {
          label: "Selectable text",
          pass: !!flat && !/\ufffd|\(cid:\d+\)|\u0000/.test(extracted),
        },
        {
          label: "Section order",
          pass: ordered,
        },
        {
          label: "Contact details",
          pass: fields
            .filter(Boolean)
            .every((value) => flat.includes(normalized(value))),
        },
        {
          label: "Entry and date extraction",
          pass: lines.every((line) => flat.includes(normalized(line))),
        },
        {
          label: "Profile and project links",
          pass: addresses.every((value) =>
            links.some(
              (link) => link?.replace(/\/$/, "") === value.replace(/\/$/, ""),
            ),
          ),
        },
        {
          label: "pdfLaTeX layout verified",
          pass: !!native && !native.overflow,
        },
      ],
    };
    return {
      letter,
      audit,
      bytes,
      overflow: document.numPages !== 1 || !!native?.overflow,
    };
  } finally {
    await document.loadingTask.destroy();
  }
}
