# Design and operating boundaries

See the [system diagram](../README.md#architecture) and [route contracts](api.md).

## Editing and consistency

React owns per-document drafts in `src/App.tsx`. The mounted Lexical editor imports the initial Markdown through MarkdownService. Content changes serialize with CommonMark and GFM extensions. Custom image and task nodes keep semantic information through round trips. Replacing editor state on every response would disturb cursor and undo history, so a save acknowledgement only clears the matching draft. The existing 650 ms debounce allows one in-flight write per document. Failure blocks automatic retries until an edit. A tab close warning cannot guarantee that unsaved work survives a crash.

Fastify delegates to services using better-sqlite3. Startup enables WAL and foreign keys and runs idempotent table and index definitions. Fixture seeding uses unique source keys. This schema supports existing milestone databases. Future incompatible changes will require explicit migrations. Writes bind values to SQL statements. DocumentService validates actual image nodes with the same GFM parser as print. It updates alt text and advances the Markdown revision together, conditional on the expected revision. Example syntax inside code has no effect on image ownership.

## Image identity and rendering

An upload placeholder anchors insertion while the file transfers. Document switches or removed placeholders invalidate the target. Each occurrence has a UUID in the Markdown image title, for example `markframe-occurrence:<uuid>`. A separate asset ID names the immutable original. The same image can have independent edits. Markdown controls placement. The database retains inactive occurrences for undo and redo. Failed insertions can discard unused occurrences. Original files remain available for history and exports.

ImageEditService validates source dimensions, crop bounds, per-type geometry, text, colors and blur intensity. Each occurrence has an independent edit revision. Fabric handles selection and drawing on a fitted canvas. Coordinates are converted back into original pixels. The crop is a viewport in that space. Undo keeps at most 40 past metadata states per open editor. The UI waits for metadata before showing persisted pixels. A failed preview can be retried without exposing the unedited screenshot.

ScreenshotRenderer maps the crop and annotations onto a scaled output and applies pixel blur. Editor and history previews fit within 900 × 1600. Their object URLs are revoked on replacement or unmount. PDF rendering starts again from the original file. This keeps high-resolution detail independent of preview scale. Large images can still require several decoded pixel buffers. Blur does not remove sensitive information from local originals.

## Two snapshot lifetimes

- **Versions** store schema 1 JSON containing document ID, title, revision, Markdown and occurrences in Markdown order. Each includes original asset identity, dimensions, source, alt text and editable screenshot state. The content hash sorts object keys and preserves ordered arrays and stable identities. It excludes save timestamps and revisions. Matching the latest content skips a duplicate manual save. The history list returns metadata. Only a selected preview loads its snapshot. Sanitized HTML renders outside Lexical with disabled links and checkboxes.
- **PDF jobs** capture the saved document, asset references and screenshot states in the enqueue transaction. Chromium uses only the captured Markdown and referenced files. Later edits or restorations cannot change that job. A job may include metadata for inactive occurrences, but only images in the print body are served. Neither snapshot embeds original binaries.

Restoration validates the target, its assets and current state inside an immediate SQLite transaction. The UI supplies the current document revision and content hash to detect intervening screenshot changes. If no retained version represents the current content, a safety checkpoint is inserted first. The service restores occurrence identities and edits, increments the working revision, compares the reconstructed digest with the target and appends a restoration linked to that document's source version. Any failure rolls back the entire operation. History is append-only through the application. File references inside JSON rely on retained originals and service validation. Direct database or disk edits bypass these guarantees.

## PDF execution

SQLite is the FIFO. A conditional UPDATE with RETURNING claims one pending row. The in-process queue retains only active worker promises. Submission rejects excess work at capacity. The UI refreshes recent jobs with backoff from 800 ms to 5 seconds and stops when none are active. A new session retrieves jobs from SQLite.

One shared headless Chromium process creates an isolated context and page for each render. The renderer converts GFM into semantic HTML with raw HTML disabled, limits links to HTTP(S), mail and fragments, and intercepts browser requests. Only the print page and selected local assets are served. The print client waits for fonts and decoded images, measures A4 with 16 mm margins, fits screenshots proportionally including tall captures and reserves room for preceding headings. Print CSS discourages splitting images, rows and code blocks. Real HTML preserves selectable document text. Screenshot annotations are pixels. Determinism covers page appearance and structure on the same host, independent of variable PDF metadata.

Workers write a private .part file and atomically rename it before recording completion. Contexts close after errors and timeouts. Browser loss clears the shared reference for relaunch. Browser disconnections and interrupted jobs can retry within the configured budget. Invalid input, timeout and disk failures terminate the attempt with safe feedback. Shutdown stops claims and waits for active work. On restart, recovery removes interrupted partial files, recognizes already published regular outputs and requeues or fails the remaining interrupted jobs. Pending rows resume. Terminal files and rows expire in batches of up to 100 at startup and once per minute. Database outages during a state transition may require a restart.

## Local trust and costs

Use a private storage directory and a single backend. UUID routes, real-path asset checks, generated filenames, non-following download opens and Vite file restrictions reduce accidental exposure. Content detection, dimensions and end markers catch common invalid uploads but do not fully decode or authenticate the file. Treat local inputs as trusted. There is no user isolation or network deployment protection.

Large documents incur whole-document Markdown parsing and snapshot hashing. Version lists compute a current digest. Retained JSON and assets grow with use. Two concurrent contexts limit rendering pressure but cannot bound all browser memory. Increase concurrency only after measuring the actual workload.
