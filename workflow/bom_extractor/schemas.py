"""Shapes of the data coming back from the model, before it is normalised.

These are deliberately forgiving: numbers may arrive as strings, optional
fields may be missing. Anything that still fails to parse is reported as a
validation error for that entry instead of failing the whole extraction.
"""
from __future__ import annotations

from pydantic import BaseModel, ConfigDict, field_validator


def _clean(value):
    if isinstance(value, str):
        value = value.strip()
        if value.lower() in {"", "null", "none", "n/a", "na", "-", "~"}:
            return None
    return value


class _Base(BaseModel):
    model_config = ConfigDict(extra="ignore", coerce_numbers_to_str=True)

    @field_validator("*", mode="before")
    @classmethod
    def _blank_to_none(cls, value):
        return _clean(value)


class _Rated(_Base):
    confidence: str | None = None
    confidence_note: str | None = None


class RawDrawingDetails(_Base):
    drawing_number: str | None = None
    drawing_name: str | None = None
    revision: str | None = None
    product_name: str | None = None
    product_description: str | None = None
    unit_system: str | None = None


class RawItem(_Rated):
    key: str = ""
    ref: str | None = None
    parent_key: str | None = None
    part_number: str | None = None
    product: str | None = None
    product_description: str | None = None
    item_description: str
    mfg_part_number: str | None = None
    manufacturer: str | None = None
    website: str | None = None
    locations: list[str] = []
    quantity: float | None = None
    uom: str | None = None
    remarks: str | None = None

    @field_validator("locations", mode="before")
    @classmethod
    def _locations(cls, value):
        return [str(v).strip() for v in (value or []) if str(v).strip()]


class RawWire(_Rated):
    wire_number: str
    wire_size: str | None = None
    iso_mm2: float | None = None
    gauge_awg: float | None = None
    diameter_mm: float | None = None
    colour_code: str | None = None
    colour: str | None = None
    wire_type: str | None = None
    shielded: bool = False
    from_connection: str | None = None
    from_cavity: str | None = None
    to_connection: str | None = None
    to_cavity: str | None = None
    length_segments_mm: list[float] = []
    remarks: str | None = None

    @field_validator("shielded", mode="before")
    @classmethod
    def _shielded(cls, value):
        return bool(value) if value is not None else False

    @field_validator("length_segments_mm", mode="before")
    @classmethod
    def _segments(cls, value):
        return value or []
