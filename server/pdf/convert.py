"""Converts one PDF with Docling and prints its parts as JSON on stdout.

Run by server/pdf/docling.ts through execFile, as `python convert.py <file.pdf>`. Docling is
Python and the store is Node, so this is the seam between them (issue #32). It runs offline
(HF_HUB_OFFLINE=1) on the models `npm run pdf:setup` put under HF_HOME (D-18, D-20).

Prints {"title", "pages", "parts": [{"headings": [...], "text": "..."}]}, or {"noText": true}
when the PDF has no text layer (a scan): the user chose to say so rather than run OCR.
Tables are kept as Markdown tables, and a table split over parts repeats its header row in each.
"""

import json
import os
import re
import sys
from pathlib import Path

from docling.datamodel.base_models import InputFormat
from docling.datamodel.pipeline_options import PdfPipelineOptions
from docling.document_converter import DocumentConverter, PdfFormatOption
from docling_core.transforms.chunker.hierarchical_chunker import ChunkingDocSerializer, ChunkingSerializerProvider
from docling_core.transforms.chunker.hybrid_chunker import HybridChunker
from docling_core.transforms.chunker.tokenizer.huggingface import HuggingFaceTokenizer
from docling_core.transforms.serializer.markdown import MarkdownTableSerializer
from docling_core.types.doc import DocItemLabel

# Docling's default chunking tokenizer; 512 tokens is the size it is tuned for.
TOKENIZER = "sentence-transformers/all-MiniLM-L6-v2"
MAX_TOKENS = 512


def models_folder():
    """Docling's layout and table models, downloaded by fetch_models.py; the tokenizer is in HF_HOME's
    own cache. Remote services stay off (Docling's default; never turned on here, security F-4)."""
    return Path(os.environ["HF_HOME"]) / "docling"


class MarkdownTables(ChunkingSerializerProvider):
    """Tables as Markdown, so the app can show them as tables (the default flattens them)."""

    def get_serializer(self, doc):
        return ChunkingDocSerializer(doc=doc, table_serializer=MarkdownTableSerializer())


def read_document(path):
    options = PdfPipelineOptions(do_ocr=False, do_table_structure=True, artifacts_path=models_folder())
    converter = DocumentConverter(format_options={InputFormat.PDF: PdfFormatOption(pipeline_options=options)})
    return converter.convert(path).document


def title_of(doc):
    for item in doc.texts:
        if item.label == DocItemLabel.TITLE and item.text.strip():
            return item.text.strip()
    return None


# "2.1 Sites" is numbered 2.1; its parent is the heading numbered 2.
NUMBERED = re.compile(r"^(\d+(?:\.\d+)*)\.?\s")


def numbered_headings(doc):
    found = {}
    for item in doc.texts:
        match = NUMBERED.match(item.text) if item.label == DocItemLabel.SECTION_HEADER else None
        if match:
            found.setdefault(match.group(1), item.text.strip())
    return found


def heading_path(headings, numbered):
    """A PDF has no heading levels, so Docling gives a part only its nearest heading. When that
    heading is numbered, its parents are found by number: "2.1 Sites" becomes "2 Methods", "2.1 Sites"."""
    match = NUMBERED.match(headings[-1]) if len(headings) == 1 else None
    if not match:
        return headings
    numbers = match.group(1).split(".")
    parents = [numbered.get(".".join(numbers[:depth])) for depth in range(1, len(numbers))]
    return [parent for parent in parents if parent] + headings


def parts_of(doc):
    numbered = numbered_headings(doc)
    tokenizer = HuggingFaceTokenizer.from_pretrained(TOKENIZER, max_tokens=MAX_TOKENS)
    chunker = HybridChunker(tokenizer=tokenizer, serializer_provider=MarkdownTables(), repeat_table_header=True)
    parts = [{"headings": heading_path(chunk.meta.headings or [], numbered), "text": chunk.text} for chunk in chunker.chunk(doc)]
    return [part for part in parts if part["text"].strip()]


def main():
    doc = read_document(Path(sys.argv[1]))
    parts = parts_of(doc)
    if not parts:
        print(json.dumps({"noText": True}))
        return
    print(json.dumps({"title": title_of(doc), "pages": doc.num_pages(), "parts": parts}))


if __name__ == "__main__":
    main()
