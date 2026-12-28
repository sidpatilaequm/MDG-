"""The extraction pipeline end to end: file bytes in, response document out."""
from __future__ import annotations

from . import extractor, preprocess, validation


async def extract_bom(data: bytes, filename: str, mode: str = "auto", client=None) -> dict:
    """mode: "auto" picks the detail level per document, "standard" uses the
    default model on page overviews only, "high" always uses tiles and the
    stronger model."""
    document = preprocess.load_document(data, filename, detail=mode)
    raw = await extractor.extract(document, mode=mode, client=client)
    return validation.build_result(
        raw.products,
        raw.wiring,
        document_type=document.document_type,
        warnings=raw.warnings,
        truncated=raw.truncated,
    )


async def recheck_bom(data: bytes, filename: str, result: dict, client=None) -> dict:
    """Read the flagged rows of an existing result a second time and fold the
    outcome back in. Rows that come back the same gain confidence; rows that
    come back different are updated and stay flagged."""
    result = validation.finalise(result)
    entries = validation.select_for_review(result)
    if not entries["items"] and not entries["wires"]:
        return result
    document = preprocess.load_document(data, filename, detail="high")
    second = await extractor.recheck(document, entries, client=client)
    return validation.apply_recheck(result, second)
