# NoteDrop

Share messages, study notes, links, and files with **one six-digit code or a link**. Keep adding content to the same share without creating an account.

[Open NoteDrop](https://notedrop-six.vercel.app) · [Run locally](#run-locally) · [Deploy with Supabase and Vercel](#deploy-with-supabase-and-vercel)

The hosted site may run an earlier release. The instructions below describe the code on this branch.

![NoteDrop home page with a message field, file drop area, and Share button](docs/notedrop.png)

## Share and receive

1. Type a message, drop in files, or do both. Press **Share**.
2. Choose **Copy code** or **Copy link**. Recipients can follow the link or select **Enter code** and type all six digits, including any leading zeros.
3. Choose **Preview as recipient** under the code to open the recipient view in another tab. That tab uses the same permissions as everyone else with the link. If you enable editing, changes made in the preview are real.
4. Keep using **Send** and **Attach files** in the original tab. The code and link stay the same. Visible recipient tabs check for updates every three seconds.
5. Choose **Close share** and confirm to permanently remove the messages and files and end access.

**Keep the sender tab open** to retain management access. Reloading that tab preserves your session. Closing the browser tab can discard the private key while leaving the share accessible to recipients. The code and recipient link cannot restore management access.

![Shared messages, attached files, code and recipient permission switches](docs/share.png)

### Recipient access

On phones, tap **Recipient access** below the code to reveal the switches and **Close share**. Changing a switch applies to all recipients, including those who already have the share open.

| Permission | Default | What it allows |
| --- | --- | --- |
| Edit messages | Off | Add messages and edit existing ones. Only the creator can delete messages. |
| Upload files | Off | Add files without renaming, replacing or deleting existing ones. |
| Download files | On | Download individual files or export all files as a ZIP. |

[View the mobile controls](docs/mobile-controls.png) · [View the recipient screen](docs/recipient.png)

Anyone who knows or guesses a valid code can access the share. Shares created in the app have no automatic expiration. Delete them when you finish, and avoid sharing sensitive information. Older codes with letters still work through the previous-code option.

## Features

- Message sharing with a copy button and support for multiple file uploads
- In-browser PDF, image, and text previews that preserve your unsent message and selected attachments when you go back
- Search, filtering, sorting, individual downloads, and ZIP export
- Optional recipient uploads, download controls, storage usage, and download counts
- Private Supabase Storage, short-lived signed URLs, and server-side permission checks

Built with Next.js, TypeScript, React, Tailwind CSS, Radix UI, Framer Motion, and Lucide. Supabase provides PostgreSQL and file storage. Vercel hosts the web app and runs the cleanup job.

## Run locally

Use Node.js 22 or 24 and npm. Start with a fresh clone.

```sh
git clone https://github.com/govardhanreddy001/NoteDrop.git
cd NoteDrop
npm ci
```

Create `.env.local` in the project root with the following setting.

```dotenv
NOTEDROP_LOCAL=true
```

```sh
npm run dev -- -H 127.0.0.1
```

Open [localhost:3000](http://127.0.0.1:3000). Share a message and try the code in a private window. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

Local mode uses a private .data directory, a single server process and in-memory request limits. Expired data is removed on subsequent requests. Keep this mode on loopback for development. Local links only work on the same machine. Vercel disables this mode.

## Deploy with Supabase and Vercel

**Upgrading an existing installation?** Run [supabase/upgrade-shares.sql](supabase/upgrade-shares.sql) before updating the application. This adds message history and editing permissions without replacing the existing tables. Older messages are read from the original description field and converted on the next write. Skip the fresh database setup in step 1.

1. Create a dedicated Supabase project. Open SQL Editor and run [supabase/schema.sql](supabase/schema.sql) once as the project owner. It creates spaces, throttles, server-only functions and the private notedrop storage bucket. Confirm the storage project limit permits 4 MiB files. Check there are no broad user policies granting access to this bucket.
2. Copy the project URL and the server-side secret or service_role key from Supabase. Use a separate staging project for previews. Keep these secrets out of the repository, client code and logs.
3. For a new deployment, import the repository into Vercel. Choose the folder containing package.json as the root, select Next.js, and use npm ci and npm run build. Use Node.js 22 or 24.
4. Set the following environment variables in Vercel before deploying. See [.env.example](.env.example). For local Supabase testing, use the same names in .env.local and set NOTEDROP_LOCAL=false.

| Variable | Value |
| --- | --- |
| SUPABASE_URL | Supabase project URL |
| SUPABASE_SERVICE_ROLE_KEY | Server-only key with service-role access |
| CRON_SECRET | Independent random secret. Generate it with the command below |

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

5. Deploy. Check that the production domain is accessible to recipients without a Vercel login. [vercel.json](vercel.json) schedules GET /api/cleanup daily at 03:00 UTC. Vercel [sends the cron secret](https://vercel.com/docs/schedules/cron-jobs/manage-cron-jobs) in the Authorization header. Redeploy after changing environment variables.
6. Verify in staging before launch. Share a message with PDF and image files and enter the code in a private window. Check the note preview, individual downloads and ZIP. Turn off downloads and enable uploads, refresh the recipient view, then test again. Close the test share and confirm the code and link stop working. Verify an unsigned storage request is rejected. The interface creates shares with no expiration. Inspect the scheduled invocation and Storage for cleanup. Monitor failures, unexpected traffic and storage or egress costs.

## Project layout

| Path | Responsibility |
| --- | --- |
| app/[[...path]]/page.tsx | Entry for sharing, code entry, management, recipient and error views |
| app/api/route.ts | Authorization, validation, metadata changes and signed file access |
| app/api/cleanup/route.ts | Authenticated expiry and object cleanup job |
| components/app.tsx | Navigation, routing, admin-key handling and forms |
| components/dashboard.tsx | Share updates, file management, previews and ZIP export |
| components/session.tsx | Message history, link sharing, recipient switches and the close confirmation |
| components/home.tsx, art.tsx, ui/ | Landing page, illustrations and shadcn-style Radix Button |
| lib/model.ts, lib/store.ts | Shared types, size limits, persistence, permissions helpers and throttling |
| public/samples/ | Sample documents and images for browser and API tests |
| supabase/schema.sql | PostgreSQL schema, RLS, grants, private bucket and functions |
| tests/ | Database, HTTP and browser checks |

## Verification

```sh
npm run build
npm test
```

Tests use PGlite with stand-ins for Supabase storage tables and roles, then run a local production server on port 3317. Run in a clean development copy with no live local shares. The suite does not exercise hosted Supabase Storage or Vercel scheduling.

For browser checks, install Microsoft Edge and run `UI_TEST=true npm test` on macOS or Linux. In PowerShell, run

```powershell
$env:UI_TEST = 'true'
npm.cmd test
```

The browser tests cover the six-digit code, recipient preview, mobile switches, permission revocation, file previews, ZIP contents and closing a share. The session screenshots are saved in `test-results/`.

## Operational limits and privacy

- A space holds 100 items including folders, up to 100 MiB total. Files are uploaded sequentially with a 4 MiB limit per request to fit the default [Vercel request size](https://vercel.com/docs/functions/limitations). ZIP export assembles files in the browser and needs sufficient free memory.
- Allowed formats are PDF, JPEG, PNG, WebP, GIF, UTF-8 TXT and Markdown, DOCX, PPTX, XLSX and ZIP. File signatures and text encoding are checked. Archives are never extracted on the server. This validation cannot detect all malicious content. Before allowing unrestricted public uploads, integrate malware scanning and an abuse-reporting process appropriate to your audience.
- Each share holds up to 200 messages. A message can contain up to 50,000 characters, with a 1,000,000-byte limit on the serialized message history.
- The admin key is 32 random bytes. Only its SHA-256 digest is persisted in the database. The browser keeps the admin key in session storage. No admin credential is shown to recipients. Avoid third-party scripts and redact request bodies and recipient codes from logs.
- Close the share if the code is exposed. The service limits traffic per [Vercel client address](https://vercel.com/docs/headers/request-headers) to 120 regular API requests per minute, 1,200 background update checks per minute and 15 creations per hour. Fifteen failed lookups block subsequent recipient lookups for the remainder of a five-minute window. Shared networks can hit these limits. Configure additional edge controls for distributed abuse.
- Downloads off blocks recipient download and ZIP actions. Previewable files still reach the browser and can be copied. Download counts measure signed download requests, including ZIP entries, regardless of transfer completion. Already issued URLs can remain usable for up to 120 seconds. Cached copies cannot be revoked.
- Expiration is checked on access. The cleanup job removes expired records and up to 500 unreferenced objects older than one hour per run. Increase cleanup frequency or batch capacity if a backlog develops. Metadata writes check versions and reject conflicting edits. Reload before retrying a conflict.
