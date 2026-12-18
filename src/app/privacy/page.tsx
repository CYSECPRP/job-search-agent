export default function Privacy() {
  return (
    <main className="workspace-page readable stack">
      <a className="brand" href="/">
        <img width="33" height="33" alt="" src="/rolelane.svg" />
        Rolelane
      </a>
      <h1>Privacy and data use</h1>
      <h2>Your workspace</h2>
      <p>
        Rolelane processes resume text, profile facts, applications, notes and
        chat to prepare your job search. Uploaded files are converted to text
        for review. The original upload is not stored. Confirmed text and
        generated versions are kept in your private workspace until removed.
        Local previews use an HTTP-only browser cookie and a database on the
        computer running the app. Online accounts use Supabase Authentication
        and a private Postgres schema.
      </p>
      <h2>Search and AI</h2>
      <p>
        Employer searches request listings from the configured boards without
        your resume. Choosing hosted AI sends selected resume excerpts, role
        information, writing preferences or chat to OpenAI. Contact details are
        minimized but other identifying information may remain. API response
        storage is disabled; the provider may retain abuse-monitoring logs.
        Local matching and drafting do not call a model.
      </p>
      <h2>Google and Gmail</h2>
      <p>
        Google sign-in and optional Gmail sending are separate. Gmail send
        permission is used only to transmit the approved application from the
        verified account. The Gmail access grant is held temporarily for the
        review, not stored in the workspace. The app retains the recipient,
        status, timestamp and any returned message identifier with the
        application. Revoking access in your Google account stops future use.
        Data already sent to an employer cannot be recalled.
      </p>
      <p>
        When enabled by the operator, a separate, optional Gmail metadata grant
        allows a one-time check of sender, date and subject for up to 20 inbox
        messages. Headers are matched in the browser, never sent to an AI model.
        Only the reference and date you approve are saved with the resulting
        status. No message content or attachments are requested.
      </p>
      <p>
        Use and transfer of Google user data is limited to the requested
        functionality, in accordance with the{" "}
        <a
          className="link"
          href="https://developers.google.com/terms/api-services-user-data-policy"
        >
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. This app does not sell Google
        user data or use it for advertising or general AI training.
      </p>
      <h2>Notion</h2>
      <p>
        If you connect Notion and approve an export, the site creates a private
        page in your chosen workspace containing employer names, roles, stages
        and deadlines. It does not export resumes, notes or email. An encrypted
        authorization cookie expires in ten minutes. Disconnect clears it
        locally; remove the connection in Notion to revoke access. Existing
        exported copies are managed in Notion.
      </p>
      <h2>Control and retention</h2>
      <p>
        Settings provides data export and reset. A full reset removes workspace
        contents and schedules, not previously downloaded copies or your
        authentication account. Time-limited usage counters are kept separately
        to enforce quotas. Contact the site operator for account removal and
        details of backups or hosting retention.
      </p>
      <a href="/" className="link">
        Back to workspace
      </a>
    </main>
  );
}
