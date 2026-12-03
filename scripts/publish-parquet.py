#!/usr/bin/env python3
"""
Build the two-image (input_image/output_image) dataset for desktop + mobile
rendition sets and push it to the given HF dataset repo.

Usage: python scripts/publish-parquet.py <REPO_ID> <REPO_ROOT>
"""

import json
import sys
from pathlib import Path
from PIL import Image
import datasets

REPO_ID = sys.argv[1]
REPO = Path(sys.argv[2])

DESKTOP_MANIFEST = REPO / "renditions" / "manifest.json"
MOBILE_MANIFEST = REPO / "renditions-mobile" / "manifest.json"

SOURCES = [
    ("desktop", DESKTOP_MANIFEST),
    ("mobile", MOBILE_MANIFEST),
]

def rows():
    for variant, manifest_path in SOURCES:
        if not manifest_path.exists():
            print(f"skipping {variant}: manifest missing ({manifest_path})", file=sys.stderr)
            continue
        manifest = json.load(open(manifest_path))
        for img in manifest["images"]:
            in_path = REPO / img["image"]
            out_path = REPO / img["paintedImage"]
            in_img = Image.open(in_path).convert("RGB")
            out_img = Image.open(out_path).convert("RGB")
            yield {
                "input_image": in_img.copy(),
                "output_image": out_img.copy(),
                "seed": img["seed"],
                "seedIndex": img["seedIndex"],
                "cabin": img["cabin"],
                "region": img["region"],
                "timeBin": img["timeBin"],
                "weather": img["weather"],
                "tempBin": img["tempBin"],
                "coverBin": img["coverBin"],
                "moonPhase": img["moonPhase"],
                "variant": variant,
            }

features = datasets.Features({
    "input_image": datasets.Image(),
    "output_image": datasets.Image(),
    "seed": datasets.Value("int64"),
    "seedIndex": datasets.Value("int64"),
    "cabin": datasets.Value("bool"),
    "region": datasets.Value("string"),
    "timeBin": datasets.Value("string"),
    "weather": datasets.Value("string"),
    "tempBin": datasets.Value("string"),
    "coverBin": datasets.Value("string"),
    "moonPhase": datasets.Value("float32"),
    "variant": datasets.Value("string"),
})

print(f"Building parquet for {REPO_ID}…", file=sys.stderr)
ds = datasets.Dataset.from_generator(rows, features=features, num_proc=1)
print(ds, file=sys.stderr)

info = ds.push_to_hub(
    REPO_ID,
    commit_message="Add input_image/output_image pairs (desktop + mobile, variant column)",
    private=False,
)
print("pushed:", info, file=sys.stderr)
