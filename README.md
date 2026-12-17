# Markframe

## Current implementation

Markframe stores Markdown and screenshot edits in SQLite and keeps original assets on disk. The editor supports image uploads, paste, drag-and-drop, non-destructive screenshot editing and background PDF exports.

Markframe is a lightweight document creation tool that brings Markdown editing, screenshot annotation and PDF generation into a single workspace.

The goal is to make technical documentation and visual guides easier to create, edit, maintain and share without switching between multiple tools.

## ✨ Overview

Creating technical documentation often involves multiple disconnected workflows: writing content, capturing screenshots, annotating images, maintaining documentation and exporting everything into a shareable format.

Markframe brings these workflows together.

Write documents using a rich Markdown editing experience, insert screenshots directly into your content, annotate images without modifying the original assets, and export the complete document as a high-quality PDF.

## 🚀 Core Features

### 1. Markdown Editor

- Single-surface WYSIWYG Markdown editing.
- Headings, lists, links, blockquotes and code blocks.
- Markdown tables.
- Image insertion through file upload, drag-and-drop and clipboard paste.
- Automatic document persistence.

### 2. Screenshot Editor

- Edit screenshots directly within the document.
- Add rectangles, circles, arrows and text annotations.
- Blur sensitive information.
- Crop and adjust screenshots.
- Undo and redo editing operations.
- Non-destructive image editing with independently editable annotations.
- Preserve editing metadata across document reloads.

### 3. PDF Export

- High-quality PDF generation.
- Selectable and copyable document text.
- Consistent screenshot rendering and annotation positioning.
- Intelligent page-break handling.
- Preserve image sharpness, including high-resolution screenshots.
- Asynchronous PDF generation without interrupting document editing.

## 🏗️ Architecture

Markframe follows a modular frontend/backend architecture.

| Layer                 | Technology              |
| --------------------- | ----------------------- |
| Frontend              | React, TypeScript, Vite |
| Markdown editor       | Lexical                 |
| Screenshot editing    | Fabric.js               |
| Backend               | Node.js, Fastify        |
| Database              | SQLite                  |
| File storage          | Local filesystem        |
| PDF generation        | Playwright              |

### Non-destructive Image Editing

Original image assets are preserved independently from their editing metadata.

Annotations, blur regions and crop configurations are stored as structured data rather than permanently applied to the original image.

This allows screenshots to be reopened and edited without losing their previous modifications.

### Local version history

Choose **Save Version** to create a checkpoint with an optional description of up to 160 characters. Wait for uploads and the normal autosave to finish. The existing 650 ms autosave saves working Markdown only. Saving identical content twice returns the latest checkpoint without adding another row. Screenshot-only changes count even when the Markdown revision stays the same.

**Version History** opens a read-only timeline. The preview uses the saved Markdown, image order and screenshot compositor independently of the live editor. Select a version and confirm **Restore version** to replace the working document. If the current content is absent from history, Markframe adds a safety checkpoint first. Restoration always advances the working revision and appends an entry referring to its source. Earlier entries remain available. A conflict or failure rolls back the whole operation. Existing PDF jobs keep their own snapshots.

| Operation | Endpoint | Behavior |
| --- | --- | --- |
| Checkpoint | `POST /api/documents/:id/versions` | Accepts `description` and `expectedRevision`. Returns 201 when created or 200 for an unchanged checkpoint. |
| Timeline | `GET /api/documents/:id/versions` | Returns metadata newest first, the current match, document revision and content hash. |
| Preview | `GET /api/documents/:id/versions/:versionId` | Returns one complete snapshot and sanitized preview HTML. |
| Restore | `POST /api/documents/:id/versions/:versionId/restore` | Requires `expectedRevision`. The UI also sends `expectedHash` from the timeline to detect intervening image edits. Returns the new entry, optional safety checkpoint and restored document. |

The SQLite `document_versions` table stores one schema-versioned JSON snapshot per entry, including full Markdown, title and ordered occurrence metadata. Original image files stay in local asset storage and are referenced by ID. There is no automatic version expiration. Storage grows with the text and edit metadata saved at each checkpoint. Keep both the database and the assets directory when moving or backing up the workspace.

Run `npm run test:versions-browser` for an isolated Chromium check of autosave waiting, preview pixels, safety checkpoints, restoration, reload and continued editing.

### PDF downloads

Select **Export PDF** once uploads and autosave finish. The toolbar shows the latest status and a **Download PDF** link when ready. Expand **Earlier exports** for other jobs. The editor stays usable while the request runs. A failed save keeps the draft local and prevents export. If another client changes the saved revision, the server rejects the request with HTTP 409. Preserve any unsaved work before reloading.

| Operation | Endpoint | Behavior |
| --- | --- | --- |
| Submit | `POST /api/documents/:id/exports` | Send `{ "expectedRevision": 1 }` using the saved revision. Returns HTTP 202 with a job ID and status. |
| Status | `GET /api/exports/:id` | Includes revision, attempts, timestamps, pending position, errors and download availability. |
| Recent | `GET /api/documents/:id/exports` | All active jobs and the ten newest terminal jobs for the document. |
| Download | `GET /api/exports/:id/download` | Streams a completed PDF. Returns 409 for unfinished or failed jobs, 404 for unknown or expired jobs and 410 for missing output. |

Fastify captures Markdown, image occurrences, immutable asset references and independent screenshot edits together with the pending job in one SQLite transaction. Subsequent changes do not affect the export. A worker claims the oldest pending row with a single conditional update and loads its stored snapshot. No transaction stays open during rendering. Only active workers hold snapshots in memory. The editor restores recent jobs when opening a document and polls that list while jobs are active, backing off from 800 ms to five seconds. Manual retries submit the current saved revision.

### Export configuration and recovery

Run one backend per storage directory. Set these environment variables before starting the backend.

| Variable | Default | Purpose |
| --- | ---: | --- |
| `MARKFRAME_EXPORT_CONCURRENCY` | 2 | Simultaneous workers, from 1 to 8. Two limits memory pressure from high-resolution screenshots. |
| `MARKFRAME_EXPORT_CAPACITY` | 32 | Outstanding jobs including processing jobs. Extra requests receive HTTP 429. |
| `MARKFRAME_EXPORT_TIMEOUT_MS` | 60000 | Per-attempt deadline. Cancellation closes the job context. Startup and cleanup may take additional time. |
| `MARKFRAME_EXPORT_RETRIES` | 1 | Extra attempts for browser loss or interrupted work, from 0 to 3. Other failures are terminal. |
| `MARKFRAME_EXPORT_RETENTION_DAYS` | 7 | Retain finished jobs, snapshots and files for this many days. Cleanup checks up to 100 expired jobs at startup and every minute. |

Workers share one lazily launched Chromium browser. Each attempt owns a fresh context and page. The backend closes that context after rendering and replaces a disconnected browser on demand. Workers write private `.part` files under `storage/exports/` and atomically rename completed files before marking jobs complete. Shutdown stops new claims, drains active work and closes Chromium. On startup, pending jobs resume automatically. Interrupted jobs with a published file are marked complete. Otherwise partial files are removed and the attempt budget determines whether to retry or fail. Retention excludes active jobs. Size disk space for the expected number of exports during the retention period.

### Print rendering

The server parses CommonMark and GFM with the same mdast ecosystem as Lexical. It drops raw HTML, allows HTTP(S), mail and fragment links, and resolves only saved occurrence IDs. Playwright intercepts resource requests in an isolated browser context. The print page loads immutable assets and uses the existing screenshot renderer, bundled in memory by esbuild. Unedited images retain their source pixels. Edited PNG composites include cropped, blurred and annotated pixels and are capped at 16 megapixels and 16,384 pixels per side. Blur is a visual effect and cannot guarantee secure redaction.

The print client waits for fonts and decoded images, measures the A4 content area with 16 mm margins, fits images proportionally and groups headings with following blocks when they fit. Chromium handles remaining page breaks. Oversized code and tables can continue on another page. Rendered pages are compared on the same machine because fonts vary across platforms and PDF metadata may include timestamps.

## 📁 Project Structure

```text
markframe/
├── src/                 # React editor, fixture regression helpers, services
├── server/              # Fastify routes, SQLite schema, persistence services
├── tests/               # Vitest editor, fixture and persistence tests
├── fixtures/            # Read-only Markdown samples and original images
├── storage/              # Local SQLite database and immutable asset copies (ignored)
└── package.json
```

## ⚙️ Getting Started

### Prerequisites

- Node.js 24 LTS (recommended)
- npm

### Installation

```bash
git clone <repository-url>
cd markframe
npm ci
npx playwright install chromium --only-shell
```

### Start the application

```bash
npm run dev
```

The application will start the frontend and backend development servers.

Refer to the application logs for their local URLs.
The local database and copied images are stored under `storage/` by default. Set `MARKFRAME_STORAGE_DIR` to use another directory.

### Verify PDF export

Run `npm test`, `npm run test:pdf-browser`, `npm run typecheck` and `npm run build`. The browser check starts temporary local servers and a separate database. PDF tests need the Chromium installation above. On Linux install the required system libraries with `npx playwright install --with-deps chromium --only-shell`.

For manual review, submit multiple exports, continue editing, wait for autosave and refresh to confirm status recovery. Restart the backend and download a completed PDF again. Then export the three samples and inspect page boundaries, the bottom of the tall checkout capture and the 4K log text at 200% zoom. Copy a heading, paragraph, table cell and indented code into a plain-text editor. Check indentation in the target PDF reader. Save an annotated crop, reload, export and compare the preview with the PDF. Reset the crop and confirm the full image returns.

## 🧪 Engineering Priorities

The project prioritizes:

- Consistent document state and persistence.
- Non-destructive image editing.
- Reliable annotation coordinate transformations.
- Deterministic document rendering.
- Isolated asynchronous export jobs.
- Controlled concurrency and resource management.
- Maintainable and extensible architecture.

## 🛣️ Development Roadmap

- [x] Single-surface Markdown editor.
- [x] Markdown document persistence.
- [x] Image upload, drag-and-drop and clipboard support.
- [x] Non-destructive screenshot annotations.
- [x] Crop, blur and undo/redo.
- [x] Image editing persistence.
- [x] High-quality PDF export.
- [x] Intelligent PDF pagination.
- [x] Asynchronous export processing.
- [x] Concurrent export handling.
- [ ] Automated testing and documentation.

## 💡 Design Philosophy

Markframe is built around three principles:

1. **Simplicity:** A focused writing and documentation experience without unnecessary complexity.
2. **Preservation:** Original images and document content should remain recoverable and editable.
3. **Reliability:** Saving, editing and exporting should behave consistently, even under demanding workloads.

---

Built with React, TypeScript and a little engineering curiosity.
