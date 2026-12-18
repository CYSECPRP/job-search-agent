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
        your resume. The optional Career-Ops Map receives only search words,
        country, time and pagination fields. The employer picker loads the
        provider and initial from the public GitHub directory. Choosing hosted
        AI sends selected resume excerpts, role information, writing preferences
        or chat to Cloudflare Workers AI Free. Background ranking requires
        separate consent in search preferences. Contact details are minimized
        but other identifying information may remain. When AI is off or
        unavailable, the app uses local matching and drafting.
      </p>
      <p>
        Local installations may use an explicitly configured offline Ollama
        model instead. The optional public GitHub lookup sends the username you
        enter to GitHub and suggests personal project metadata. Release checks
        read public project metadata. Private practice notes are not included in
        matching or model requests. Approved evidence can appear in documents.
        Salary spreadsheets and writing samples are processed in the browser;
        saved salary rows, a saved style summary, estimates and tasks remain
        private workspace records.
      </p>
      <p>
        When enabled, a dedicated operator-managed import folder reads
        authorized job exports and saved LinkedIn alerts for your account on a
        scan. Only job data and file fingerprints enter the workspace from this
        folder. Disabling or resetting the workspace does not delete the
        original files.
      </p>
      <h2>LinkedIn and Telegram</h2>
      <p>
        Optional LinkedIn OpenID sign-in shares basic identity information with
        Supabase. It does not grant access to messages or Easy Apply. Telegram
        pairing stores a private chat identifier and authorized channel IDs.
        Matching forwarded text and links become private listings, not AI
        inputs. Alerts contain a private workspace link. Disconnecting stops
        future intake; reset jobs to remove saved posts.
      </p>
      <h2>Documents and form assistance</h2>
      <p>
        Generated Letter source and PDF versions stay in your private account.
        Only generated templates are compiled. For matching questions, your
        browser can suggest answers from your submitted versions. You choose
        whether to reuse them. Staging sends selected contact fields, limited
        answers and optionally a verified resume to the trusted extension ID you
        configure. The session packet is single-use and expires in five minutes.
        A form can receive or save fields and uploads immediately, before
        submission. Check the destination first. Submission is always your
        action.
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
        status. This header check requests no message content or attachments.
      </p>
      <p>
        Mail review is separate and off by default. With your explicit read-only
        consent, the browser can match up to 25 Gmail messages including bodies.
        Saved messages can also be opened locally. No attachments are fetched
        separately. Messages are not sent to an AI model. Only selected job
        links or confirmed events, subjects, dates and message fingerprints are
        stored in Rolelane.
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
        and deadlines. Optional row sync writes those fields and an
        account-specific job key to the data source you choose. It never removes
        rows. It does not export resumes, notes or email. An encrypted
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
