# 0012. PDFs are converted by local Docling in a Python child process

- Status: accepted
- Date: 2026-12-05
- Feature: pdf-ingest (technical-design.md, Decision Log D-1, D-2, D-11, D-13; feature-spec.md R-010, SC-001, SC-002)

## Context
PDFs must keep their structure: headings, sections, lists, tables and captions stay with their text (issue #32). The best converter for that, Docling (MIT), is Python; the store server is Node. A PDF is untrusted input and has no size limit (the user's choice). A global `pip install docling` upgraded NumPy to 2.x and broke the user's Anaconda base Python (2026-12-05).

## Decision
- The store server converts each PDF by running `server/pdf/convert.py` with the project's own `.venv/bin/python` through `execFile`: a fixed program and script, the file path as the only argument, never a shell (`COMMONPLACE_PYTHON` overrides it, for tests). One conversion at a time; 1-hour timeout; output at most 256 MB, checked before it reaches the store.
- Docling runs without OCR and with table structure on; `HybridChunker` makes parts of at most 512 tokens with Markdown tables and the header repeated.
- Python packages are pinned to exact versions in `server/pdf/requirements.txt` and installed only into `.venv` by `npm run pdf:setup`, never into a shared Python.
- Interim supply-chain controls, until hashes and model revisions are pinned (pdf-ingest D-18, D-20; security F-4, F-5; amended 2026-12-06, T-006):
  - every requirement is `name==version` and its name is in the reviewed manifest `server/pdf/allowed-packages.txt` (each name checked once on PyPI when frozen); URL, index, editable, VCS and include lines are refused before pip runs;
  - `pip-audit` runs after every install and stops setup on any finding (pip itself is pinned, since the venv's bundled pip had known advisories);
  - Docling's layout and table models and the tokenizer are downloaded once by `pdf:setup` into the git-ignored repo-local `.models/` (used as `HF_HOME`), never `~/.cache`, and checked against the committed `server/pdf/SHA256SUMS` (`--update` rewrites it after a deliberate upgrade);
  - each conversion runs offline (`HF_HUB_OFFLINE=1`) with only `PATH`, `HOME` and `HF_HOME` in its environment, with Python resolved from the repo root; before setup the store answers 503 and records nothing.
- The code lives in its own module, the pdf server (`server/pdf/`), used by the store server.

## Rejected
pdf.js/unpdf (no structure), PyMuPDF4LLM (AGPL), Marker (GPL, restricted weights), Unstructured (less structure-tied chunking), hosted parsers (the PDF leaves the machine), a long-running `docling-serve` process (a service to keep alive for an occasional job). Hash-pinned packages and pinned model revisions: deferred by the user (2026-12-05), see Consequences.

## Consequences
- Docling's models (layout, tables, tokenizer) download from Hugging Face once, in `npm run pdf:setup`; the privacy notice says so. Their revisions are not pinned yet (the checksums catch a change), and packages are pinned by version, not hash; tightening either needs no new ADR.
- Every clone needs `npm run pdf:setup` once; without it an upload is refused with how to set up, and nothing is recorded, so a later Sync still sends the PDF.
- A bug in Docling's native parser runs with the user's rights on an untrusted PDF. Patch note: when a CVE lands in Docling, `docling-parse` or another parser in the stack, upgrade it in `.venv`, refreeze `requirements.txt`, review any new names into the manifest, and rerun `pdf:setup` (with `--update` if the models changed). Running the child under `sandbox-exec` is deferred.
