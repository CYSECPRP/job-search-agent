import { useState } from "react";
import {
  Check,
  ExternalLink,
  Link2,
  Puzzle,
  Save,
  Send,
  Unlink,
} from "lucide-react";
import {
  destinationFor,
  formTarget,
  googleForm,
  shortForm,
  type FormPacket,
} from "../domain/forms.ts";
import type { Job, Kit } from "../domain/workspace.ts";
import { Button, CheckField, Field, useApp } from "./shared";

type Browser = Window & {
  chrome?: {
    runtime?: {
      sendMessage: (id: string, packet: FormPacket) => Promise<boolean>;
    };
  };
};
const extensionKey = "rolelane-form-assistant";
const extensionId = () =>
  typeof window === "undefined"
    ? ""
    : (localStorage.getItem(extensionKey) ?? "");

export function Connections() {
  const { data, busy, run, notify, linkLinkedIn } = useApp();
  const [extension, setExtension] = useState(extensionId);
  const [channels, setChannels] = useState(
    data.telegram?.channels.join(", ") ?? "",
  );
  const [alerts, setAlerts] = useState(data.telegram?.alerts ?? true);
  const [consent, setConsent] = useState(false);
  const [pairing, setPairing] = useState("");
  return (
    <>
      <div className="data-row">
        <div>
          <h3>LinkedIn</h3>
          <small>
            {data.linkedIn
              ? `Connected / ${data.linkedIn.name || "OpenID"}`
              : "Sign-in and basic profile only"}
          </small>
        </div>
        {!data.local &&
        !data.linkedIn &&
        process.env.NEXT_PUBLIC_LINKEDIN_OIDC === "1" ? (
          <Button icon={Link2} onClick={linkLinkedIn}>
            Connect LinkedIn
          </Button>
        ) : (
          !data.linkedIn && <small>Not configured</small>
        )}
      </div>
      <div className="stack py-4">
        <div className="row between">
          <h3>Telegram</h3>
          <small>
            {!data.telegram
              ? "Not configured"
              : data.telegram.connected
                ? "Connected"
                : "Not paired"}
          </small>
        </div>
        {data.telegram && !data.telegram.connected && (
          <>
            <CheckField
              label="Connect my private bot chat for job intake and private alerts."
              checked={consent}
              onChange={setConsent}
            />
            <div className="actions">
              <Button
                disabled={!!busy || !consent}
                icon={Send}
                onClick={async () => {
                  const result = await run({
                    action: "telegramPair",
                    confirm: true,
                  });
                  if (result?.url) setPairing(result.url);
                }}
              >
                Create pairing link
              </Button>
              {pairing && consent && (
                <a
                  className="btn"
                  href={pairing}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={15} /> Open private chat (10 min)
                </a>
              )}
              {pairing && (
                <Button onClick={() => location.reload()}>
                  Check connection
                </Button>
              )}
            </div>
          </>
        )}
        {data.telegram?.connected && (
          <>
            <Field label="Authorized group or channel IDs (up to five)">
              <input
                value={channels}
                onChange={(event) => setChannels(event.target.value)}
                placeholder="Private messages only"
              />
            </Field>
            <CheckField
              label="Send draft and review alerts to my private chat"
              checked={alerts}
              onChange={setAlerts}
            />
            <CheckField
              label="I have permission to import job posts from these chats."
              checked={consent}
              onChange={setConsent}
            />
            <div className="actions">
              <Button
                icon={Save}
                disabled={!!busy || (!!channels.trim() && !consent)}
                onClick={() =>
                  void run(
                    {
                      action: "telegramSettings",
                      channels: channels.split(/[,\s]+/).filter(Boolean),
                      alerts,
                      confirm: true,
                    },
                    "Telegram preferences saved",
                  )
                }
              >
                Save Telegram
              </Button>
              <Button
                icon={Unlink}
                disabled={!!busy}
                onClick={async () => {
                  await run(
                    { action: "telegramDisconnect" },
                    "Telegram disconnected",
                  );
                  setConsent(false);
                  setPairing("");
                  setChannels("");
                }}
              >
                Disconnect
              </Button>
            </div>
          </>
        )}
      </div>
      <div className="stack py-4">
        <h3>Chrome / Edge form assistant</h3>
        <Field label="Trusted Rolelane extension ID on this device">
          <input
            spellCheck={false}
            autoComplete="off"
            value={extension}
            maxLength={32}
            onChange={(event) => setExtension(event.target.value.trim())}
          />
        </Field>
        <div className="actions">
          <Button
            icon={Puzzle}
            disabled={!/^[a-p]{32}$/.test(extension)}
            onClick={() => {
              localStorage.setItem(extensionKey, extension);
              notify("Extension ID saved on this device");
            }}
          >
            Save extension ID
          </Button>
          <Button
            icon={Unlink}
            onClick={() => {
              localStorage.removeItem(extensionKey);
              setExtension("");
              notify("Extension ID removed");
            }}
          >
            Forget
          </Button>
        </div>
      </div>
    </>
  );
}

export function FormHandoff({ job, kit }: { job: Job; kit: Kit }) {
  const { busy, run, notify } = useApp();
  const [resolved, setResolved] = useState("");
  const [attach, setAttach] = useState(false);
  const [staged, setStaged] = useState(false);
  const target = formTarget(job);
  const destination = target ?? destinationFor(job);
  if (!destination || job.source === "Sample") return null;
  const short = shortForm(destination);
  const assistant = extensionId();
  const ready = kit.audit.Resume.checks.every((item) => item.pass);
  async function stage() {
    const runtime = (window as Browser).chrome?.runtime;
    if (!runtime?.sendMessage || !assistant)
      return notify(
        "Connect the Rolelane extension in Settings on this browser.",
        true,
      );
    const result = await run({
      action: "stageForm",
      id: job.id,
      version: kit.id,
      attach,
      confirm: true,
    });
    if (!result?.form) return;
    try {
      if (!(await runtime.sendMessage(assistant, result.form)))
        throw new Error();
      setStaged(true);
      notify(
        "Staged for 5 minutes. Final submission stays on the employer form.",
      );
    } catch {
      notify(
        "The extension did not accept this handoff. Check its ID and allowed origin.",
        true,
      );
    }
  }
  return (
    <section className="stack compact divider">
      <div className="row between">
        <h3>Application destination</h3>
        {job.verifiedAt && <span className="tag yes">Checked by you</span>}
      </div>
      <a
        className="link break-all"
        href={destination}
        target="_blank"
        rel="noreferrer"
      >
        {destination}
      </a>
      {!job.verifiedAt && (
        <>
          {short && (
            <Field label="Final Google Form URL after opening the short link">
              <input
                type="url"
                value={resolved}
                onChange={(event) => setResolved(event.target.value)}
              />
            </Field>
          )}
          <Button
            icon={Check}
            disabled={!!busy || (short && !googleForm(resolved))}
            onClick={() =>
              void run({
                action: "verifyPosting",
                id: job.id,
                formUrl: resolved || undefined,
                confirm: true,
              })
            }
          >
            I verified this employer and destination
          </Button>
        </>
      )}
      {target && job.verifiedAt && (
        <>
          {googleForm(target) ? (
            <small>Google sign-in and file selection stay on the form.</small>
          ) : (
            <CheckField
              checked={attach}
              disabled={!ready}
              onChange={setAttach}
              label="Include the verified resume for a permitted file field"
            />
          )}
          <div className="actions">
            <Button
              icon={Puzzle}
              disabled={!!busy || !assistant}
              onClick={() => void stage()}
            >
              {staged ? "Restage fields" : "Stage fields for permitted prefill"}
            </Button>
            <Button
              icon={Save}
              disabled={!!busy}
              onClick={() =>
                void run({
                  action: "file",
                  id: job.id,
                  version: kit.id,
                  kind: "Resume",
                  format: "pdf",
                })
              }
            >
              {kit.letter?.engine === "Letter preview"
                ? "Download proof"
                : "Download resume"}
            </Button>
            {!assistant && <small>Extension not connected</small>}
          </div>
        </>
      )}
    </section>
  );
}
