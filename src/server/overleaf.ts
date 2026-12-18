import { parseMinimal } from "@unified-latex/unified-latex-util-parse";
import { printRaw } from "@unified-latex/unified-latex-util-print-raw";
import type { Node } from "@unified-latex/unified-latex-types";
import { Problem } from "../domain/workspace.ts";

const symbols: Record<string, string> = {
  "&": "&",
  "%": "%",
  "#": "#",
  _: "_",
  $: "$",
  "{": "{",
  "}": "}",
  textbar: " | ",
  textbullet: "- ",
  textbackslash: "\\",
  textasciitilde: "~",
  textasciicircum: "^",
  "\\": "\n",
  newline: "\n",
  par: "\n",
  item: "\n",
  quad: " ",
  qquad: " ",
};

function readNodes(nodes: Node[], depth = 0): string {
  if (depth > 32)
    throw new Problem(
      "This document is nested too deeply. Paste its visible text instead.",
    );
  let output = "";
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    if (node.type === "whitespace") output += " ";
    if (node.type === "parbreak") output += "\n";
    if (node.type === "string") output += node.content;
    if (node.type === "group" || node.type === "environment") {
      const content = readNodes(node.content, depth + 1);
      output +=
        node.type === "environment"
          ? `\n${content.replace(/^\s*\[[^\]]*\]/, "")}\n`
          : content;
    }
    if (node.type !== "macro") continue;
    const next = (plain = false) => {
      while (
        nodes[index + 1]?.type === "whitespace" ||
        nodes[index + 1]?.type === "comment"
      )
        index++;
      const group = nodes[index + 1];
      if (group?.type !== "group") return "";
      index++;
      return (
        plain ? printRaw(group.content) : readNodes(group.content, depth + 1)
      ).trim();
    };
    switch (node.content) {
      case "section":
      case "subsection":
        if (printRaw(nodes[index + 1] ?? []) === "*") index++;
        output += `\n\n${next()}\n`;
        break;
      case "resumeSubheading":
        output += `\n\n${next()} | ${next()}\n${next()} | ${next()}\n`;
        break;
      case "resumeProjectHeading":
        output += `\n\n${next()} | ${next()}\n`;
        break;
      case "resumeItem":
        output += `\n- ${next()}`;
        break;
      case "href": {
        const destination = next(true).replace(/\\([%_&#])/g, "$1");
        const visible = next();
        output += /^https:\/\//i.test(destination) ? destination : visible;
        break;
      }
      case "url":
        output += next(true);
        break;
      case "vspace":
      case "hspace":
      case "label":
      case "color":
      case "fontsize":
        next(true);
        break;
      default:
        if (Object.hasOwn(symbols, node.content))
          output += symbols[node.content];
    }
  }
  return output;
}

export function readOverleaf(source: string) {
  if (source.length > 100000)
    throw new Problem("Use a shorter TeX source (100,000 characters maximum).");
  const root = parseMinimal(source);
  const document = root.content.find(
    (node) => node.type === "environment" && printRaw(node.env) === "document",
  );
  const body = readNodes(
    document?.type === "environment" ? document.content : root.content,
  );
  return body
    .replace(/\s*\|\s*/g, " | ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/(\d{4})\s*--\s*/g, "$1-")
    .replace(
      /\b(?:Eager to (?:help|join|work|contribute)|Seeking (?:a |an )?.{0,50} (?:at|with))[^.!?\n]+[.!?]?/gi,
      "",
    )
    .trim();
}
