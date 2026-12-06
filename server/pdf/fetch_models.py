"""Downloads, once, what convert.py needs offline: Docling's layout and table models into
HF_HOME/docling, and the chunking tokenizer into HF_HOME's own cache.

Run by scripts/pdf-setup.mjs with HF_HOME set to the repo's git-ignored models folder, so nothing
lands in ~/.cache (D-20, security F-5). Only the two models convert.py uses: OCR, pictures and
formulas are off there.
"""

from docling.utils.model_downloader import download_models
from transformers import AutoTokenizer

from convert import TOKENIZER, models_folder


def main():
    only_layout_and_tables = dict(with_code_formula=False, with_picture_classifier=False, with_rapidocr=False)
    download_models(output_dir=models_folder(), with_layout=True, with_tableformer=True, **only_layout_and_tables)
    AutoTokenizer.from_pretrained(TOKENIZER)


if __name__ == "__main__":
    main()
