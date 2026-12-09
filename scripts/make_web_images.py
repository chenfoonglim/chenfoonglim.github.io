"""Make web-sized copies of every image in images/.

The originals in images/ are large PNGs (the whole folder is ~55 MB), which is
far more than a browser needs. This script writes smaller WebP copies next to
them, in images/web/, and never changes or deletes the originals.

For every image it writes two sizes:
    images/web/<same path>-800.webp     used for cards, thumbnails, the hero photo
    images/web/<same path>-1800.webp    used in the full-screen lightbox
An image that is already narrower than a size is not enlarged.

Run it from the repo root after adding or replacing images:
    python3 scripts/make_web_images.py

Needs Pillow (pip install pillow). build.py does NOT need Pillow: if a web copy
is missing it falls back to the original image and prints a warning.
"""

from pathlib import Path

from PIL import Image

REPO_ROOT = Path(__file__).resolve().parent.parent
IMAGES_FOLDER = REPO_ROOT / "images"
OUTPUT_FOLDER = IMAGES_FOLDER / "web"
WIDTHS = [800, 1800]
WEBP_QUALITY = 82
SOURCE_EXTENSIONS = [".png", ".jpg", ".jpeg"]


def find_source_images():
    """Every original image in images/, skipping the generated web/ folder."""
    sources = []
    for path in sorted(IMAGES_FOLDER.rglob("*")):
        if not path.is_file():
            continue
        if OUTPUT_FOLDER in path.parents:
            continue
        if path.suffix.lower() in SOURCE_EXTENSIONS:
            sources.append(path)
    return sources


def web_copy_path(source, width):
    """images/stars/login.png + 800 -> images/web/stars/login-800.webp"""
    relative = source.relative_to(IMAGES_FOLDER)
    file_name = relative.stem + "-" + str(width) + ".webp"
    return OUTPUT_FOLDER / relative.parent / file_name


def make_copy(source, width):
    destination = web_copy_path(source, width)

    # Skip work that is already done, unless the original changed since.
    if destination.exists() and destination.stat().st_mtime >= source.stat().st_mtime:
        return "skipped"

    destination.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(source) as image:
        if image.width > width:
            new_height = round(image.height * width / image.width)
            image = image.resize((width, new_height), Image.LANCZOS)
        image.save(destination, "WEBP", quality=WEBP_QUALITY, method=6)
    return "written"


def folder_size_in_mb(paths):
    total_bytes = 0
    for path in paths:
        total_bytes += path.stat().st_size
    return total_bytes / 1_000_000


def main():
    sources = find_source_images()
    written = 0
    skipped = 0
    for source in sources:
        for width in WIDTHS:
            result = make_copy(source, width)
            if result == "written":
                written += 1
            else:
                skipped += 1

    copies = [web_copy_path(source, width) for source in sources for width in WIDTHS]
    print(f"{len(sources)} original images, {written} web copies written, {skipped} already up to date.")
    print(f"Originals: {folder_size_in_mb(sources):.1f} MB")
    print(f"800px copies: {folder_size_in_mb([c for c in copies if c.name.endswith('-800.webp')]):.1f} MB")
    print(f"1800px copies: {folder_size_in_mb([c for c in copies if c.name.endswith('-1800.webp')]):.1f} MB")


if __name__ == "__main__":
    main()
