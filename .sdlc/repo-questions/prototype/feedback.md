# GitHub repos (#33): prototype feedback

Questions this prototype answers (agreed 2026-12-05):
- Q1: Adding and following a repo, with refresh.
- Q2: Asking a question: the answer cites files and lines, and can be kept as a note.
- Q3: Asking one repo from its card (A) or several at once (B).

## v1 (2026-12-05)

- "When you are downloading a github repo, do not include the media files or any other non code or config or markdown files for indexing." (user, 2026-12-05): **change**, applied in v2. Only code, config and markdown are downloaded and indexed. Media, fonts, PDFs and office documents, archives, binaries, lock files, data files and generated folders (node_modules, vendor, dist, build) are skipped. The 500 MB limit counts only the kept files. Each repo card shows how many files were kept and how many were skipped, by type.
  - Open: lock files (package-lock.json, yarn.lock) are skipped as generated; say if they should count as config.

## v2 (2026-12-05)

- "Sign-off" (user, 2026-12-05): **signed off v2**. No changes.
- Q3 (A or B) and lock files were not answered in words: **open questions**; the build uses A and skips lock files unless the user says otherwise.

## After sign-off (2026-12-05)

- "We also need to extract code and chunk it in a way suitable for RAG." (user): **requirement**. No screen changes, so v2 stays signed off. Proposed approach (issue 33 comment): tree-sitter syntax-tree chunking (cAST / astchunk); each chunk carries path, lines, symbol and imports; markdown is split by heading and config by key; local jina-embeddings-v2-base-code vectors in DuckDB vss, plus keyword search; retrieval feeds Claude, which can still read files; only changed files are re-indexed on refresh.
- "Approved" (user, 2026-12-05): the chunking approach is approved, with its recommendations: retrieval feeds Claude, about 1,500 characters per chunk, 12 chunks per question, and the model downloaded on first use. Still open: whether code chunks also show in search and Related.
