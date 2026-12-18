# Personal deployment

Use personal accounts only. No employer GitHub organization, device credentials, paid plans or trial-only services are needed. Keep all keys in a private environment file on your own server. Never paste tokens, application data or your resume into issue reports or build arguments.

## Public GitHub Pages board

The [public site](https://cysecprp.github.io/job-search-agent/) uses the GitHub Actions source in the personal repository's Pages settings. [Publish Rolelane](../.github/workflows/pages.yml) runs on pushes to `main`, on request and every six hours, subject to GitHub scheduling. It publishes **only** the static `out` artifact after listing and browser tests. No account secrets or hosted database are used. A failed build leaves the previous site online.

The public entrypoints use the `.public.tsx` suffix and the `/job-search-agent` base path. Run `npm ci`, `npm run build:pages` and `npm run test:pages` with Node 26 and Edge on Windows or installed Playwright Chromium on Linux. The build contacts the fixed public job feeds in [public-jobs.ts](../src/domain/public-jobs.ts); it generates a metadata and skill index, not an archive of descriptions. Rebuild with `npm run build` before using `npm run start` for the private workspace. Never publish the repository root, `.next`, a database or candidate files as the Pages artifact.

The browser refreshes from Greenhouse when opened or on manual refresh and retrieves individual descriptions by public job ID. An employer feed failure falls back to the indexed data with a warning. GitHub and the feed provider receive routine web requests, not your resume or locally matched skills. Search, PDF/text matching, bookmarks and manual tracking on Pages do not require an account. The browser's site storage is shared by people using the same browser profile; it is not an encrypted vault. Use the full private app below for account sync, tailored documents, server-side AI, Telegram, Gmail and unattended discovery. GitHub Pages cannot run those APIs or the worker.

## Letter resumes

Import the complete source through **My profile**. The `letter-v1` layout retains Letter paper, 10 pt type, 0.35 inch vertical and 0.42 inch horizontal margins, Latin Modern, the three-line contact header, two-column entries, compact bullets and project links. It uses `resumeSubheading`, `resumeProjectHeading` and `resumeItem`, not a general-purpose TeX interpreter. Unknown formatting commands are not executed. Confirm all extracted facts and URLs. Choose Standard for resumes without the required sections.

For local native output use an approved TeX Live installation with `pdflatex`, Latin Modern, `titlesec`, `marvosym`, `enumitem`, `fancyhdr`, `tabularx`, `hyperref`, `geometry` and `glyphtounicode`. Set `JOB_AGENT_PDFLATEX` to the executable path if it is not on PATH. The renderer writes only generated, escaped input to a private temporary folder, disables shell escape and removes temporary files. Missing TeX in local mode yields a **Letter preview** using substitute typography, never a verified compile. The **Overleaf source** download is the exact generated source. Compile it privately in Overleaf if needed; a proof cannot qualify for resume delivery. Text-only form assistance does not attach a proof.

Production uses TeX Live 2022 from Debian Bookworm; its image build runs the synthetic Letter tests with `JOB_AGENT_REQUIRE_TEX=1`. CI also requires native compilation. Review extraction, contact links, overflow, missing glyphs, page count, unsupported facts, and actual skills in the JD. Keyword coverage is not an employer ATS score or a guarantee of selection.

## Always-on setup

1. On a personal [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) account select only resources marked Always Free in your home region. Check the current monthly compute, disk and network limits before creation. Stay within the available A1 allocation (for example, 2 Arm OCPUs and 12 GB RAM if offered within your free quota), with one modest boot volume. Stop if the estimate is not zero. No paid upgrade. Free instances may be unavailable or reclaimed. Personal card verification is handled by Oracle only.
2. On a personal Supabase Free project, enable verified email registration, set the exact HTTPS site and allowed callback URLs, and configure sign-up abuse limits. Use the SQL editor to apply `0001_workspace.sql`, `0002_documents.sql`, `0003_automation.sql` and `0004_telegram.sql` from `supabase/migrations` in order. Keep `job_agent` private. The server login must be trusted for workspace claims and Telegram routing, with `SET ROLE job_agent_user` for ordinary owner operations. Never expose this login or a service key to the client. Use a TLS-verified Postgres connection with the provider's trusted CA. Establish separate backups and measure egress, size, auth mail limits and possible inactivity pauses before open registration.
3. Use a personal hostname you control, including a free DNS subdomain. Point its DNS at the VM. Permit public HTTP and HTTPS only for the app, restrict administrative access to your own trusted network, and keep app/DB ports private. Install Docker Engine and Compose v2 on the VM. Transfer the **reviewed source**, excluding private files. Do not transfer the local database or a work account's Git configuration.
4. In the project directory on the VM create `.env.local` from `.env.example`, readable only by the operator. Set `ROLELANE_HOST` to the hostname without scheme, `JOB_AGENT_ORIGIN` to `https://` followed by that hostname (no trailing slash), `JOB_AGENT_DATABASE_URL` to the private TLS connection, and the two `NEXT_PUBLIC_SUPABASE_*` values to the public project URL and publishable key. Leave `JOB_AGENT_LOCAL=0`. Set approved feeds as described below. Keep optional services off until configured. Only public `NEXT_PUBLIC_*` fields go to the client build.
5. Run these commands on that personal VM. The HTTPS service obtains certificates automatically. Rebuild after changing a public build value. The standalone worker is supervised independently of the browser and restarts with Docker.

```sh
docker compose --env-file .env.local config --quiet
docker compose --env-file .env.local build web
docker compose --env-file .env.local up -d
docker compose --env-file .env.local ps
```

6. Test with two fictional accounts before importing any personal data. Confirm account isolation, a native one-page Letter kit, identical downloaded bytes, and erasure. Enable a permitted interval under **Search agent**. Close the browser, then reopen it and check the source timestamp, queue, and private alerts. Recheck after a VM restart. Do not use real employers for delivery tests.

## Sources and quotas

- `JOB_AGENT_BOARDS` accepts comma-separated `Greenhouse:slug`, `Lever:slug`, `Ashby:slug`, `Workday:tenant.wd5.Site`, `SmartRecruiters:slug`, `Recruitee:slug` and `Workable:slug` entries. Use real, permitted IDs only; preserve site casing. Workday supports the standard tenant/instance `myworkdayjobs.com` layout. Short Workday and SmartRecruiters results require a detail check. A scan handles up to six of 120 selected sources and one page per paginated source. Subsequent scans continue the rotation. Serial checks, page offsets and source limits mean a one-minute timer is not a guarantee of one-minute coverage.
- `JOB_AGENT_PORTALS` is a JSON array of operator-approved feeds, e.g. `[{"slug":"example","company":"Example Labs","url":"https://careers.example.org/openings","format":"JSON-LD","minutes":15}]`. The default is `JobPosting` JSON-LD. Other choices are `RSS/Atom`, `JSON` (array or `jobs`, `items`, `results` envelope) and `Markdown` (checklist). Optional `fields` maps known fields to simple keys, e.g. `{"title":"role","url":"link"}`. Links must be same-origin unless listed in `hosts` as exact hostnames; the reader never crawls them. **Workbench > Portal studio** validates a pasted sample, not live network permission. Never add login-only sites, private addresses, tokens, LinkedIn or restricted sources. Enforce network egress rules on the host. Use unique IDs and one portal per origin. Set `minutes` to the provider's minimum permitted interval, including for manual use.
- **Search preferences > Find employers** uses the public Career-Ops directory by provider and board ID initial. Only compatible active boards are shown. Hosted selection is still limited to approved boards. The separate **Career-Ops Map** opt-in contacts `https://mcp.career-ops.org/mcp` with title query, candidate country, date, page size and cursor only. One page has up to 50 results; further pages can be requested or resumed after 15 minutes on scheduled scans. Its availability and freshness are controlled by the upstream project. Disable the checkbox to stop future searches. Old imported records remain until removed.
- Choose an interval allowed by **all** selected feeds. Hosted workers share a one-minute feed cache per process, use source error backoff, check due work every ten seconds between batches and recover expired leases. Unknown India permissions stay in review. Configured sources, rate limits, feed freshness, job volume, database capacity, native rendering and uptime affect latency. No service can guarantee all openings or application within minutes. Automatic drafting requires a confirmed non-sample profile. It stops at Drafted.
- AI is optional. On an actual [Workers AI Free](https://developers.cloudflare.com/workers-ai/platform/pricing/) account with no paid overage, set `JOB_AGENT_CF_ACCOUNT`, `JOB_AGENT_CF_TOKEN` and `JOB_AGENT_CF_FREE_PLAN=1`. The last flag is an operator attestation, not a billing-status lookup. Use only the minimum API permission for Workers AI. The app pins `@cf/meta/llama-3.1-8b-instruct`, defaults to 12 calls per candidate and 60 globally per UTC day, and caps configured counts at 50 and 100. Provider neurons are a separate quota. Exhaustion, invalid outputs or missing configuration leave deterministic drafts. Revoke the token and disable the flag if the account changes plan. There is no paid fallback.

### Reading a scan

**Scan jobs** keeps the last attempt for each enabled source. The **Needs attention** filter includes unscanned sources, incomplete results, failures and jobs needing review. **Partial** means more pages are available, some entries were skipped, or capacity prevented an import. **Paused** shows the earliest retry time, not a guaranteed run time. **Unavailable** means the last attempt failed and a later scan can retry. **Checked** means the last request completed, not that all positions are still open. The result counts refer to that page, while tracked and review counts refer to current jobs. Missing listings from incomplete or failed feeds are not marked closed.

## Interoperability

**Optional read-only folder.** Use a dedicated, operator-managed root mounted read-only into both services. Set `JOB_AGENT_INTAKE_ROOT` to its absolute in-container path. For each authorized personal account, provision one directory named for its Supabase user UUID. Never mount a home directory, credential store, entire project, personal mailbox or a shared writable folder. If using Compose, put the same read-only bind in a private override under both services. Leave the setting empty unless this is provisioned. Candidate consent in Search preferences and a scan interval are required for automatic intake.

Allowed exports: `pipeline.md`, `seen_jobs.json`, `jobs.json`, `results.json`, `jobs` or `results` with `.csv`, `.tsv` or `.ndjson`, and `linkedin-<identifier>.eml`, `.mbox` or `.txt`. Only save authorized postings and dedicated job alerts. Write to a temporary filename, then rename atomically. The worker reads up to six changed files per scan, checks up to 300 directory entries, skips recent writes and files over 2 MB, and does not move or delete files. Mail cannot update stages through this folder. A tracker CSV or Markdown table is a separate manual history import. Remove exports at the source to prevent later reimport after reset. The web app does not execute upstream programs or install code from a file.

**Local AI.** For local development only, use a personally installed, offline Ollama instance on `127.0.0.1:11434` with cloud features disabled and a downloaded model supporting structured JSON. Set `JOB_AGENT_OLLAMA_MODEL` to its local tag, `JOB_AGENT_OLLAMA_OFFLINE=1` and leave Workers AI disabled. The operator is responsible for keeping the runtime offline. Setting an Ollama model prevents fallback to Cloudflare even if the model fails. A drafting failure keeps the deterministic output. No provider is required.

**Mail and Notion.** Gmail metadata and Gmail read-only body review are independent Google OAuth permissions. Use only with verification and any required assessment completed at no cost. `NEXT_PUBLIC_GMAIL_REVIEW_ENABLED` is a build-time opt-in. Review requests are interactive, limited to 25 matching messages, not a continuous mailbox crawl. Without Google access, open saved messages under Mail review. For Notion row sync, create a private data source with `Name` (title), `Rolelane Key`, `Role`, `Status` (rich text) and `Deadline` (date). Grant read/insert/update access to that data source, paste its data source UUID in Settings and approve up to ten selected rows. A stable account/job hash identifies the row. No deletions. Stop and inspect the database after a partial result before retrying.

**Operator updates.** The tool index checks release tags, not installed code. Review the linked changes, preserve private data and a database backup, verify a new build on fictional data, then switch to the reviewed image. Keep the previous image and a compatible database backup for rollback. Never run imported prompts or installers from the public website.

## Telegram and LinkedIn

Create a personal Telegram bot through BotFather. Set `JOB_AGENT_TELEGRAM_BOT` to its username without `@`, `JOB_AGENT_TELEGRAM_TOKEN` to its token, and `JOB_AGENT_TELEGRAM_SECRET` to an independent high-entropy 32-256 character webhook secret using letters, digits, `_` or `-`. Recreate the services, then register the webhook explicitly on the VM:

```sh
docker compose --env-file .env.local exec worker node src/worker/index.ts --register-telegram
```

In **Settings**, consent and open the private pairing link. It expires in ten minutes and can be used once. Start the bot in a private chat and check the connection. Never share the link. Forward openings with a JD and HTTPS links, for example:

```text
Company: Example Labs
Role: Software Intern
Location: Pune, India
JD: Build reporting tools in Python and review SQL data quality.
Posting: https://careers.example.org/jobs/123
Apply: https://careers.example.org/apply/123
Form: https://docs.google.com/forms/d/e/example/viewform
```

Only add authorized group/channel IDs if both the paired account and bot are administrators and you have permission to process those job posts. Respect bot privacy and platform rules. No group history is downloaded. Forwarded URLs are not fetched; the JD is processed locally, never passed to AI by this integration. Check missing details from the employer, correct unprepared leads and verify destinations independently. Alerts go only to the paired private chat. `/stop` or **Disconnect** revokes future intake. Delete saved jobs separately.

For LinkedIn, enable the official `linkedin_oidc` provider in Supabase with an authorized LinkedIn application. Use the callback URL shown by Supabase, enable manual identity linking if desired, set `NEXT_PUBLIC_LINKEDIN_OIDC=1`, then rebuild. Only `openid profile email` is requested. Use a verified LinkedIn name in Profile by choice. LinkedIn job alerts can be pasted with their JD and original link. No scraping, session import, messages or automated Easy Apply.

## Chrome or Edge

1. Review the `extension` directory. For a personal deployment use a private copy of that directory on your personal device. In its manifest replace the single `externally_connectable.matches` entry with `https://your-exact-host/*`. Do not use wildcards for the host. The unmodified helper accepts only `http://127.0.0.1:3000` at runtime.
2. In the browser's extension manager, enable developer mode if allowed, load that directory unpacked, verify the installed ID and enter it in **Settings**. Only use your own reviewed extension ID. It is stored on that device. The extension has no standing host permissions.
3. Verify the posting and destination independently. For a short Google link open it yourself and enter the final `docs.google.com` view URL. Rolelane records this alongside the original short link. A different direct form is a changed posting, not a confirmation. In **Application kit > Form answers**, confirm the destination and stage the fields only when permitted. Staging transfers selected data to the helper. A permitted resume file field on a supported employer page can also receive the exact verified PDF if you opt in. Opening or filling fields may immediately save data to the site.
4. Open the exact staged URL, then click the pinned extension on that page. A packet expires after five minutes and is cleared on use. Matching pages include Google Forms and recognized paths for the seven supported ATS families. It fills unique, visible supported labels and selected non-sensitive prompts only. Verify first and last names explicitly in Profile. Sign in and select the verified PDF yourself on Google Forms. For redirects, unsupported fields, logins or challenges, finish manually. The helper never clicks Submit. Use the site's **Submit** as the one final approval, then record a confirmed receipt in Rolelane. Gmail is a separate, one-time approved channel. Do not apply through both.
