"""Turn an uploaded PDF or image into text and page images.

Every page gets one overview image. Pages that look like dense drawings also
get a grid of high-resolution tiles, because small callouts and table text are
unreadable once a full A3/A1 sheet is squeezed into a single image.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from pathlib import Path

import pymupdf

from .config import settings

IMAGE_TYPES = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp", ".webp"}
SUPPORTED_TYPES = {".pdf"} | IMAGE_TYPES
MAX_GRID = 4  # never more than 4 x 4 tiles per page


class UnsupportedFile(ValueError):
    pass


@dataclass
class Tile:
    row: int
    col: int
    rows: int
    cols: int
    png: bytes

    @property
    def label(self) -> str:
        return f"row {self.row + 1} of {self.rows}, column {self.col + 1} of {self.cols}"


@dataclass
class Page:
    number: int
    text: str
    overview_png: bytes
    is_complex: bool
    tiles: list[Tile] = field(default_factory=list)


@dataclass
class Document:
    filename: str
    document_type: str
    pages: list[Page]
    total_pages: int

    @property
    def is_complex(self) -> bool:
        return any(p.is_complex for p in self.pages)

    @property
    def truncated(self) -> bool:
        return self.total_pages > len(self.pages)


def load_document(data: bytes, filename: str, detail: str = "auto") -> Document:
    """detail: "auto" tiles only complex pages, "high" tiles every page,
    "standard" never tiles."""
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_TYPES:
        raise UnsupportedFile(
            f"'{ext or filename}' is not supported. Upload a PDF or an image "
            f"({', '.join(sorted(IMAGE_TYPES))}). Export DWG/DXF files to PDF first."
        )
    try:
        doc = pymupdf.open(stream=data, filetype=ext.lstrip("."))
        if ext in IMAGE_TYPES:
            doc = pymupdf.open("pdf", doc.convert_to_pdf())
    except Exception as exc:  # pymupdf raises several unrelated types
        raise UnsupportedFile(f"Could not open '{filename}': {exc}") from exc

    pages = []
    for index in range(min(doc.page_count, settings.max_pages)):
        page = doc[index]
        is_complex = _is_complex(page)
        tiles = []
        if detail == "high" or (detail == "auto" and is_complex):
            tiles = _render_tiles(page)
        pages.append(
            Page(
                number=index + 1,
                text=page.get_text("text").strip(),
                overview_png=_render_overview(page),
                is_complex=is_complex,
                tiles=tiles,
            )
        )
    return Document(
        filename=filename,
        document_type="CAD/PDF" if ext == ".pdf" else "Image",
        pages=pages,
        total_pages=doc.page_count,
    )


def _is_complex(page: pymupdf.Page) -> bool:
    """Dense vector drawings and scans need the tiled, high-detail path."""
    text_chars = len(page.get_text("text").strip())
    has_images = bool(page.get_images())
    if has_images and text_chars < 200:  # scanned sheet, no text layer
        return True
    if not has_images and text_chars == 0:
        return True
    return len(page.get_cdrawings()) >= settings.complex_drawing_count


def _render_overview(page: pymupdf.Page) -> bytes:
    zoom = settings.overview_px / max(page.rect.width, page.rect.height)
    return page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).tobytes("png")


def _render_tiles(page: pymupdf.Page) -> list[Tile]:
    zoom = settings.detail_dpi / 72
    rect = page.rect
    cols = math.ceil(rect.width * zoom / settings.tile_px)
    rows = math.ceil(rect.height * zoom / settings.tile_px)
    if max(cols, rows) > MAX_GRID:  # very large sheet: lower the zoom instead
        zoom *= MAX_GRID / max(cols, rows)
        cols, rows = min(cols, MAX_GRID), min(rows, MAX_GRID)
    if cols == 1 and rows == 1:
        return []

    tile_w, tile_h = rect.width / cols, rect.height / rows
    overlap_x, overlap_y = tile_w * 0.08, tile_h * 0.08
    matrix = pymupdf.Matrix(zoom, zoom)
    tiles = []
    for r in range(rows):
        for c in range(cols):
            clip = pymupdf.Rect(
                rect.x0 + c * tile_w - overlap_x,
                rect.y0 + r * tile_h - overlap_y,
                rect.x0 + (c + 1) * tile_w + overlap_x,
                rect.y0 + (r + 1) * tile_h + overlap_y,
            ) & rect
            png = page.get_pixmap(matrix=matrix, clip=clip, alpha=False).tobytes("png")
            tiles.append(Tile(row=r, col=c, rows=rows, cols=cols, png=png))
    return tiles
