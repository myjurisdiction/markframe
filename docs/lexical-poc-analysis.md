# Lexical Proof of Concept: Fixture Analysis

**Status:** Analysis only; review requested before implementation.

## Scope and Repository State

This analysis covers all Markdown documents and image assets recursively discovered under `fixtures/markdown-editor-samples/`. At the time of analysis, the repository had a README and fixtures but no application source, package manifest, or test setup. The assignment PDF was inspected with macOS PDFKit because `pdftotext` and Python PDF libraries were unavailable. It describes a broader full product: a single-surface Markdown editor, persisted documents, non-destructive screenshot editing, and deterministic asynchronous PDF exports. It estimates about one focused day of effort, requires no authentication or cloud setup, and says local persistence is acceptable. The currently approved work remains the narrower Lexical compatibility POC, with backend, screenshot editing, and PDF export deferred.

## Fixture Inventory

Found three Markdown documents, ten image assets, and two `.DS_Store` files. All Markdown image paths are relative `./images/...` references, and all ten resolve relative to their document.

| Document | Markdown structures | Images |
|---|---|---:|
| `01-sso-onboarding-guide/document.md` | Headings, paragraphs, bold/italic, link, blockquote, ordered list with nested unordered list, one four-column pipe table, XML fenced code | 3 |
| `02-webhook-delivery-runbook/document.md` | Headings, paragraphs, bold/italic, inline code, blockquotes, ordered list, one four-column pipe table, fenced JSON, Go, SQL, and three Bash blocks | 4 |
| `03-checkout-visual-audit/document.md` | Headings, paragraphs, bold/italic, inline code, blockquote, ordered/unordered lists, one four-column pipe table, task checkboxes | 3 |

All three tables use simple pipe syntax and include inline code in cells. There is one table per document. The SSO fixture has the only nested list. The checkout fixture has three unchecked task boxes. Preserve checkbox state, even if the POC does not offer a dedicated task-list UI.

### Image dimensions

Aspect ratios below are width divided by height. The payment diagram is transparent RGBA; other PNGs are RGB. The webhook timeline is JPEG.

| Document | Image | Dimensions | Aspect ratio |
|---|---|---:|---:|
| SSO | `workspace-security-settings.png` | 2560×1560 | 1.64:1 |
| SSO | `saml-attribute-mapping.png` | 2560×1640 | 1.56:1 |
| SSO | `role-permissions-matrix.png` | 2560×1440 | 1.78:1 |
| Webhook | `webhook-architecture-flow.png` | 2400×1100 | 2.18:1 |
| Webhook | `delivery-logs-4k.png` | 3840×2160 | 1.78:1 |
| Webhook | `retry-policy-editor.png` | 2560×1440 | 1.78:1 |
| Webhook | `incident-alert-timeline.jpg` | 2560×1440 | 1.78:1 |
| Checkout | `checkout-fullpage-tall.png` | 1920×3740 | 0.51:1 |
| Checkout | `payment-state-diagram.png` | 1800×906 | 1.99:1 |
| Checkout | `billing-redaction-screen.png` | 2560×1440 | 1.78:1 |

The 3840×2160 log screenshot is a 4K stress case. The 1920×3740 checkout capture is very tall. Display images responsively without rewriting source files or changing stored asset references.

## Compatibility Assessment

| Feature | Lexical fit | POC requirement |
|---|---|---|
| Headings, inline formatting, links, blockquotes | Strong | Use rich-text and link nodes with standard Markdown transformers. |
| Ordered, unordered, nested lists | Strong, fixture verification needed | Confirm nesting survives import/export; preserve ordered sequence. |
| Fenced code | Strong for language labels | Register code nodes; test `xml`, `json`, `go`, `sql`, and `bash`. |
| Tables | Not supported by standard Markdown transformers | Use GFM table handling from `@lexical/mdast`, or write a custom table transformer. |
| Images | Requires custom node/transformer | Preserve `src`, alt text, identity, position, and original relative path. |
| Task boxes | Supported by the pinned transformer | `CHECK_LIST` parses `[ ]` and `[x]` into check list items and serializes item checked state back to those markers. Include it explicitly in the transformer list. |
| Round-trip | Achievable with explicit coverage | Compare normalized Markdown semantics and separately assert image paths and code languages. |

### Table conversion decision

The supplied tables contain inline code in cells, for example `` `https://...` `` and `` `200` ``. A custom multiline transformer can be written against stable `@lexical/markdown` APIs, but a correct implementation must split pipe rows without splitting escaped pipes or pipes inside code spans, retain inline formatting by parsing cell contents, check consistent column counts, and serialize `TableNode` cells back to GFM. A naive `split('|')` parser would mishandle valid Markdown. This is avoidable code and test surface on a two-day schedule.

`@lexical/mdast` 0.54.0 provides opt-in `MdastGfmExtension`, which includes GFM tables and task lists, and uses micromark/mdast parsing and serialization. It parses cell inline syntax as part of the Markdown grammar. It is explicitly experimental and may change incompatibly between releases. For this two-day POC, recommend `@lexical/mdast` with its GFM extension: the fixture’s inline-code tables and checkboxes are handled by one grammar rather than a new custom table parser. Pin all Lexical packages to `0.54.0`, isolate import/export behind `MarkdownService`, and validate fixture round-trips before UI work. This accepts version/API stability risk in exchange for lower immediate parser and serialization risk. If the project will not accept an experimental package, choose a custom transformer and reserve time for escaped-pipe, code-span, and malformed-row tests.

The pinned `@lexical/markdown` 0.54.0 package exports `CHECK_LIST`. Its source accepts unchecked and checked markers (also uppercase `X`), stores the result on each `ListItemNode`, and exports checked state as `[x]` or `[ ]`. Therefore task checkboxes do not require custom code on the standard-transformer route; explicitly include `CHECK_LIST` in the configured transformer array and test both states. The recommended mdast route enables `MdastTaskListExtension` as part of GFM.

References: [Lexical serialization](https://lexical.dev/docs/serialization), [`@lexical/markdown` v0.54.0 source](https://github.com/meta/lexical/blob/v0.54.0/packages/lexical-markdown/src/MarkdownTransformers.ts), [`@lexical/markdown` v0.54.0 README](https://github.com/meta/lexical/blob/v0.54.0/packages/lexical-markdown/README.md), [`@lexical/mdast` v0.54.0 README](https://github.com/meta/lexical/blob/v0.54.0/packages/lexical-mdast/README.md), [Lexical upgrade guidance](https://lexical.dev/docs/upgrading).

## Recommended Dependencies

### Final dependency recommendation

Pin these direct runtime dependencies to one exact Lexical version (`0.54.0` for this plan):

- `lexical`
- `@lexical/react`
- `@lexical/extension` (needed to compose the mdast extensions)
- `@lexical/mdast` (Markdown conversion, CommonMark, and GFM tables/task lists)
- `@lexical/rich-text`, `@lexical/list`, `@lexical/link`, `@lexical/code`, and `@lexical/table` (nodes/extensions used by the editor and UI; keep direct where application code imports them)
- `react` and `react-dom`

Development dependencies: `typescript`, `vite`, `@vitejs/plugin-react`, and a test runner such as `vitest` plus `jsdom` for pure/editor integration tests. Avoid adding a second Markdown parser, asset server, or backend. Do not install packages during this analysis.

## Image Data Model

Represent every image as a custom Lexical node with four explicit fields:

```ts
type ImageData = {
  id: string;                 // Document key + source-order occurrence; node identity
  assetId: string;            // Normalized fixture-relative asset identity
  markdownSrc: string;        // Original relative spelling, e.g. ./images/foo.png
  displayUrl: string;         // Vite-resolved URL; presentation only
  altText: string;
};
```

`id` is assigned deterministically from the document key and image occurrence order so duplicate uses of one asset remain distinct nodes. `assetId` identifies the underlying fixture asset and is resolved from the document directory plus `markdownSrc`. The Lexical node retains its identity while edited or moved. Markdown does not encode an independent occurrence ID, so re-import derives `id` from serialized order; `assetId` remains stable for the same relative asset. `markdownSrc` is canonical. Export reads only `markdownSrc` and `altText`, never `displayUrl` or `assetId`. On reload, resolve `markdownSrc` again through the active document’s asset map. If the asset key is missing, report a broken reference and preserve its original Markdown rather than dropping the node.

## Fixture Discovery and Vite Asset Resolution

Use Vite’s `import.meta.glob` with literal recursive patterns; this scans fixtures at build/dev time without a backend or handwritten fixture list. From a module under `src/fixtures/`, discover all Markdown files—not only an assumed `document.md` filename—with a glob such as `../../fixtures/markdown-editor-samples/**/*.md` and `{ query: '?raw', import: 'default', eager: true }`. Discover image modules with a corresponding recursive glob for `png`, `jpg`, and `jpeg` using `{ query: '?url', import: 'default', eager: true }`. Normalize glob keys to a common slash-prefixed fixture-relative key. Derive the document directory from each discovered Markdown key, resolve each Markdown image path against that directory, and look up the matching image URL module. This includes additional Markdown files and nested asset folders without hardcoding names. Vite serves/emits the browser URLs; the source fixtures remain untouched. Eager globbing imports URL strings, but the browser decodes an image only when rendered.

Reference: [Vite glob imports](https://vite.dev/guide/features.html#glob-import).

## Proposed Folder Structure

```text
index.html
vite.config.ts
src/
  main.tsx
  App.tsx
  components/
    DocumentPicker.tsx
    EditorWorkspace.tsx
    EditorToolbar.tsx
    LexicalEditor.tsx
  editor/
    nodes/ImageNode.ts
    plugins/ImagePlugin.tsx
    extensions.ts
    markdownTransformers.ts
  fixtures/
    discoverFixtures.ts
    fixtureTypes.ts
  services/
    MarkdownService.ts
  styles/
    editor.css
tests/
  fixtureDiscovery.test.ts
  markdownRoundTrip.test.ts
fixtures/markdown-editor-samples/  # supplied read-only fixtures
```

`discoverFixtures.ts` owns the Vite globs and returns document metadata, raw Markdown, and a resolver for image URLs. `MarkdownService` handles image transformer context and Markdown import/export; components should not manipulate path keys directly. Keep fixture files read-only.

## Import and Export Strategy

Markdown remains canonical; Lexical EditorState is a runtime representation. With the recommended mdast path, configure `MdastExtension`, `MdastCommonMarkExtension`, and `MdastGfmExtension` alongside required editor nodes, then use its Markdown conversion APIs. Add a custom image node and mdast import/export handlers: resolve each Markdown `src` against the selected document, populate runtime `displayUrl`, and preserve `markdownSrc` untouched. On export, emit `markdownSrc` and `altText` only. Assert that tables preserve inline-code text and task items retain checked/unchecked state. Where a syntax cannot be represented, surface the limitation rather than dropping it.

## Testing Strategy

Add fixture-driven tests for recursive discovery and image resolution, then import/export all three documents and compare normalized Markdown structure. Assert table row/column counts and cell text, nested list depth, code language labels, task state, all ten image paths, and image positions. Include an editing test proving a change serializes. Check responsive display with the 4K and tall images. The analysis phase did not run tests.

## Implementation Plan

1. Create the minimal React + TypeScript + Vite shell and recursive fixture discovery; verify all documents and image keys resolve.
2. Add pinned Lexical dependencies and a basic single-surface editor with CommonMark/GFM mdast extensions.
3. Implement the image node, Vite display URL resolver, and custom mdast image import/export handlers.
4. Load each fixture; inspect tables, inline code in cells, task boxes, code languages, nested lists, and image positions.
5. Add Markdown export/download and switching between documents.
6. Run semantic round-trip tests for all fixtures, TypeScript checks, and the production build.

## Risks and Tradeoffs

- `@lexical/mdast` is experimental. Pin `0.54.0`, keep its usage behind `MarkdownService`, and add fixture round-trip tests before building UI features on it.
- A custom table transformer avoids the experimental dependency but introduces parsing, inline-code, escaped-pipe, and serialization correctness work in the two-day window.
- Display URLs differ from canonical relative references; confusing them can break exported documents.
- Serialization may normalize whitespace, fence markers, and list markers. Semantic checks are needed alongside exact assertions for image paths and language labels.
- Large screenshots can consume memory if every document is decoded at once; load/display the selected document and use CSS sizing.
- Lexical is version `0.x` and can introduce breaking changes between minor releases. Pin one compatible package set and review its changelog before upgrades.

## Approval Gate

This document is the analysis deliverable for review. Implementation should begin only after explicit approval of the pinned mdast/GFM approach and the proposed scope.
