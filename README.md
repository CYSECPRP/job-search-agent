# Rolelane

[Open the public job board](https://cysecprp.github.io/job-search-agent/) to search live employer listings in India or worldwide. Filter internships and new graduate jobs, match skills in your browser, save roles and open the original employer application. **Track** records only applications you confirm. Opening a listing never submits a form.

In the browser build, use **Set up agent** to choose target roles, exclusions, location, posting age and a daily review limit. The agent queues fresh matches while the tab is active. **My profile** accepts a resume or an exported Rolelane profile. Confirm the facts, then opt into automatic drafting or select **Prepare kit** on one job. **Add job** accepts a pasted posting, a Career-Ops checklist or AI Job Search results. Review each draft and its evidence before downloading. A kit can include editable Word documents, text, interview prep and Letter TeX source, not a verified compiled PDF.

The public board does not upload resumes. Profiles, drafts, imported descriptions and skills stay in the current tab until you export them or explicitly stage fields for a supported job. Bookmarks, search rules, queue IDs, appearance, helper ID and confirmed application records are stored in the browser, not a cloud account. Avoid shared devices. Clear site data to remove stored records and delete downloaded copies separately. Verify current terms and availability with the employer.

## India job index

The public board defaults to India tech jobs across experience levels and industries. Use **Job sources** to search employers, see checked, partial and unavailable sources, or suggest a public careers page. **Newest** uses employer posting dates. **First seen** uses discovery time, which can be much later. A registered employer is not necessarily hiring. India eligibility and job families are estimates, not proof of work authorization.

After `npm ci`, run `npm run index:once` for one public scan. Run `npm run index:serve` in a separate terminal to keep the worker running. In PowerShell set `$env:ROLELANE_LOCAL_SNAPSHOT = '1'`, run `npm.cmd run build:pages`, then `npm.cmd run preview:pages`. Open [the local board](http://127.0.0.1:3010/job-search-agent/). Do not run the one-shot command while the service owns the embedded database. Browser review and the continuous public index are independent. See [public index hosting](docs/hosting.md#continuous-public-index) for personal free hosting, coverage limits, directory approvals, updates and backups.

The full private Rolelane workspace also prepares evidence-based drafts and queues them for review. To move a job into it, use **Export job for Rolelane** on a loaded description and open the JSON file under **Workbench > Import jobs**. The local workspace needs no cloud credentials. See [personal hosting and integrations](docs/hosting.md) for the always-on worker, native Letter renderer, Telegram, LinkedIn and browser assistant.

## Local start

Use Node.js 24+ (tested with Node 26) and npm. From this directory:

```sh
npm ci
npm run dev
```

Open the loopback URL printed by Next.js, normally http://127.0.0.1:3000. On Windows PowerShell use `npm.cmd` if script execution is restricted. Keep using the same hostname and browser. Local mode has no hosted login: a cookie identifies a workspace, not a verified person. Do not expose it over a network or use it on an untrusted shared machine.

1. **My profile > Import my resume** replaces fictional jobs and sample history after confirmation. Import a searchable PDF (up to 25 pages), DOCX, Markdown, text or TeX file under 4 MB. Check extracted facts, dates, phone and links. Never add private documents or exports to source control.
2. Upload a `.tex` resume or paste the complete source into **Master resume** for the fixed Overleaf Letter layout. It needs Education, Experience, Projects, Product, Research & Technical Skills and Achievements & Certifications. Summary is rebuilt for each role. The importer reads known macros as data, not executable TeX. See [template and verification](docs/hosting.md#letter-resumes) for dependencies and proof limitations.
3. In **Search agent**, select permitted boards, India eligibility, exclusions and a schedule. Broad mode looks for technical internships and graduate openings even with a full-time contract; security is a tiebreaker. Disable broad mode for your own title fragments. **Scan jobs** runs on demand. Local schedules and preparation require the tab to stay open and dialogs closed. **Add job** accepts a JD, questions, distinct application and Google Form URLs or a supported enabled-board link. Check the source report for coverage gaps.
4. **Match report** shows weighted skill evidence, gaps, job excerpts, goals and related titles. Fit uses 68 points for skill coverage (optional terms count half), 16 for target title and up to 16 for preference checks. Conflicts veto a recommendation. This is a heuristic, not an ATS prediction.
5. **Approval inbox** separates pending drafts, prepared kits and issues. **Tailor application** creates a resume, CV, cover letter, email and form answers. Optional Workers AI Free ranks evidence; free-text suggestions stay in review. Quota and validation failures preserve local drafts. Check names, dates, metrics, claims and employer policies yourself.
6. Edit and **Save version** before closing. Inspect the rendered PDF and extracted text, review missing terms, and download PDF, DOCX, Markdown, text or LaTeX. Templates target one resume page, up to two CV pages and one letter page. The bundled font covers Latin text; review missing characters or overflows.
7. **Mark ready** does not submit. For permitted forms, use **Form answers** for a verified browser handoff or upload files manually. The site's Submit button is the final approval. For independently verified email routes the separate Gmail review requires one explicit send. **Record submission** only after checking success. Reconcile uncertain Gmail results before trying again.
8. Track stages, interview rounds, follow-ups and outcomes. Export calendar reminders, CSV, offline HTML or full workspace JSON. The CSV importer accepts submitted records with `date,company,role,status,notes` and ISO dates. It is not a full backup restore.

**Automation** in the private workspace controls discovery and preparation separately. Set a daily draft limit (zero means no personal cap), change the scan schedule, inspect source failures, or pause both. Only successful automatic drafts count toward this limit, which resets at midnight UTC. Provider and server quotas still apply.

## Workbench

Open [Workbench / Tool index](http://127.0.0.1:3000/#tools/index) on the local server. Search by upstream command name or workflow. `/apply` means document drafting in AI Job Search and form assistance in Career-Ops. The index links to the respective Rolelane flow, not an unrestricted terminal. **Check versions** compares public releases and lists external utilities separately. See the [coverage ledger](docs/parity.md) for differences.

- **Search preferences:** Detect a supported board from its HTTPS link, find board IDs in the Career-Ops directory, or opt in to the shared Map. No resume goes to search providers. Incomplete results stay out of draft generation until an enabled employer feed supplies the JD or you complete the listing. **Scan jobs > Needs attention** shows partial results, exclusions, checks and retry times. See [reading a scan](docs/hosting.md#reading-a-scan).
- **Import jobs:** Preview Career-Ops checklists and AI Job Search JSON results, including saved job maps. CSV, TSV, JSON lines and pasted job URLs are also supported. Import verified historical submissions separately from a tracker CSV or Markdown table. Export either project's job or tracker format; keep these private. These are interchange files, not a full database restore.
- **Mail review:** Open saved LinkedIn alerts or employer messages. Review job links and proposed status changes separately. No selection is made for you. Ambiguous messages stay in manual review. The optional Gmail reader is separate from the send permission.
- **Form answers:** Blank project and experience prompts can show up to three previously submitted answers from the same profile version. Check the source role, facts and wording before choosing **Use answer**. Reuse is local, never automatic. Review and save the edited version before staging fields.
- **Triage:** Filter a shortlist, save, hide, restore or queue up to 100 records at a time. Batch preparation requires an actual profile and automatic preparation enabled. There is no bulk approval or submit command.
- **Evidence:** Import a document excerpt, course outline, public personal GitHub project or private interview story. Confirm exactly what you did. Only facts explicitly allowed into applications are used for matching and drafting. A writing sample can set a style summary without saving its text.
- **Templates:** Preview and render-test preset packs before activation. They control section priority, style and wording. The one-page Letter resume stays fixed. **Portal studio** similarly tests a data-only feed recipe against a pasted sample. An operator must separately approve and configure any scheduled source.
- **Pay research:** Preview a CSV or first sheet of an XLSX file. Columns: `role`, `city`, `company`, `currency`, `annual` or `monthly`, `source`. Filter range midpoints and compare saved packages in one currency at a time. Set annual costs, bonus estimates, equity and joining pay in **Interview prep > Offer**.
- **Match report:** Read the eight-part decision brief, related postings and original evidence. **Contacts and outreach** uses published details and private contacts, never guessed addresses. Choose an unposted role or proposal for a speculative draft, not an application record.
- **Today** contains private tasks and a weekly summary. **Skill gaps** schedules role-specific research, training, projects and practice. **Insights** separates historical fit from current estimates, and reports response time, rejection latency and advancement by source. Missing historical scores are not reconstructed.

## Privacy and storage

Local data lives in `.private/pg`, outside version control. The HTTP-only cookie lasts 30 days; losing it can orphan data. **Settings > Reset data > Whole workspace** clears workspace contents and schedules. Profile-only reset does not erase historical kits. Backups, orphaned records and downloads need separate management. Keep exports outside this repository. Development mode is not disk encryption.

The backend stores versioned text and checks in an owner-scoped Postgres workspace. Letter PDFs are stored privately with a SHA-256 digest; previews, downloads and email reuse those bytes. Other PDFs use the existing deterministic renderer. Removing a job also drops its unreferenced PDFs. There is no public bucket. Revision checks prevent stale overwrites. Limits include 20 versions per job, 60 chat turns and a 12 MB JSON workspace; large scans report deferred matches. Export and remove old records before capacity is reached. JSON exports do not contain the PDF bytes; download required artifacts separately.

## Deployment checklist

Use separate personal resources. [.env.example](.env.example) lists names, not credentials. Use deployment secrets or an ignored `.env.local`. `NEXT_PUBLIC_` values are visible in the browser and required before building. Do not deploy local mode. The public source repository is not the hosting service.

- **Accounts:** Enable public registration, verified email and optionally Google sign-in in Supabase Auth. Set site URL, redirect URLs, email confirmation, custom SMTP, signup and abuse limits. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (not a service key) and `JOB_AGENT_ORIGIN` to the exact HTTPS origin without trailing slash. Establish privacy contact, terms, retention, abuse and account deletion procedures before launch.
- **Postgres:** Apply all [SQL migrations](supabase/migrations) in numerical order on the dedicated database. Do not expose the private schema via the Supabase Data API. Use a server-only TLS connection via `JOB_AGENT_DATABASE_URL`. The trusted server needs membership in `job_agent_user` for scoped transactions and explicit privileges for the usage meter, work claims and Telegram routing. Verify isolation with staging accounts and exercise backup restoration before launch.
- **Boards:** Use [approved sources and quotas](docs/hosting.md#sources-and-quotas). Seven dedicated board families and structured feeds are supported. Hosted mode has no preapproved boards. `JOB_AGENT_COMPANY_PAGES` is operator-curated JSON, e.g. `[{"company":"Example","url":"https://example.org/about"}]`. Up to four approved pages per employer can supply excerpts and published contacts. Research is optional and expires for model use after seven days. Posting text cannot choose a research URL.
- **Schedules:** `npm run worker` stays running. `npm run worker -- --once` processes one bounded batch. Scan and draft timers are independent. Work claims have expiring leases and optimistic writes. One-minute checks are best effort and only appropriate when the source allows them. The worker never submits applications.
- **AI:** Disabled by default. Use an offline local Ollama installation or explicitly configure the pinned Cloudflare model on a Workers Free account without paid overage. Background ranking requires separate consent for that provider. Daily per-user and global limits reserve one call for background ranking, three for on-demand review and one for assessment or chat. Failed calls count conservatively. These counters are not provider billing controls. Generated suggestions are not applied automatically.
- **Email applications:** Complete Google's public OAuth verification before enabling. Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, a high-entropy server-only `JOB_AGENT_REVIEW_SECRET` of at least 32 characters and `JOB_AGENT_GMAIL_ENABLED=1`. Only add independently verified, explicitly email-accepting vacancies to `JOB_AGENT_EMAIL_ROUTES`. Each JSON array item requires `company`, `title`, exact HTTPS `url`, `to` and ISO `expires` date. The address must appear in the application instructions. Review and remove stale manual routes. The account, profile and connected Gmail addresses must agree. A five-minute preview binds the user, destination, job, revision, body and PDF hashes. Only reviewed PDFs and the email are sent; portal answers are separate. A Gmail message ID is not proof of employer receipt.
- **Replies:** `NEXT_PUBLIC_GMAIL_METADATA_ENABLED=1` enables on-demand checks of up to 20 inbox headers. `NEXT_PUBLIC_GMAIL_REVIEW_ENABLED=1` separately enables read-only review of up to 25 matching messages including bodies in the browser. Leave both disabled pending approval. Neither is required for sending. Each tracker update requires confirmation.
- **Notion:** A public OAuth integration needs `JOB_AGENT_NOTION_ID`, `JOB_AGENT_NOTION_SECRET`, the review secret and the `/api/notion` callback. Grants expire after ten minutes. Insert access supports private snapshots. Read, insert and update access to an explicitly selected table supports one-way upserts. This is not continuous or bidirectional sync.

Run `npm run build` and deploy the Next.js server and worker separately. For a production build on loopback only, `npm run start` binds to `127.0.0.1`; a host should use its supported Next.js runtime and exact HTTPS origin. GitHub Pages alone cannot run the backend.

## Verification

```sh
npm run typecheck
npm test
npm run build
npm run test:browser
```

Playwright uses Edge on Windows and Chromium elsewhere (`npx playwright install chromium`). It starts the production build on its own port with temporary storage (`TEST_PORT`, default 3219). Use fictional data only. Tests exercise embedded Postgres, simulated model responses, bot updates and Gmail delivery, and an intercepted form fixture. Real accounts, the installed extension, native TeX and hosting still need staging acceptance. CI and the deployment image require native TeX.

## Reference coverage

Independent implementation informed by [AI Job Search](https://github.com/ai-job-search-dev/ai-job-search) and [Career-Ops](https://github.com/career-ops-hq/career-ops). The [acceptance ledger](docs/parity.md) maps the reference commands. No upstream applicant data, scripts, prompts or full registry are bundled. The [public source catalog](src/domain/public-sources.ts) incorporates a filtered and reformatted selection of employer names and board IDs from the [Career-Ops employer registry](https://github.com/career-ops-hq/career-ops/tree/main/employers), Santiago Fern&aacute;ndez de Valderrama and [contributors](https://github.com/career-ops-hq/career-ops/blob/main/employers/CHANGELOG.md), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); see [third-party notices](https://github.com/career-ops-hq/career-ops/blob/main/employers/THIRD_PARTY_NOTICES.md). That license does not cover employer postings. Brand icons identify examples, not partnerships. All sample candidates and test postings are fictional.

| Area  | Implemented and tested locally                                                                    | Boundaries                                                                                         |
| ----- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| P1    | Guided interview, document review, confirmed public project evidence and private stories          | No OCR or unrestricted profile crawling                                                            |
| S1/S2 | Board feeds, opt-in Map, registry, source rotation, resumable pages, interchange and batch triage | Limited native provider set; other scanners can supply exports                                     |
| E1    | Decision brief, source excerpts, pay dataset, comparisons and change radar                        | No automatic pay data subscription or full jurisdiction-specific policy library                    |
| D1/D2 | Tested presets, evidence and PDF checks, ZIP archives, contact suggestions and outreach drafts    | No arbitrary template compiler or guaranteed ATS pass                                              |
| A1/A2 | Form answers, user-initiated browser assistance and simulated approved Gmail delivery             | No unattended submission, sign-in automation or unsupported APIs. Live verification pending        |
| T1/T2 | Tracker exchange, mail review, scheduled export intake, Notion updates, follow-ups and reports    | Provider consent required. No silent status mutation                                               |
| I1/L1 | STAR practice, interview signals, learning plans, pay, offer comparisons and retrospectives       | Advisory only, no legal or hiring predictions                                                      |
| W1/W2 | Task inbox, chat, source and template packs, compatibility and release checks                     | No arbitrary executable plugins or unattended software replacement                                 |
| H1    | RLS, scoped downloads, stale write denial, budgets and one-shot send claims                       | Hosted sign-ups, service verification, backups and real-world capacity checks remain release gates |

Before publication verify the signed-in personal owner, author identity, visibility and destination. Review all files and never include private data or local environment files. The verification workflow uses read-only repository permissions. Only the isolated [Pages deploy job](.github/workflows/pages.yml) receives Pages and deployment identity permissions.
