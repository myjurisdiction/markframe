# Markframe

Edit Markdown, annotate screenshots and export illustrated guides as searchable PDFs on one machine. The workspace opens with the three [Trupeer sample guides](fixtures/markdown-editor-samples) and their ten original images. Changes stay in local storage on the backend.

## Run locally

Use Node.js 24 LTS with npm and a desktop browser. The project uses a native SQLite module. If your platform lacks a prebuilt binary, install Python and the platform C++ build tools. From the repository root run these setup commands once.

```sh
npm ci
npx playwright install chromium --only-shell
```

On a minimal Linux machine use `npx playwright install --with-deps chromium --only-shell` to include system libraries. Browser installation requires network access. No cloud credentials are needed.

```sh
npm run dev
```

Open the address printed by Vite, normally http://127.0.0.1:5173. This single command starts both Vite and Fastify. Check http://127.0.0.1:3001/api/health if documents fail to load. Stop both with Ctrl+C.

Startup creates `storage/markframe.sqlite`, copies missing sample assets on initial seeding and resumes queued exports. Existing document keys are skipped on subsequent starts. Keep the fixtures in place. To try a clean demo without touching previous work, set `MARKFRAME_STORAGE_DIR` to a new, empty directory outside the repository. Stop the server before copying the **whole storage directory** for backup. The database references files under `assets/` and `exports/`.

## Try the editor

1. Choose a guide. Type `## ` on a new line for a heading. Use Markdown shortcuts and rich editing in the same surface. Lists, links, quotes, code, tables and task lists survive Markdown round trips.
2. Watch the save badge. Autosave runs after a 650 ms pause. If it fails, keep the tab open, check the API and edit to retry. **Download Markdown** preserves the draft text and relative image references. Save a copy before reloading after a revision conflict.
3. Place the caret and use **Insert image**, paste a screenshot or drop a PNG or JPEG. Wait for upload and autosave to finish. The original is preserved.
4. Click a screenshot or focus it and press Enter. Draw a rectangle, ellipse, arrow, text or blur region. Select objects to move or delete them. Crop, reset the crop or use Undo and Redo. **Save edits** writes separate screenshot metadata. Cancel discards the modal draft. Blur is reversible and unsuitable for permanent redaction.
5. Use **Save Version** for an optional named checkpoint. Autosave updates working content independently. **Version History** opens read-only previews. Restoring appends a new version and first saves any otherwise unrepresented state as a safety checkpoint. Earlier and later checkpoints stay available.
6. When saved, choose **Export PDF**. Keep editing while the captured revision is queued or rendering. Use **Download PDF** on completion. Expand **Earlier exports** to inspect recent results. Retrying from the UI exports the current saved revision.

## Architecture

```mermaid
flowchart TD
  UI[React + Lexical + Fabric.js] -->|Vite /api proxy| API[Fastify on Node.js]
  API --> DB[(SQLite in WAL mode)]
  DB --- Content[Documents, image assets, occurrences and edits]
  DB --- History[Version snapshots and export jobs]
  API --> Files[Originals and PDF files]
  API --> Queue[In-process export queue]
  Queue -->|Claim FIFO jobs| DB
  Queue --> Workers[Bounded PDF workers]
  Workers --> Browser[Shared Playwright Chromium]
  Browser --> Context[Isolated page per job]
  Workers --> Files
```

Markdown is canonical. Lexical manages editing, Fabric.js supplies interactive controls, and a shared canvas renderer composites screenshots for previews and PDF. The print document uses semantic HTML and A4 pagination. SQLite captures a revision and its edits before returning a job ID. Jobs move from pending to processing and then completed or failed. Two workers share a browser by default. A bounded queue absorbs bursts without spawning a process per request.

| Directory | Contents |
|---|---|
| `src/` | React UI, editor nodes, image ingestion, screenshot tools and print client |
| `shared/` | TypeScript contracts for edits, versions and jobs |
| `server/` | Routes, SQLite schema, services, queue and PDF renderer |
| `fixtures/` | Read-only assignment and samples |
| `tests/` | Vitest integration and unit tests, Playwright workflows |
| `docs/` | [Architecture](docs/architecture.md), [HTTP API](docs/api.md), [coverage and acceptance](docs/acceptance.md) |

## Configuration

Defaults work without an environment file. Set variables in the shell before starting. Keep the API on loopback. The Vite proxy targets 127.0.0.1 on the configured port.

| Variable | Default | Meaning |
|---|---|---|
| HOST / PORT | 127.0.0.1 / 3001 | API bind address and port |
| MARKFRAME_STORAGE_DIR | storage | Private local workspace |
| MARKFRAME_MAX_IMAGE_UPLOAD_BYTES | 15728640 | Server limit per file. The UI also caps uploads at 15 MiB |
| MARKFRAME_EXPORT_CONCURRENCY | 2 | Active renders, 1–8 |
| MARKFRAME_EXPORT_CAPACITY | 32 | Pending plus processing jobs, 1–500 |
| MARKFRAME_EXPORT_TIMEOUT_MS | 60000 | Per attempt, 1–600000 |
| MARKFRAME_EXPORT_RETRIES | 1 | Additional transient attempts, 0–3 |
| MARKFRAME_EXPORT_RETENTION_DAYS | 7 | Terminal job and output lifetime, 1–365 days |

## Verify

Run from the root after setup. Tests use disposable storage. Browser scripts start their own local services. The acceptance test intentionally interrupts saves to check recovery, so an autosave error in its log is expected.

```sh
npm test
npm run typecheck
npm run build
npm run test:pdf-browser
npm run test:versions-browser
npm run test:acceptance
```

The build emits frontend assets into `dist/`. Running the application also requires the backend. See [the evaluation checklist](docs/acceptance.md) for manual checks.

## Limits

- Designed for one trusted user, one local server and the supplied documents. No login, collaboration, blank-document creation or arbitrary file import UI. Markdown download leaves image files and annotation metadata in workspace storage.
- Pending drafts live in the current tab. Conflicting writes are rejected. There is no automatic merge. Screenshot edits have their own revision.
- PNG/JPEG uploads are limited to 32 million pixels and 16,384 pixels per side. Large images, full-document conversions and simultaneous renders cost memory. Edited PDF composites are capped at 16 million pixels. Fonts and pagination can vary between operating systems.
- Versions and original images are retained indefinitely. Monitor disk usage. Export expiry runs separately. Back up the workspace before changing environments.
