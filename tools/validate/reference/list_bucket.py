"""List the dataset's files in the public bucket, with sizes.

Usage: list_bucket.py <out.tsv>

Writes one row per object: key (relative to the dataset root), size in bytes
and the entity tag. Uses the anonymous S3 listing interface over HTTPS through
curl, with no custom headers.
"""

from __future__ import annotations

import subprocess
import sys
import urllib.parse
import xml.etree.ElementTree as ET

BUCKET = "https://s3.amazonaws.com/openneuro.org/"
PREFIX = "ds005555/"
NS = "{http://s3.amazonaws.com/doc/2006-03-01/}"


def fetch(url: str) -> bytes:
    done = subprocess.run(["curl", "-sS", "--fail", url], check=True, capture_output=True)
    return done.stdout


def main(out_path: str) -> None:
    rows = []
    token = None
    while True:
        query = {"list-type": "2", "prefix": PREFIX, "max-keys": "1000"}
        if token:
            query["continuation-token"] = token
        root = ET.fromstring(fetch(BUCKET + "?" + urllib.parse.urlencode(query)))
        for item in root.findall(f"{NS}Contents"):
            key = item.findtext(f"{NS}Key")
            size = item.findtext(f"{NS}Size")
            etag = (item.findtext(f"{NS}ETag") or "").strip('"')
            rows.append((key[len(PREFIX):], size, etag))
        if root.findtext(f"{NS}IsTruncated") == "true":
            token = root.findtext(f"{NS}NextContinuationToken")
        else:
            break
    with open(out_path, "w", encoding="utf-8") as handle:
        handle.write("key\tsize\tetag\n")
        for key, size, etag in rows:
            handle.write(f"{key}\t{size}\t{etag}\n")
    print(f"{len(rows)} objects listed")


if __name__ == "__main__":
    main(sys.argv[1])
