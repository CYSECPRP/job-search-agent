# Rolelane

A job-search and application workspace for candidates. The local preview runs without cloud credentials. Hosting, models, Gmail and Notion are separate opt-ins. Installation, discovery, drafting and tests never submit applications.

## Local start

Use Node.js 24+ (tested with Node 26) and npm. From this directory:

```sh
npm ci
npm run dev
```

Open the loopback URL printed by Next.js, normally http://127.0.0.1:3000. On Windows PowerShell use `npm.cmd` if script execution is restricted. Keep using the same hostname and browser. Local mode has no hosted login: a cookie identifies a workspace, not a verified person. Do not expose it over a network or use it on an untrusted shared machine.

1. Explore fictional jobs and a fictional profile. These are examples, not vacancies or application receipts. **My profile > Import my resume** replaces sample records after confirmation. Use a searchable PDF (up to 25 pages), DOCX, Markdown, plain text or simple TeX under 4 MB. Check the extracted text before confirming.
2. In **Search agent**, choose permitted public employer boards and set title fragments, locations, arrangements, exclusions, income and job types. The starter campaign targets India and remote work explicitly open to India, internships and graduates. Clearing a filter broadens future scans. A saved campaign is a reusable preset; current settings control scheduling.
3. **Scan jobs** checks selected boards on demand. Local schedules run while the tab is open. **Add job** accepts full text, questions or a supported link for an enabled board. On an imported job, **More job actions > Check for changes** fetches the latest available details and form questions. Results can be partial.
4. **Match report** shows weighted skill evidence, gaps, job excerpts, goals and related titles. Fit uses 68 points for skill coverage (optional terms count half), 16 for target title and up to 16 for preference checks. Conflicts veto a recommendation. This is a heuristic, not an ATS prediction.
5. **Tailor application** creates a resume, CV, cover letter, email and form responses. Local tailoring selects and reorders confirmed evidence; it is not a language model. When configured, an optional model runs draft, critique and revision passes. Check names, dates, metrics, claims and employer policies yourself.
6. Edit and **Save version** before closing. Inspect the rendered PDF and extracted text, review missing terms, and download PDF, DOCX, Markdown, text or LaTeX. Templates target one resume page, up to two CV pages and one letter page. The bundled font covers Latin text; review missing characters or overflows.
7. **Mark ready** does not submit. For a portal, copy reviewed answers, attach files, review eligibility and required fields on the actual site and submit there. **Record submission** only after verifying success. Check any uncertain Gmail result before taking further action.
8. Track stages, interview rounds, follow-ups and outcomes. Export calendar reminders, CSV, offline HTML or full workspace JSON. The CSV importer accepts submitted records with `date,company,role,status,notes` and ISO dates. It is not a full backup restore.

## Privacy and storage

Local data lives in `.private/pg`, outside version control. The HTTP-only cookie lasts 30 days; losing it can orphan data. **Settings > Reset data > Whole workspace** clears workspace contents and schedules. Profile-only reset does not erase historical kits. Backups, orphaned records and downloads need separate management. Keep exports outside this repository. Development mode is not disk encryption.

The backend stores versioned text and extraction results in an owner-scoped Postgres workspace. Files are rendered on demand after authorization; there is no public bucket. Revision checks prevent stale overwrites. Limits: 250 jobs, 20 versions per job, last 60 chat turns and a 12 MB workspace. Account for platform response limits. Before public scale, paginate workspace reads and isolate parsers with memory and time limits.

## Deployment checklist

Use separate personal resources. [.env.example](.env.example) lists names, not credentials. Use deployment secrets or an ignored `.env.local`. `NEXT_PUBLIC_` values are visible in the browser and required before building. Do not deploy local mode. The public source repository is not the hosting service.

- **Accounts:** Enable public registration, verified email and optionally Google sign-in in Supabase Auth. Set site URL, redirect URLs, email confirmation, custom SMTP, signup and abuse limits. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (not a service key) and `JOB_AGENT_ORIGIN` to the exact HTTPS origin without trailing slash. Establish privacy contact, terms, retention, abuse and account deletion procedures before launch.
- **Postgres:** Apply [the migration](supabase/migrations/0001_workspace.sql) on a dedicated instance. Do not expose the private schema via the Supabase Data API. Use a server-only TLS connection via `JOB_AGENT_DATABASE_URL`. The app role needs membership in `job_agent_user` for scoped transactions and permission to update the usage table. The scheduler needs separate trusted database access to claim jobs across accounts. Verify RLS with real staging accounts and exercise backup restoration before launch.
- **Boards:** Set `JOB_AGENT_BOARDS` to comma-separated `Greenhouse:board_token`, `Lever:site` and `Ashby:board_name` entries only where aggregation, storage and display are permitted. Hosted mode has no defaults. Review source terms, refresh limits and attribution. `JOB_AGENT_COMPANY_PAGES` is operator-curated JSON, e.g. `[{"company":"Example","url":"https://example.org/about"}]`. Use verified public pages only and restrict outbound network access. Posting text cannot choose a research URL. Company context is optional, text-only and expires for model use after seven days.
- **Schedules:** Schedule `npm run worker` every 10-15 minutes on a Node worker with hosted database and board configuration. Each invocation handles up to 12 due scans, claims a five-minute Postgres lease and exits. It never submits, sends mail or calls a model. Stale writes fail; later invocations recover expired leases. Inspect partial scan reports. Provision the scheduler separately.
- **AI:** Set `JOB_AGENT_OPENAI_KEY` server-side, a supported Responses model, `JOB_AGENT_AI_ENABLED=1`, and positive `JOB_AGENT_USER_CALLS` and `JOB_AGENT_DAILY_CALLS` after approving spend. Atomic daily UTC limits reserve three calls per kit, one per assessment or chat. Failed or uncertain calls count conservatively. Inputs and outputs are bounded; automatic retries are off. Call limits are not monetary caps. Set vendor alerts separately. Selected excerpts may contain personal data. `store: false` does not mean zero provider retention.
- **Email applications:** Complete Google's public OAuth verification before enabling. Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, a high-entropy server-only `JOB_AGENT_REVIEW_SECRET` of at least 32 characters and `JOB_AGENT_GMAIL_ENABLED=1`. Only add independently verified, explicitly email-accepting vacancies to `JOB_AGENT_EMAIL_ROUTES`. Each JSON array item requires `company`, `title`, exact HTTPS `url`, `to` and ISO `expires` date. The address must appear in the application instructions. Review and remove stale manual routes. The account, profile and connected Gmail addresses must agree. A five-minute preview binds the user, destination, job, revision, body and PDF hashes. Only reviewed PDFs and the email are sent; portal answers are separate. A Gmail message ID is not proof of employer receipt.
- **Replies:** Pasted text is classified in the browser. `NEXT_PUBLIC_GMAIL_METADATA_ENABLED=1` opts into a separate restricted permission, not required for sending. Leave disabled pending provider approval and any required assessment. It checks up to 20 message headers on demand. No inbox body or attachment reading. Each tracker proposal requires confirmation.
- **Notion:** A public OAuth integration needs insert-content access, `JOB_AGENT_NOTION_ID`, `JOB_AGENT_NOTION_SECRET`, the review secret and the `/api/notion` callback. The local grant expires after ten minutes. Each approval creates a private snapshot of role, employer, deadline and stage. This is not continuous sync.

Run `npm run build` and deploy the Next.js server and worker separately. For a production build on loopback only, `npm run start` binds to `127.0.0.1`; a host should use its supported Next.js runtime and exact HTTPS origin. GitHub Pages alone cannot run the backend.

## Verification

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
```

Playwright uses Edge on Windows and Chromium elsewhere (`npx playwright install chromium`). It can start the built app with temporary storage or reuse a local sample preview at `TEST_PORT` (default 3000). Run against fictional data only. Unit tests use embedded Postgres, simulated model responses and fake mail delivery. Live sign-in, sending, Notion, worker operation and provider billing require staging acceptance.

## Reference coverage

Independent implementation informed by [AI Job Search](https://github.com/ai-job-search-dev/ai-job-search) and [Career-Ops](https://github.com/career-ops-hq/career-ops). The [acceptance ledger](docs/parity.md) maps the reference commands. No upstream applicant data, scripts, prompts or registry are bundled. Brand icons from Simple Icons identify examples, not partnerships. All sample candidates and postings are fictional.

| Area  | Implemented and tested locally                                                                            | Boundaries                                                                                                                   |
| ----- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| P1    | Guided entries, intake, review, positive evidence filtering                                               | No OCR, automatic profile crawling or general TeX parsing                                                                    |
| S1/S2 | Board feeds, campaigns, URL and paste, ranking, deduplication and partial scans                           | No proprietary Map, exhaustive directory, unsupported crawling or mid-board checkpoints                                      |
| E1    | Criteria, goal excerpts, comparisons, related titles, source-based research and change diffs              | Model reports require setup; no third-party salary feeds or full regional policy packs                                       |
| D1/D2 | Tailoring, PDF inspection, editable kits, exports and outreach drafts                                     | No arbitrary template execution, auto-contact discovery or guaranteed ATS pass                                               |
| A1/A2 | Form answer handling, manual handoff and simulated approved Gmail delivery                                | No employer-site automation or unauthorized submission APIs. Live Google verification and controlled recipient tests pending |
| T1/T2 | Stages, history, follow-ups, pasted replies, ICS, CSV and offline report                                  | Header checks and Notion require setup; no ongoing mailbox or database mirror                                                |
| I1/L1 | STAR rehearsal, debrief, offer questions, gap frequencies, skill simulation, source and outcome analytics | Advisory suggestions, not personalized training, legal advice or statistically calibrated predictions                        |
| W1/W2 | Tasks, chat, scan scheduling, reports, reset and export                                                   | No general-purpose agent task inbox, arbitrary plugins or self-updater                                                       |
| H1    | RLS, scoped downloads, stale write denial, budgets and one-shot send claims                               | Hosted sign-ups, service verification, backups and real-world capacity checks remain release gates                           |

Before public publication verify the signed-in personal owner, author identity, visibility and destination. Review all files and never include private data or local environment files. Stop on a different owner or existing repository. The included CI workflow only runs under `CYSECPRP/job-search-agent` with read-only repository permissions.
