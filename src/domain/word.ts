import { Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";

export const heading = (line: string) =>
  /^[A-Z][A-Z &/]{2,39}$/.test(line) ||
  /^(?:professional |technical |work |relevant )?(?:profile|summary|skills|experience|projects|education|certifications|awards|publications|languages|volunteering|achievements|competencies|highlights|research|training|interests|qualifications)\s*:?$/i.test(
    line,
  );
export const linesOf = (text: string) =>
  text
    .replace(/\r/g, "")
    .trim()
    .split("\n")
    .map((line) => line.trim());

export async function wordBytes(text: string) {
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
  const document = new Document({ sections: [{ children }] });
  return new Uint8Array(await Packer.toArrayBuffer(document));
}
