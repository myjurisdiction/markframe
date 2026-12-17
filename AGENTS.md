# AGENTS.md — Markframe

## 1. Project Context

Markframe is a Markdown-first document editor with non-destructive screenshot editing and asynchronous PDF generation.

This project is being developed as a senior engineering technical assessment.

Prioritize correctness, reliability, maintainability and product quality over feature count.

## 2. Reference Fixtures

The directory `fixtures/markdown-editor-samples/` contains the original sample documents and image assets provided by Trupeer.

These are the primary evaluation fixtures for this project.

### Expected Directory Structure

```text
fixtures/
└── markdown-editor-samples/
    ├── 01-sso-onboarding-guide/
    │   ├── document.md
    │   └── images/
    │       ├── role-permissions-matrix.png
    │       ├── saml-attribute-mapping.png
    │       └── workspace-security-settings.png
    │
    ├── 02-webhook-delivery-.../
    │   ├── document.md
    │   └── images/
    │
    ├── 03-checkout-visual-audit/
    │   ├── document.md
    │   └── images/
    │
    └── Markdown Editor Assignment - Trupeer.pdf
```

The structure above illustrates the supplied directory layout. Always inspect the actual filesystem rather than assuming filenames or image counts.

### Fixture Inspection Requirements

Before proposing or implementing editor functionality:

1. Enumerate all files and directories recursively.
2. Identify every Markdown document.
3. Read each Markdown document completely.
4. Inspect all associated image assets.
5. Identify every Markdown construct used.
6. Identify image references and their relative paths.
7. Verify that all referenced images exist.
8. Inspect image dimensions, formats and aspect ratios.
9. Identify unusually large and very tall images.
10. Identify complex tables, code blocks and headings.

### Important Fixture Rules

- Treat original fixtures as read-only.
- Never modify, overwrite or rename supplied files.
- Preserve original filenames and relative references.
- Do not assume all documents have identical structures.
- Do not hardcode a single sample document.
- All supplied Markdown documents must be included in POC validation.
- Do not assume that supporting standard Markdown automatically guarantees compatibility with these fixtures.

If the assignment PDF is available in the fixture directory, use it as a requirements reference, not as a Markdown sample.

## 3. Current Objective: Lexical Proof of Concept

The immediate objective is to validate Lexical as the WYSIWYG Markdown editing engine for Markframe.

The POC must demonstrate that the supplied Markdown documents can be loaded, edited and serialized without losing their semantic structure or image references.

Do not implement the complete application during this phase.

### POC Scope

Build a minimal React + TypeScript application that:

1. Discovers and lists all supplied sample documents.
2. Allows the user to select a sample document.
3. Loads its Markdown content into Lexical.
4. Renders the document in a single-surface WYSIWYG editor.
5. Supports editing the required Markdown structures.
6. Displays images at their original document positions.
7. Resolves image references relative to their respective document directories.
8. Serializes the edited document back into Markdown.
9. Allows inspection or downloading of the resulting Markdown.
10. Supports switching between the supplied sample documents.

The POC should demonstrate actual editing and serialization, not just Markdown preview rendering.

## 4. Preferred Editor Architecture

Preferred editor: Lexical.

Evaluate the following packages and their compatibility:

- lexical
- @lexical/react
- @lexical/markdown
- @lexical/rich-text
- @lexical/list
- @lexical/link
- @lexical/code
- @lexical/table

Verify package compatibility and capabilities before introducing dependencies.

Use official, maintained Lexical packages wherever possible.

Do not introduce experimental packages without explicitly explaining the tradeoffs.

## 5. Markdown Requirements

The editor must support:

- Headings.
- Ordered and unordered lists.
- Links.
- Blockquotes.
- Inline code.
- Fenced code blocks.
- Tables.
- Images.

Markdown is the canonical persisted document format.

Lexical EditorState is the runtime editing representation.

### Markdown Import and Export

Evaluate the standard Lexical Markdown transformers first.

Determine which requirements need custom nodes, transformers or plugins.

Pay particular attention to:

- Table import and serialization.
- Image node implementation.
- Relative image references.
- Code block language preservation.
- Nested lists.
- Markdown round-trip consistency.

Markdown import/export must preserve document semantics.

Do not silently discard unsupported syntax or image references.

Where a construct cannot be represented reliably, document the limitation rather than silently losing content.

## 6. Image Requirements

Images must be represented through appropriate custom document nodes.

Preserve:

- Asset references.
- Original image URLs or relative paths.
- Alt text.
- Original image identity.
- Image position within the document.

Image references must resolve correctly for all three sample documents.

Do not embed destructive image modifications into original image assets.

The POC does not require image annotation functionality.

## 7. POC Acceptance Criteria

The POC is considered successful when:

1. All supplied Markdown documents are discovered.
2. Each document loads successfully into Lexical.
3. Required Markdown structures render correctly.
4. Tables preserve their rows, columns and cell content.
5. Images appear in their original document positions.
6. Relative image references resolve correctly.
7. Existing document content can be edited.
8. Markdown can be serialized from Lexical.
9. Re-importing serialized Markdown preserves semantic structure.
10. No content or image references are silently lost.
11. TypeScript checks pass.
12. The production build succeeds.

Use normalized Markdown AST comparisons where appropriate rather than relying exclusively on exact string equality.

Whitespace or formatting normalization is acceptable where semantics remain unchanged.

## 8. POC Constraints

- Focus only on Lexical and Markdown compatibility.
- Do not implement screenshot annotation tools yet.
- Do not implement PDF generation yet.
- Do not introduce backend infrastructure yet.
- Do not introduce authentication.
- Do not introduce cloud storage.
- Do not implement unnecessary application features.
- Do not introduce experimental dependencies without explicitly explaining the tradeoff.

Use local fixture assets for the POC.

## 9. Engineering Principles

1. Use TypeScript throughout.
2. Prefer modular, maintainable architecture.
3. Keep business logic separate from UI components.
4. Avoid unnecessary dependencies.
5. Avoid premature abstractions.
6. Do not overengineer.
7. Write tests for important functionality.
8. Preserve working functionality when introducing changes.
9. Explain significant architectural decisions.
10. Never claim functionality works without verification.
11. Prefer readable and explicit implementations over clever abstractions.

## 10. Agent Workflow

Before implementing a task:

1. Inspect the existing repository.
2. Read this AGENTS.md file.
3. Understand the requirements.
4. Inspect all relevant reference fixtures.
5. Identify relevant files.
6. Propose an implementation plan.
7. Explain risks and tradeoffs.
8. Identify required dependencies.

For the initial POC, follow a two-stage workflow:

**Stage 1: Analysis**

- Inspect the repository and all sample documents.
- Evaluate Lexical compatibility.
- Present the architecture and implementation plan.
- Identify unresolved technical risks.

Wait for explicit approval before beginning implementation.

**Stage 2: Implementation**

After approval:

- Implement only the approved POC scope.
- Work in small, independently verifiable milestones.
- Run tests after significant changes.
- Avoid unrelated refactoring.

After implementation:

1. Run tests.
2. Run TypeScript checks.
3. Run the production build.
4. Verify all supplied sample documents.
5. Report changed files.
6. Report test results.
7. Report limitations and incomplete functionality.
8. Explain significant architectural decisions.

Keep each implementation task narrowly scoped.
