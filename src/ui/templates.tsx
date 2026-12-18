import { useState } from "react";
import { Check, Download, FileUp, Play, RotateCcw, Trash2 } from "lucide-react";
import {
  baseTemplate,
  styles,
  templateFields,
  templateSchema,
  type Template,
} from "../domain/workspace.ts";
import type { Result } from "../domain/commands.ts";
import { Button, Field, IconButton, Select, saveBlob, useApp } from "./shared";

export function Templates() {
  const {
    data: { workspace },
    run,
    busy,
    notify,
  } = useApp();
  const presets = workspace.templates ?? [];
  const [pack, setPack] = useState<Template>(
    () =>
      presets.find((item) => item.name === workspace.activeTemplate) ??
      baseTemplate,
  );
  const [test, setTest] = useState<Result["trial"]>();
  const [attachment, setAttachment] = useState("Resume");
  const [confirm, setConfirm] = useState("");
  const change = (values: Partial<Template>) => {
    setTest(undefined);
    setPack((current) => ({ ...current, ...values }));
    setConfirm("");
  };
  const parsed = templateSchema.safeParse(pack);
  return (
    <div className="stack">
      <div className="row between">
        <h2>Template library</h2>
        <small>Active: {workspace.activeTemplate || "Standard"}</small>
      </div>
      {workspace.profile.layout === "letter-v1" && (
        <p className="inline-tip">
          The fixed Letter resume takes priority. Presets apply to your CV and
          cover letter.
        </p>
      )}
      {presets.map((item) => (
        <div className="data-row" key={item.name}>
          <button className="item-title" onClick={() => change(item)}>
            <strong>{item.name}</strong>
            <small>
              {item.style} / {item.priority}
            </small>
          </button>
          <div className="actions compact">
            <Button
              disabled={!!busy || item.name === workspace.activeTemplate}
              onClick={() =>
                void run(
                  { action: "selectTemplate", name: item.name, remove: false },
                  "Preset activated",
                )
              }
            >
              {item.name === workspace.activeTemplate ? "Active" : "Use preset"}
            </Button>
            <IconButton
              icon={Download}
              label={`Export ${item.name}`}
              onClick={() =>
                saveBlob(
                  "rolelane-template.json",
                  JSON.stringify(item, null, 2),
                  "application/json",
                )
              }
            />
            {confirm === item.name ? (
              <Button
                danger
                onClick={async () => {
                  if (
                    await run({
                      action: "selectTemplate",
                      name: item.name,
                      remove: true,
                    })
                  )
                    change(baseTemplate);
                }}
              >
                Confirm removal
              </Button>
            ) : (
              <IconButton
                icon={Trash2}
                label={`Remove ${item.name}`}
                onClick={() => setConfirm(item.name)}
              />
            )}
          </div>
        </div>
      ))}
      <div className="actions">
        <Button icon={RotateCcw} onClick={() => change(baseTemplate)}>
          New from example
        </Button>
        {!!workspace.activeTemplate && (
          <Button
            onClick={() =>
              void run(
                { action: "selectTemplate", name: "", remove: false },
                "Standard template active",
              )
            }
          >
            Use standard
          </Button>
        )}
      </div>
      <label className="upload-area">
        <FileUp size={20} />
        <span>
          <strong>Open template pack</strong>
          <small>Rolelane v1 / JSON or YAML</small>
        </span>
        <input
          type="file"
          aria-label="Open template pack"
          accept=".json,.yaml,.yml"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            try {
              if (file.size > 16000) throw new Error();
              const { parse } = await import("yaml");
              change(
                templateSchema.parse(
                  parse(await file.text(), {
                    maxAliasCount: 0,
                    schema: "core",
                  }),
                ),
              );
            } catch {
              notify(
                "Unsupported template. Choose a data-only Rolelane preset under 16 KB.",
                true,
              );
            }
          }}
        />
      </label>
      <div className="form-grid">
        <Field label="Preset name" full>
          <input
            maxLength={70}
            value={pack.name}
            onChange={(event) => change({ name: event.target.value })}
          />
        </Field>
        <Field label="Type style">
          <Select
            label="Preset style"
            options={styles}
            value={pack.style}
            onChange={(style) => change({ style: style as Template["style"] })}
          />
        </Field>
        <Field label="Lead section">
          <Select
            label="Lead section"
            options={templateSchema.shape.priority.options}
            value={pack.priority}
            onChange={(priority) =>
              change({ priority: priority as Template["priority"] })
            }
          />
        </Field>
        <Field label="Resume headline" full>
          <input
            value={pack.headline}
            maxLength={180}
            onChange={(event) => change({ headline: event.target.value })}
          />
        </Field>
        <Field label="Cover letter wording" full>
          <textarea
            rows={11}
            maxLength={2000}
            value={pack.cover}
            onChange={(event) => change({ cover: event.target.value })}
          />
        </Field>
      </div>
      <div className="tag-set">
        {templateFields.map((field) => (
          <button
            key={field}
            className="tag"
            title={`Insert ${field} at the end of the cover letter`}
            onClick={() => change({ cover: `${pack.cover} {{${field}}}` })}
          >{`{{${field}}}`}</button>
        ))}
      </div>
      {!parsed.success && (
        <p className="warning">
          A headline needs the role. A letter needs the name, example and role
          or interest fields. Only plain text and supported fields are accepted.
        </p>
      )}
      <div className="actions">
        <Button
          icon={Play}
          loading={busy === "testTemplate"}
          disabled={!!busy || !parsed.success}
          onClick={async () =>
            setTest(
              (await run({ action: "testTemplate", template: pack }))?.trial,
            )
          }
        >
          Test sample PDFs
        </Button>
        <Button
          primary
          icon={Check}
          disabled={!!busy || !test}
          onClick={() =>
            void run(
              { action: "saveTemplate", template: pack, confirm: true },
              "Template saved for future drafts",
            )
          }
        >
          {presets.some((item) => item.name === pack.name)
            ? "Replace and activate"
            : "Save and activate"}
        </Button>
      </div>
      {test && (
        <div className="stack compact">
          <div className="row between">
            <h3>Sample extraction</h3>
            <Select
              label="Template preview"
              options={["Resume", "Cover letter"]}
              value={attachment}
              onChange={setAttachment}
            />
          </div>
          <small>
            Pages: {test.pages[0]} resume / {test.pages[1]} CV / {test.pages[2]}{" "}
            cover letter
          </small>
          <p className="note">
            {attachment === "Resume" ? test.resume : test.letter}
          </p>
        </div>
      )}
    </div>
  );
}
