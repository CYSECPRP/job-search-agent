export const publicSite = "https://cysecprp.github.io/job-search-agent/";

export function approvedPublicForm(page, packet, boards) {
  if (!page || !URL.canParse(page) || packet?.pdf) return false;
  const source = new URL(page);
  if (source.origin + source.pathname !== publicSite) return false;
  const match = /^([a-z]+)-(\d+)$/.exec(packet?.version);
  if (!match) return false;
  const board = boards.find((item) => item.slug === match[1]);
  return !!board && board.url.replaceAll("{id}", match[2]) === packet.target;
}

export function fillApplication(packet) {
  if (
    Date.now() >= packet.expires ||
    location.href !== new URL(packet.target).href
  )
    return 0;
  const aliases = new Map([
    ["full name", "name"],
    ["your name", "name"],
    ["name", "name"],
    ["first name", "firstName"],
    ["given name", "firstName"],
    ["last name", "lastName"],
    ["family name", "lastName"],
    ["portfolio", "portfolio"],
    ["portfolio url", "portfolio"],
    ["personal website", "portfolio"],
    ["email address", "email"],
    ["email", "email"],
    ["e-mail", "email"],
    ["phone number", "phone"],
    ["mobile number", "phone"],
    ["phone", "phone"],
    ["current location", "location"],
    ["location", "location"],
    ["linkedin profile", "linkedin"],
    ["linkedin url", "linkedin"],
    ["linkedin", "linkedin"],
    ["github", "github"],
    ["github url", "github"],
    ["resume", "file"],
    ["cv", "file"],
    ["upload resume", "file"],
    ["resume/cv", "file"],
  ]);
  const inputs = new Map();
  const answers = new Map();
  for (const answer of packet.answers ?? []) {
    if (
      !/^(?:why |describe |tell us about |what interests |what attracted |how would you |share an example )/.test(
        answer.prompt,
      )
    )
      continue;
    if (
      /password|passcode|token|sponsor|salary|compensation|visa|consent|signature|authori[sz]|secret|personal identif|\botp\b|bank|aadhaar|passport|disab|ethnic|gender|notice period|medical|certify|attest|citizen|religion|\bnda\b|\bctc\b|agreement|non[- ]?disclosure|privacy policy/i.test(
        answer.prompt,
      )
    )
      continue;
    answers.set(
      answer.prompt,
      answers.has(answer.prompt) ? null : answer.value,
    );
  }
  for (const element of document.querySelectorAll("input,textarea")) {
    if (
      !["text", "email", "tel", "url", "textarea", "file"].includes(
        element.type,
      ) ||
      element.disabled ||
      element.readOnly ||
      element.matches(":disabled") ||
      /password|one-time-code|cc-|webauthn/.test(element.autocomplete) ||
      !element.getClientRects().length ||
      element.closest('[hidden],[aria-hidden="true"],[inert]')
    )
      continue;
    const style = getComputedStyle(element);
    if (style.visibility !== "visible" || style.opacity === "0") continue;
    if (
      typeof element.checkVisibility === "function" &&
      !element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    )
      continue;
    const heading = element
      .closest('[role="listitem"]')
      ?.querySelector('[role="heading"]');
    const label = (
      element.labels?.[0]?.innerText ||
      heading?.innerText ||
      element.getAttribute("aria-label") ||
      ""
    )
      .trim()
      .toLowerCase()
      .replace(/[?: *]+$/, "");
    const key =
      aliases.get(label) ??
      (answers.has(label) ? `answer:${label}` : undefined) ??
      (/^(?:why (?:this (?:company|role)|do you want to work here)|motivation|cover letter)$/.test(
        label,
      )
        ? label
        : "");
    if (!key || (key === "file") !== (element.type === "file")) continue;
    inputs.set(key, inputs.has(key) ? null : element);
  }
  let count = 0;
  for (const [key, element] of inputs) {
    if (!element || element.value) continue;
    if (key === "file") {
      if (
        !packet.pdf ||
        location.hostname === "docs.google.com" ||
        (element.accept && !/\.pdf|application\/pdf/i.test(element.accept))
      )
        continue;
      const transfer = new DataTransfer();
      const bytes = Uint8Array.from(atob(packet.pdf.base64), (char) =>
        char.charCodeAt(0),
      );
      transfer.items.add(
        new File([bytes], "Resume.pdf", { type: "application/pdf" }),
      );
      element.files = transfer.files;
    } else {
      const value = key.startsWith("answer:")
        ? answers.get(key.slice(7))
        : packet.fields[key];
      if (
        !value ||
        typeof value !== "string" ||
        (element.maxLength >= 0 && value.length > element.maxLength)
      )
        continue;
      const prototype =
        element instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value").set.call(
        element,
        value,
      );
    }
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    count++;
  }
  return count;
}
