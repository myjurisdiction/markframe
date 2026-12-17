# Lexical POC Completion Report

**Project:** Markframe Markdown editor proof of concept
**Status:** Approved and completed through Milestone 3
**Date:** 2026-12-17

## Executive Summary

The repository now contains a working React, TypeScript, and Vite proof of concept that loads the three supplied Markdown fixtures into a single-surface Lexical editor. It supports the Markdown constructs present in those fixtures, renders their ten local images in document order, exports edits back to Markdown, retains edits by document while switching during the current browser session, and downloads an edited Markdown file.

Markdown is the canonical document representation. Lexical EditorState exists at runtime; the original Markdown fixtures and image files remain read-only. All implementation work stayed within the local frontend POC. No backend, screenshot annotation editor, or PDF exporter was added.

## Milestone Summary

### Milestone 1: Fixture discovery

Vite `import.meta.glob` recursively discovers Markdown files and PNG/JPEG assets below `fixtures/markdown-editor-samples/`. The resulting fixture catalog contains each document key, title, original Markdown, resolved image URL, and per-occurrence image identity. Relative paths are resolved against each Markdown document’s directory and checked against the discovered asset catalog. Missing references fail discovery instead of being silently ignored.

### Milestone 2: Lexical integration

The editor uses the exact Lexical version `0.54.0` and the approved `@lexical/mdast` CommonMark and GFM extensions. Rich text, links, lists, task lists, code, tables, history, and Markdown shortcuts are registered. Documents load into an editable Lexical surface rather than a read-only Markdown preview.

Fixture testing exposed a task-checkbox rendering gap: mdast preserved task state, but the editor lacked a visible checkbox control and checklist interactions. A native checkbox input now reflects the item’s Lexical checked state. Its custom node is only imported for task items; regular bullets remain regular bullets. The UI control is omitted from Markdown serialization.

### Milestone 3: Images, Markdown conversion, and document management

Images are represented by a custom inline `FixtureImageNode`. Each image keeps its canonical relative `markdownSrc` distinct from its Vite-resolved `displayUrl`, plus alt text, asset identity, and occurrence identity. Markdown export always writes the original relative path and alt text. The image element uses its intrinsic dimensions with responsive size limits so tall and high-resolution assets scale without distorting aspect ratio.

Markdown conversion rules and operations are isolated in `MarkdownService`. It handles import, export, custom image/task mappings, and Markdown download. Export/re-import tests cover all three complete fixtures. The app keeps session-only Markdown drafts keyed by document, remounts the editor when the selection changes, and restores the selected document’s own draft. Switching therefore does not discard edits or leak one document’s editor state into another.

The download action creates a separate Markdown Blob named after the original Markdown filename (the fixtures use `document.md`). It retains relative image references; place the downloaded file alongside the matching image folder to keep those references usable.

## Fixture Coverage

| Fixture | Notable content | Images |
|---|---|---:|
| `01-sso-onboarding-guide/document.md` | Heading hierarchy, paragraphs, bold/italic, link, blockquote, ordered and nested lists, GFM table with inline code, XML fenced code | 3 |
| `02-webhook-delivery-runbook/document.md` | Headings, formatting and inline code, blockquotes, ordered lists, GFM table with inline code, JSON, Go, SQL, and Bash fenced code | 4 |
| `03-checkout-visual-audit/document.md` | Headings, formatting, blockquote, ordered/unordered lists, GFM table, one checked and two unchecked task items | 3 |

The image set includes PNG and JPEG assets, a 3840×2160 4K screenshot, and a 1920×3740 tall screenshot. The Markdown importer preserves each image’s position and original relative reference. Image display URLs are supplied by Vite and are never written into Markdown.

## Architecture and Files

- `src/fixtures/discoverFixtures.ts` discovers fixture documents/assets and resolves relative image paths.
- `src/fixtures/fixtureTypes.ts` defines fixture document, image identity, and image-reference data.
- `src/editor/MarkdownEditor.tsx` hosts the single-surface Lexical editor, session status, and download action.
- `src/editor/editorExtensions.ts` composes CommonMark, GFM, editing, and history extensions.
- `src/editor/FixtureImageNode.tsx` renders inline images and retains their canonical references.
- `src/editor/TaskCheckboxNode.tsx` renders interactive checkbox controls tied to native Lexical list-item state.
- `src/services/MarkdownService.ts` owns Markdown import/export, custom mdast mappings, and downloads.
- `src/services/DocumentDraftService.ts` manages per-document in-memory drafts and dirty state.
- `src/App.tsx` presents the document selector and connects selected documents to their drafts.
- `src/styles.css` styles the editor and constrains image display responsively.
- `tests/` covers fixture discovery, conversion, editing, images, tasks, drafts, and downloads.

No dependencies were introduced for Milestone 3. Runtime packages remain pinned: Lexical packages `0.54.0`, React/React DOM `19.3.1`; the project uses Vite `8.4.4`, TypeScript `7.0.2`, and Vitest `5.1.2` for development and verification. The mdast extension is experimental upstream; it was selected by approval and pinned to limit version drift.

## Verification Results

The final verification run completed successfully:

- `npm test` — 21 tests passed across 3 test files.
- `npm run typecheck` — passed.
- `npm run build` — passed; Vite emitted all ten image assets.
- `git diff --check` — passed.
- `git diff -- fixtures/markdown-editor-samples` — empty; original fixtures were not modified.

Tests verify recursive discovery of all three documents, relative resolution of all ten image references, image alt text and placement, table cells and inline code, nested lists, heading levels, links, task states, and fenced code language annotations (`xml`, `json`, `go`, `sql`, and `bash`). They export and re-import each complete fixture, compare structural summaries and document text, exercise edits to a heading, table cell, and code block, toggle a task item, test image reordering, test re-import into the same editor instance, and verify per-document draft isolation and download filename/content.

## Scope Boundaries and Limitations

- Drafts live only in browser memory. Reloading or closing the page loses unsaved edits. No local-storage or backend persistence has been implemented.
- Downloaded Markdown does not bundle or copy image files. Its original relative references work when the corresponding images are kept alongside it.
- Automated checks exercise Lexical state, rendered React markup, and the production build; no browser end-to-end automation is configured for pointer-level UI verification.
- The production build succeeds but reports a JavaScript bundle above Vite’s 500 kB advisory threshold.
- The POC validates the supplied fixture constructs; it does not promise support for untested extensions such as footnotes or mathematical notation.

## Explicitly Deferred Work

The following broader product requirements remain outside the approved POC:

- Screenshot annotation/cropping tools, Fabric.js editing, and annotation persistence.
- Backend, database, image upload/storage, or persistence across browser reloads.
- PDF rendering, Playwright integration, asynchronous export jobs, and bounded job queues.

## Development Commands

- `npm run dev` — start the local Vite development server.
- `npm test` — run the automated Vitest suite.
- `npm run typecheck` — run the TypeScript project checks.
- `npm run build` — type-check and create the production build.
