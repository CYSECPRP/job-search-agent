import { useState } from "react";
import { Download, FileSpreadsheet, Save, Trash2 } from "lucide-react";
import {
  allIn,
  benchmark,
  currencies,
  importRates,
  initialOffer,
  money,
  payRange,
  type Currency,
  type Offer,
  type Rate,
} from "../domain/compensation.ts";
import type { Job } from "../domain/workspace.ts";
import {
  Button,
  CheckField,
  Copy,
  Field,
  Select,
  saveBlob,
  useApp,
} from "./shared";

async function readRates(file: File) {
  if (file.size > 2000000) throw new Error();
  let table: unknown[][];
  if (/\.xlsx$/i.test(file.name)) {
    const { unzipSync } = await import("fflate");
    let size = 0;
    unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: (item) => {
        size += item.originalSize;
        if (size > 16000000) throw new Error();
        return false;
      },
    });
    const { readSheet } = await import("read-excel-file/browser");
    table = await readSheet(file, 1);
  } else {
    const { parse } = await import("csv-parse/browser/esm/sync");
    table = parse(await file.text(), {
      trim: true,
      bom: true,
      skip_empty_lines: true,
      max_record_size: 4000,
    });
  }
  const parsed = importRates(table, file.name.slice(0, 200));
  if (
    !parsed.accepted.length ||
    parsed.accepted.length > 1000 ||
    new Blob([JSON.stringify(parsed.accepted)]).size > 400000
  )
    throw new Error();
  return parsed;
}

export function PayResearch() {
  const {
    data: { workspace },
    run,
    busy,
    notify,
  } = useApp();
  const [preview, setPreview] = useState<ReturnType<typeof importRates>>();
  const [currency, setCurrency] = useState<Currency>("INR");
  const [filters, setFilters] = useState({ role: "", city: "", company: "" });
  const [include, setInclude] = useState(false);
  const [erase, setErase] = useState(false);
  const [loading, setLoading] = useState(false);
  const stored = workspace.rates ?? [];
  const advertised: Rate[] = workspace.jobs.flatMap((job) => {
    const pay = payRange(job.salary);
    return pay && job.source !== "Sample" && job.stage !== "Hidden"
      ? [
          {
            ...pay,
            role: job.title,
            city: job.location,
            company: job.company,
            source: `${job.source} listing`,
          },
        ]
      : [];
  });
  const rates = preview?.accepted ?? stored;
  const stats = benchmark(
    include ? [...rates, ...advertised] : rates,
    filters.role,
    filters.city,
    currency,
    filters.company,
  );
  const offers = workspace.jobs.filter(
    (job) => job.offer?.currency === currency,
  );
  const load = async (file: File) => {
    setLoading(true);
    try {
      const parsed = await readRates(file);
      setPreview(parsed);
      setCurrency(parsed.accepted[0].currency);
    } catch {
      notify(
        "Check the salary table headers and currency. Use up to 1,000 valid rows in a file under 2 MB.",
        true,
      );
    } finally {
      setLoading(false);
    }
  };
  return (
    <div className="stack">
      <div className="row between">
        <h2>Pay benchmarks</h2>
        <Button
          icon={Download}
          onClick={() =>
            saveBlob(
              "pay-columns.csv",
              "company,role,city,annual,monthly,currency,source\r\n",
              "text/csv",
            )
          }
        >
          CSV headers
        </Button>
      </div>
      <label className="upload-area">
        <FileSpreadsheet size={22} />
        <span>
          <strong>
            {loading ? "Reading salary data" : "Open salary data"}
          </strong>
          <small>CSV or XLSX / annual or monthly / currency code</small>
        </span>
        <input
          type="file"
          aria-label="Open salary data"
          accept=".csv,.xlsx"
          disabled={loading}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void load(file);
          }}
        />
      </label>
      {preview ? (
        <div className="actions">
          <strong>
            {rates.length} valid / {preview.skipped} skipped
          </strong>
          <Button
            icon={Save}
            primary
            disabled={!!busy}
            onClick={async () => {
              if (
                await run(
                  { action: "benchmark", rates, confirm: true },
                  "Private benchmarks updated",
                )
              )
                setPreview(undefined);
            }}
          >
            Replace saved dataset
          </Button>
          <Button onClick={() => setPreview(undefined)}>Discard preview</Button>
        </div>
      ) : (
        !!stored.length && (
          <div className="row between">
            <small>{stored.length} saved rows</small>
            <Button
              icon={Trash2}
              danger
              onClick={async () => {
                if (!erase) return setErase(true);
                if (
                  await run({ action: "benchmark", rates: [], confirm: true })
                )
                  setErase(false);
              }}
            >
              {erase ? "Confirm deletion" : "Remove dataset"}
            </Button>
          </div>
        )
      )}
      <div className="form-grid">
        {(["role", "city", "company"] as const).map((key) => (
          <Field label={`${key} filter`} key={key}>
            <input
              value={filters[key]}
              onChange={(event) =>
                setFilters({ ...filters, [key]: event.target.value })
              }
            />
          </Field>
        ))}
        <Field label="Currency">
          <Select
            label="Benchmark currency"
            options={currencies}
            value={currency}
            onChange={(code) => setCurrency(code as Currency)}
          />
        </Field>
      </div>
      <CheckField
        label="Include non-sample advertised pay"
        checked={include}
        onChange={setInclude}
      />
      <div className="measurements">
        <div>
          <small>Observations</small>
          <strong>{stats.rows.length}</strong>
        </div>
        <div>
          <small>Annual median</small>
          <strong>
            {stats.median ? money(stats.median, currency) : "No data"}
          </strong>
        </div>
        <div>
          <small>Annual range</small>
          <strong>
            {stats.low && stats.high
              ? `${money(stats.low, currency)} to ${money(stats.high, currency)}`
              : "No data"}
          </strong>
        </div>
      </div>
      <small>
        Median of range midpoints. Monthly rates are annualized, not guaranteed
        earnings. No exchange-rate conversion.
      </small>
      <div className="import-list">
        {stats.rows.map((row, index) => (
          <div className="data-row" key={index}>
            <div>
              <strong>{row.role}</strong>
              <small>
                {row.company} / {row.city} / {row.source}
              </small>
            </div>
            <span>
              {money(row.low, currency)}
              {row.high !== row.low ? ` to ${money(row.high, currency)}` : ""}
            </span>
          </div>
        ))}
      </div>
      <h3>Package comparison</h3>
      {offers.length ? (
        offers.map((job) => {
          const result = allIn(job.offer!);
          return (
            <div className="data-row" key={job.id}>
              <strong>
                {job.company} / {job.title}
              </strong>
              <span>{money(result.first, currency)} first year</span>
              <span>{money(result.ongoing, currency)} recurring</span>
              <small>
                {stats.median
                  ? `${money(result.ongoing - stats.median, currency)} vs filtered median`
                  : "No comparable data"}
              </small>
            </div>
          );
        })
      ) : (
        <small>No saved packages in {currency}.</small>
      )}
    </div>
  );
}

const amounts = {
  base: "Annual base",
  bonus: "Target annual bonus",
  probability: "Bonus payout estimate (%)",
  equity: "Total equity grant value",
  vesting: "Vesting period (years)",
  benefits: "Annual benefits value",
  joining: "One-time joining payment",
  cost: "Additional annual costs",
  current: "Current recurring package",
  target: "Target annual base",
};
export function PackageEditor({ job }: { job: Job }) {
  const { data, run, busy, navigate } = useApp();
  const pay = payRange(job.salary);
  const [offer, setOffer] = useState<Offer>(
    job.offer ?? { ...initialOffer, currency: pay?.currency ?? "INR" },
  );
  const total = allIn(offer);
  const format = (amount: number) => money(amount, offer.currency);
  const market = benchmark(
    data.workspace.rates ?? [],
    job.title,
    job.location.split(",")[0],
    offer.currency,
  );
  const letter = `Thank you for the ${job.title} offer at ${job.company}. Could we discuss ${total.ask ? `a base of ${format(offer.target)} per year, ${format(total.ask)} above the proposed base` : "the fixed salary and the first compensation review"}? I would also like to clarify the variable pay conditions and vesting schedule.`;
  return (
    <details className="divider">
      <summary>Compare compensation and negotiate</summary>
      <div className="stack py-3">
        <Field label="Package currency">
          <Select
            label="Package currency"
            options={currencies}
            value={offer.currency}
            onChange={(currency) =>
              setOffer({ ...initialOffer, currency: currency as Currency })
            }
          />
        </Field>
        <div className="form-grid">
          {(Object.keys(amounts) as (keyof typeof amounts)[]).map((key) => (
            <Field key={key} label={amounts[key]}>
              <input
                type="number"
                min={key === "vesting" ? 1 : 0}
                max={
                  key === "probability" ? 100 : key === "vesting" ? 10 : 1e10
                }
                value={offer[key] || ""}
                onChange={(event) =>
                  setOffer({ ...offer, [key]: Number(event.target.value) })
                }
              />
            </Field>
          ))}
        </div>
        {offer.vesting >= 1 &&
        offer.probability >= 0 &&
        offer.probability <= 100 ? (
          <>
            <div className="measurements">
              <div>
                <small>Estimated first year</small>
                <strong>{format(total.first)}</strong>
              </div>
              <div>
                <small>Recurring per year</small>
                <strong>{format(total.ongoing)}</strong>
              </div>
              <div>
                <small>Difference</small>
                <strong>
                  {offer.current
                    ? `${format(total.difference)} (${total.change}%)`
                    : "No baseline"}
                </strong>
              </div>
            </div>
            <small>
              Includes {format(total.variable)} estimated bonus and{" "}
              {format(total.vest)} annualized equity assuming uniform vesting.
              Before tax.{" "}
              {market.median
                ? `${market.rows.length} local comparables / median ${format(market.median)}.`
                : ""}
            </small>
            <p className="note">{letter}</p>
            <div className="actions">
              <Copy text={letter} />
              <Button
                primary
                icon={Save}
                disabled={!!busy || !offer.base}
                onClick={() =>
                  void run(
                    { action: "offer", id: job.id, offer },
                    "Saved private compensation estimate",
                  )
                }
              >
                Save estimate
              </Button>
              {!!job.offer && (
                <Button
                  danger
                  icon={Trash2}
                  disabled={!!busy}
                  onClick={async () => {
                    if (await run({ action: "offer", id: job.id, offer: null }))
                      setOffer(initialOffer);
                  }}
                >
                  Remove
                </Button>
              )}
              <Button onClick={() => navigate("tools", "pay")}>
                Benchmarks
              </Button>
            </div>
          </>
        ) : (
          <p className="warning">Check bonus probability and vesting period.</p>
        )}
      </div>
    </details>
  );
}
