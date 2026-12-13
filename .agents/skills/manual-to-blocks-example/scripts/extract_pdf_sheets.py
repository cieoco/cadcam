#!/usr/bin/env python3
"""Extract embedded JPEG step images from a build-manual PDF and tile them into 4x3 contact sheets.

Zero external PDF dependencies (uses Python stdlib + Pillow only).
Usage:
    python extract_pdf_sheets.py <manual.pdf> <output_dir> [--min-w 400] [--min-h 300]
"""
import argparse
import os
import re
from PIL import Image, ImageDraw


def main() -> None:
    parser = argparse.ArgumentParser(description="Extract JPEG images and contact sheets from a PDF.")
    parser.add_argument("pdf", help="Path to source PDF file")
    parser.add_argument("out_dir", help="Output directory for extracted JPEGs and sheet_XX.jpg collages")
    parser.add_argument("--min-bytes", type=int, default=15000, help="Skip JPEG streams smaller than this")
    parser.add_argument("--min-w", type=int, default=400, help="Minimum width to include in contact sheets")
    parser.add_argument("--min-h", type=int, default=300, help="Minimum height to include in contact sheets")
    args = parser.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    with open(args.pdf, "rb") as f:
        data = f.read()

    if b'%PDF-' not in data[:1024]:
        parser.error('Not a PDF. Check for a sign-in or error page.')
    pages_approx = len(re.findall(rb"/Type\s*/Page\b", data))
    count = 0
    big = []

    for m in re.finditer(rb"stream\r?\n", data):
        head = data[max(0, m.start() - 400):m.start()]
        if b"/DCTDecode" not in head:
            continue
        start = m.end()
        end = data.find(b"endstream", start)
        if end <= start:
            continue
        chunk = data[start:end].rstrip(b"\r\n")
        if len(chunk) < args.min_bytes or not chunk.startswith(b"\xff\xd8"):
            continue
        count += 1
        fp = os.path.join(args.out_dir, f"img_{count:03d}.jpg")
        with open(fp, "wb") as out_f:
            out_f.write(chunk)
        try:
            with Image.open(fp) as im:
                w, h = im.size
            if w >= args.min_w and h >= args.min_h:
                big.append((fp, w, h))
        except Exception:
            pass

    cw, ch = 400, 300
    sheets = []
    for si in range(0, len(big), 12):
        batch = big[si:si + 12]
        sheet = Image.new("RGB", (cw * 4, ch * 3), (240, 240, 240))
        draw = ImageDraw.Draw(sheet)
        for idx, (fp, w, h) in enumerate(batch):
            r, c = divmod(idx, 4)
            with Image.open(fp) as im:
                rgb = im.convert("RGB")
                rgb.thumbnail((cw - 4, ch - 20))
                sheet.paste(rgb, (c * cw + 2, r * ch + 18))
            draw.text((c * cw + 4, r * ch + 2), f"{os.path.basename(fp)} ({w}x{h})", fill=(0, 0, 0))
        out_sheet = os.path.join(args.out_dir, f"sheet_{si // 12:02d}.jpg")
        sheet.save(out_sheet, quality=85)
        sheets.append(out_sheet)

    print(f"pdf_bytes={len(data)} pages_approx={pages_approx} extracted_jpegs={count} sheet_images={len(big)} sheets={len(sheets)}")
    if not sheets:
        parser.error('No matching JPEG images. Render actual PDF pages for vector or JPX manuals.')
    for s in sheets:
        print(f"  {s}")


if __name__ == "__main__":
    main()
