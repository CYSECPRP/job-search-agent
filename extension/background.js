import { approvedPublicForm, fillApplication, publicSite } from "./form.js";

const allowed = chrome.runtime
  .getManifest()
  .externally_connectable.matches[0].slice(0, -2);
const pages = `${allowed}/` === publicSite;
const origin =
  allowed === "http://127.0.0.1" ? `${allowed}:3000` : new URL(allowed).origin;

async function stage(packet, page) {
  if (
    !packet?.fields ||
    !packet.version ||
    !Number.isSafeInteger(packet.expires) ||
    packet.expires <= Date.now() ||
    packet.expires > Date.now() + 300000
  )
    return false;
  const target = new URL(packet.target);
  if (pages) {
    const boards = await (
      await fetch(chrome.runtime.getURL("boards.json"))
    ).json();
    if (!approvedPublicForm(page, packet, boards)) return false;
  }
  if (
    target.protocol !== "https:" ||
    target.port ||
    target.username ||
    target.password ||
    (!pages &&
      !(
        /^[a-z0-9-]+\.(?:wd\d{1,3}\.myworkdayjobs|recruitee)\.com$/.test(
          target.hostname,
        ) ||
        [
          "apply.workable.com",
          "jobs.smartrecruiters.com",
          "docs.google.com",
          "boards.greenhouse.io",
          "job-boards.greenhouse.io",
          "jobs.lever.co",
          "jobs.ashbyhq.com",
        ].includes(target.hostname)
      ))
  )
    return false;
  if (
    target.hostname === "docs.google.com" &&
    (!/^\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/viewform\/?$/.test(
      target.pathname,
    ) ||
      packet.pdf)
  )
    return false;
  if (packet.pdf) {
    if (
      !packet.pdf.base64.startsWith("JVBERi0") ||
      packet.pdf.base64.length > 2800000
    )
      return false;
    const bytes = Uint8Array.from(atob(packet.pdf.base64), (char) =>
      char.charCodeAt(0),
    );
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    if (
      Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join(
        "",
      ) !== packet.pdf.digest
    )
      return false;
  }
  await chrome.storage.session.set({ packet });
  await chrome.alarms.create("clear", { when: packet.expires });
  await chrome.action.setBadgeText({ text: "1" });
  return true;
}

chrome.runtime.onMessageExternal.addListener((packet, sender, respond) => {
  if (sender.origin !== origin || sender.frameId !== 0) return false;
  stage(packet, sender.url).then(respond, () => respond(false));
  return true;
});

async function clear() {
  await chrome.storage.session.remove("packet");
  await chrome.action.setBadgeText({ text: "" });
}

chrome.alarms.onAlarm.addListener(async () => {
  const { packet } = await chrome.storage.session.get("packet");
  if (!packet || packet.expires <= Date.now()) await clear();
});

let filling = false;
chrome.action.onClicked.addListener(async (tab) => {
  if (filling) return;
  filling = true;
  try {
    const { packet } = await chrome.storage.session.get("packet");
    if (!packet || Date.now() >= packet.expires) return await clear();
    if (tab.url !== new URL(packet.target).href) {
      await chrome.action.setTitle({
        title: "Open the exact verified application link",
      });
      return;
    }
    await clear();
    const [outcome] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: fillApplication,
      args: [packet],
    });
    await chrome.action.setTitle({
      title: `${outcome.result} fields filled. Review before submitting.`,
    });
  } catch {
    await chrome.action.setTitle({
      title: "Form unavailable. Complete this application manually.",
    });
  } finally {
    filling = false;
  }
});
