"""Bill of Materials extraction & review API powered by bom-extractor."""
from __future__ import annotations

import json
import re
from pathlib import Path

from fastapi import Body, FastAPI, File, Form, HTTPException, Query, UploadFile, APIRouter
from fastapi.responses import Response

from bom_extractor import excel, validation
from bom_extractor.config import settings
from bom_extractor.extractor import ExtractionError
from bom_extractor.preprocess import UnsupportedFile
from bom_extractor.service import extract_bom, recheck_bom

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

router = APIRouter(prefix="/api/bom", tags=["Bill of Materials"])


async def _read_upload(file: UploadFile) -> bytes:
    data = await file.read()
    if not data:
        raise HTTPException(400, "The uploaded file is empty.")
    if len(data) > settings.max_upload_mb * 1024 * 1024:
        raise HTTPException(413, f"File is larger than {settings.max_upload_mb} MB.")
    return data


def _safe_name(name: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]+", "_", name).strip("._") or "bom"


def _bom_path(name: str) -> Path:
    return settings.data_dir / f"{_safe_name(name)}.json"


@router.post("/extract")
async def extract(
    file: UploadFile = File(...),
    mode: str = Query("auto", pattern="^(auto|standard|high)$"),
):
    data = await _read_upload(file)
    try:
        return await extract_bom(data, file.filename or "upload.pdf", mode=mode)
    except UnsupportedFile as exc:
        raise HTTPException(415, str(exc))
    except ExtractionError as exc:
        raise HTTPException(502, str(exc))


@router.post("/recheck")
async def recheck(file: UploadFile = File(...), bom: str = Form(...)):
    """Needs the original document again together with the current BOM."""
    data = await _read_upload(file)
    try:
        result = json.loads(bom)
    except json.JSONDecodeError:
        raise HTTPException(400, "The bom field is not valid JSON.")
    try:
        return await recheck_bom(data, file.filename or "upload.pdf", result)
    except UnsupportedFile as exc:
        raise HTTPException(415, str(exc))
    except ExtractionError as exc:
        raise HTTPException(502, str(exc))


@router.post("/validate")
def validate(result: dict = Body(...)):
    return validation.finalise(result)


@router.post("/export")
def export(result: dict = Body(...)):
    result = validation.finalise(result)
    name = _safe_name((result.get("drawing_details") or {}).get("drawing_number") or "bom")
    return Response(
        excel.build_workbook(result),
        media_type=XLSX,
        headers={"Content-Disposition": f'attachment; filename="{name}_BOM.xlsx"'},
    )


@router.put("/boms/{name}")
def save_bom(name: str, result: dict = Body(...)):
    result = validation.finalise(result)
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    _bom_path(name).write_text(json.dumps(result, indent=2), encoding="utf-8")
    return result


@router.get("/boms")
def list_boms():
    if not settings.data_dir.exists():
        return []
    return sorted(p.stem for p in settings.data_dir.glob("*.json"))


@router.get("/boms/{name}")
def load_bom(name: str):
    path = _bom_path(name)
    if not path.exists():
        raise HTTPException(404, "No saved BOM with that name.")
    return json.loads(path.read_text(encoding="utf-8"))
