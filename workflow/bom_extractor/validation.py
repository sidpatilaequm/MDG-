"""Deterministic post-processing of the extracted data.

Nothing in here calls the model. The model reports what it sees (instances,
dimensions); this module builds the item tree, merges repeated components,
counts quantities, sums wire lengths and runs the consistency checks.

Entry points:
    build_result()       raw model output  -> response document
    finalise()           response document -> same document, recalculated
                         (also used after a user edits the BOM in the UI)
    select_for_review()  rows whose confidence is below the threshold
    apply_recheck()      fold a second reading of those rows back in
"""
from __future__ import annotations

import math
import re
from collections import OrderedDict

from pydantic import ValidationError

from .config import settings
from .schemas import RawDrawingDetails, RawItem, RawWire

COUNT_UNITS = {"nos", "no", "no.", "pcs", "pc", "ea", "each", "set", "sets", "qty"}
DEFAULT_UOM = "Nos"

# Common harness colour abbreviations. Used only when the drawing gives a code
# but no colour name. Adjust for the customer's convention if it differs.
COLOUR_CODES = {
    "B": "Black", "BK": "Black", "W": "White", "R": "Red", "G": "Green",
    "Y": "Yellow", "L": "Blue", "BL": "Blue", "BU": "Blue", "BR": "Brown",
    "O": "Orange", "OR": "Orange", "GR": "Grey", "GY": "Grey", "P": "Pink",
    "V": "Violet", "SB": "Sky Blue", "LG": "Light Green", "T": "Tan",
}

# Confidence. Each row carries the level reported at extraction (or
# "confirmed" once a person has checked it). The percentage is derived from
# that level on every run and capped while the row still has a known gap.
CONFIDENCE_SCORES = {"confirmed": 100, "high": 95, "medium": 70, "low": 40}
DEFAULT_LEVEL = "medium"  # rows that arrive without a rating
INCOMPLETE_CAP = 50  # a row missing a quantity, size, length or end point

ITEM_KEYS = (
    "level", "parent_part_number", "part_number", "product", "product_description",
    "item_description", "mfg_part_number", "manufacturer", "website", "quantity",
    "uom", "confidence", "confidence_level", "confidence_note", "children",
)
WIRE_KEYS = (
    "wire_number", "wire_size", "iso_mm2", "gauge_awg", "diameter_mm",
    "colour_code", "colour", "wire_type", "shielded", "length_mm",
    "length_segments_mm", "from_connection", "from_cavity", "to_connection",
    "to_cavity", "remarks", "confidence", "confidence_level", "confidence_note",
)

# Warnings that describe the current state of the data start with one of these
# and are regenerated on every finalise(). Any other warning comes from the
# extraction itself and is carried over unchanged.
STATE_PREFIXES = ("Item ", "Items ", "Wire ", "Wires ")

_SPLICE = re.compile(r"^(JOINT|SPLICE|JT|SP)[\s_\-]*[A-Z0-9]+$", re.I)
_AWG = re.compile(r"(\d+(?:\.\d+)?)\s*AWG|AWG\s*(\d+(?:\.\d+)?)", re.I)
_NUMBER = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*(?:mm2|mm²|sq\.?\s*mm)?\s*$", re.I)


# --------------------------------------------------------------------------
# Raw model output -> response document
# --------------------------------------------------------------------------

def build_result(raw_products: dict, raw_wiring: dict, document_type: str,
                 warnings: list[str] | None = None, truncated: bool = False) -> dict:
    warnings = list(warnings or [])
    errors: list[str] = []

    try:
        details = RawDrawingDetails.model_validate(raw_products.get("drawing_details") or {})
    except ValidationError as exc:
        details = RawDrawingDetails()
        errors.append(f"Drawing details could not be read: {_short(exc)}")

    result = {
        "drawing_details": {
            "drawing_number": details.drawing_number,
            "drawing_name": details.drawing_name,
            "revision": details.revision,
            "product_name": details.product_name or details.drawing_name,
            "product_description": details.product_description,
            "document_type": document_type,
            "unit_system": details.unit_system,
        },
        "bom_structure": "Single-level",
        "items": _build_tree(raw_products.get("items") or [], warnings, errors),
        "wiring": {
            "wire_standard": _text(raw_wiring.get("wire_standard")),
            "wires": _parse_wires(raw_wiring.get("wires") or [], errors),
            "wire_summary": [],
            "connections": [],
        },
        "engineering": {
            "specifications": raw_products.get("specifications") or [],
            "requirements": raw_products.get("requirements") or [],
        },
        "extraction_status": "partial" if truncated else "completed",
        "validation_errors": errors,
        "warnings": warnings,
    }
    return finalise(result)


def _build_tree(raw_items: list, warnings: list[str], errors: list[str]) -> list[dict]:
    nodes: OrderedDict[str, dict] = OrderedDict()
    parents: dict[str, str | None] = {}

    for position, raw in enumerate(raw_items, start=1):
        try:
            item = RawItem.model_validate(raw)
        except ValidationError as exc:
            errors.append(f"BOM entry {position} skipped: {_short(exc)}")
            continue
        key = item.key if item.key not in nodes else f"{item.key}#{position}"
        uom = item.uom or DEFAULT_UOM
        quantity, level, note = _rate_item(item, uom, warnings)
        nodes[key] = {
            "level": 1,
            "parent_part_number": None,
            "part_number": item.part_number,
            "product": item.product,
            "product_description": item.product_description,
            "item_description": item.item_description,
            "mfg_part_number": item.mfg_part_number,
            "manufacturer": item.manufacturer,
            "website": item.website,
            "quantity": quantity,
            "uom": uom,
            "confidence": None,
            "confidence_level": level,
            "confidence_note": note,
            "children": [],
        }
        parents[key] = item.parent_key

    roots = [k for k, p in parents.items() if p is None]
    top = roots[0] if roots else None
    tree: list[dict] = []
    for key, node in nodes.items():
        parent = parents[key]
        if parent is not None and (parent not in nodes or _is_ancestor(key, parent, parents)):
            warnings.append(
                f"'{_label(node)}' referred to an unknown parent and was placed under the top-level item."
            )
            parent = top if top != key else None
            parents[key] = parent
        if parent is None:
            tree.append(node)
        else:
            nodes[parent]["children"].append(node)
    return tree


def _is_ancestor(key: str, parent: str, parents: dict) -> bool:
    """True if attaching key under parent would create a loop."""
    seen = set()
    while parent is not None and parent not in seen:
        if parent == key:
            return True
        seen.add(parent)
        parent = parents.get(parent)
    return False


def _rate_item(item: RawItem, uom: str, warnings: list[str]):
    """Quantity plus the confidence level and note for one raw item. A
    quantity that had to be reconciled or assumed lowers the level."""
    level, note = _level(item.confidence), item.confidence_note
    quantity, doubt = _resolve_quantity(item, uom, warnings)
    if doubt:
        level = _lower(level, doubt[0])
        note = _join(note, doubt[1])
    return quantity, level, note


def _resolve_quantity(item: RawItem, uom: str, warnings: list[str]):
    """Counted items take their quantity from the listed instances. Returns
    the quantity and, when it is doubtful, a (level, reason) pair."""
    label = item.part_number or item.mfg_part_number or item.item_description
    counted = uom.lower() in COUNT_UNITS
    if counted and item.locations:
        count = len(item.locations)
        if item.quantity is not None and item.quantity != count:
            warnings.append(
                f"Quantity for '{label}' was given as {_num(item.quantity)} but {count} "
                f"instance(s) were listed; {count} was used."
            )
            return count, ("medium", f"Stated quantity {_num(item.quantity)} did not match {count} listed instances.")
        return count, None
    if item.quantity is not None:
        return _num(item.quantity), None
    if counted:
        warnings.append(f"Quantity for '{label}' was not stated; 1 was assumed.")
        return 1, ("low", "Quantity not stated; 1 assumed.")
    return None, None


def _parse_wires(raw_wires: list, errors: list[str]) -> list[dict]:
    wires = []
    for position, raw in enumerate(raw_wires, start=1):
        try:
            wire = RawWire.model_validate(raw)
        except ValidationError as exc:
            errors.append(f"Wire entry {position} skipped: {_short(exc)}")
            continue
        data = wire.model_dump()
        data["confidence_level"] = _level(data.pop("confidence"))
        data["length_mm"] = None
        wires.append(data)
    return wires


# --------------------------------------------------------------------------
# Response document -> recalculated response document
# --------------------------------------------------------------------------

def finalise(result: dict) -> dict:
    """Recalculate everything derived and rerun the checks. Safe to call
    repeatedly; call it after any manual edit."""
    errors = [e for e in result.get("validation_errors") or [] if "skipped" in e or "could not be read" in e]
    warnings = [w for w in result.get("warnings") or [] if not w.startswith(STATE_PREFIXES)]

    items = [_normalise_item(i) for i in result.get("items") or []]
    items = _merge_siblings(items, warnings)
    _walk(items, level=1, parent_part_number=None, errors=errors, warnings=warnings)

    wiring = result.get("wiring") or {}
    standard = _text(wiring.get("wire_standard"))
    wires = [_normalise_wire(w, standard) for w in wiring.get("wires") or []]
    _separate_repeated_names(wires, warnings)
    _check_wires(wires, errors, warnings)

    status = result.get("extraction_status") or "completed"
    if status != "failed":
        status = "partial" if status == "partial" or errors else "completed"

    return {
        "drawing_details": result.get("drawing_details") or {},
        "bom_structure": "Multi-level" if any(i["children"] for i in items) else "Single-level",
        "items": items,
        "wiring": {
            "wire_standard": standard,
            "wires": wires,
            "wire_summary": summarise_wires(wires),
            "connections": list_connections(wires),
            "pin_to_pin": pin_to_pin(wires),
        },
        "engineering": _normalise_engineering(result.get("engineering")),
        "source_file": _source_file(result.get("source_file")),
        "confidence": _confidence_summary(items, wires),
        "extraction_status": status,
        "validation_errors": _unique(errors),
        "warnings": _unique(warnings),
    }


# ---- items ---------------------------------------------------------------

def _normalise_item(item: dict) -> dict:
    out = {key: _text(item.get(key)) for key in ITEM_KEYS
           if key not in ("level", "quantity", "children", "confidence")}
    out["confidence_level"] = _level(out["confidence_level"])
    out["confidence"] = None
    out["uom"] = out["uom"] or DEFAULT_UOM
    out["quantity"] = _to_number(item.get("quantity"))
    out["children"] = [_normalise_item(c) for c in item.get("children") or []]
    out["level"] = 1
    return {key: out[key] for key in ITEM_KEYS}


def _identity(item: dict):
    """Two siblings with the same identity are the same component."""
    for key in ("part_number", "mfg_part_number"):
        if item[key]:
            return key, _squash(item[key])
    return "description", _squash(item["item_description"] or "")


def _merge_siblings(items: list[dict], warnings: list[str]) -> list[dict]:
    merged: OrderedDict = OrderedDict()
    for item in items:
        identity = _identity(item)
        if identity[1] == "" or identity not in merged:
            merged[identity if identity[1] else id(item)] = item
            continue
        kept = merged[identity]
        if (kept["uom"] or "").lower() != (item["uom"] or "").lower():
            merged[id(item)] = item  # same part in different units: keep both lines
            continue
        if kept["quantity"] is not None and item["quantity"] is not None:
            kept["quantity"] = _num(kept["quantity"] + item["quantity"])
        else:
            kept["quantity"] = kept["quantity"] if item["quantity"] is None else item["quantity"]
        for key in ("part_number", "product", "product_description", "mfg_part_number", "manufacturer", "website"):
            kept[key] = kept[key] or item[key]
        kept["confidence_level"] = _lower(kept["confidence_level"], item["confidence_level"])
        if item["confidence_note"] and item["confidence_note"] not in (kept["confidence_note"] or ""):
            kept["confidence_note"] = _join(kept["confidence_note"], item["confidence_note"])
        kept["children"].extend(item["children"])
        warnings.append(f"Merged repeated entries for '{_label(kept)}'; quantities were added.")
    out = list(merged.values())
    for item in out:
        item["children"] = _merge_siblings(item["children"], warnings)
    return out


def _walk(items, level, parent_part_number, errors, warnings):
    for item in items:
        item["level"] = level
        item["parent_part_number"] = parent_part_number
        label = _label(item)
        if not item["item_description"]:
            errors.append(f"Item '{label}' has no description.")
        if item["quantity"] is None:
            warnings.append(f"Item '{label}' has no quantity; it is not sized on the drawing.")
        elif item["quantity"] <= 0:
            errors.append(f"Item '{label}' has an invalid quantity ({item['quantity']}).")
        elif item["uom"].lower() in COUNT_UNITS and item["quantity"] != int(item["quantity"]):
            warnings.append(f"Item '{label}' is counted in {item['uom']} but has a fractional quantity.")
        incomplete = not item["item_description"] or item["quantity"] is None or item["quantity"] <= 0
        item["confidence"] = _score(item["confidence_level"], incomplete)
        _walk(item["children"], level + 1, item["part_number"], errors, warnings)


# ---- wires ---------------------------------------------------------------

def _normalise_wire(wire: dict, standard: str | None) -> dict:
    out = {key: wire.get(key) for key in WIRE_KEYS}
    for key in ("wire_number", "wire_size", "colour_code", "colour", "wire_type",
                "from_connection", "from_cavity", "to_connection", "to_cavity", "remarks",
                "confidence_level", "confidence_note"):
        out[key] = _text(out[key])
    out["confidence_level"] = _level(out["confidence_level"])
    out["shielded"] = bool(out["shielded"])
    out["wire_type"] = out["wire_type"] or standard
    out["diameter_mm"] = _to_number(out["diameter_mm"])

    iso, awg = _to_number(out["iso_mm2"]), _to_number(out["gauge_awg"])
    if iso is None and awg is None and out["wire_size"]:
        gauge = _AWG.search(out["wire_size"])
        plain = _NUMBER.match(out["wire_size"])
        if gauge:
            awg = float(gauge.group(1) or gauge.group(2))
        elif plain:
            iso = float(plain.group(1))
    if iso is not None and awg is None:
        awg = mm2_to_awg(iso)
    elif awg is not None and iso is None:
        iso = awg_to_mm2(awg)
    out["iso_mm2"], out["gauge_awg"] = _num(iso), _num(awg)
    if not out["wire_size"] and iso is not None:
        out["wire_size"] = str(_num(iso))

    if out["colour_code"] and not out["colour"]:
        out["colour"] = colour_name(out["colour_code"])

    segments = [s for s in (_to_number(v) for v in out["length_segments_mm"] or []) if s is not None]
    out["length_segments_mm"] = [_num(s) for s in segments]
    # Segments are the source of truth when present; otherwise keep a length
    # that was typed in by hand.
    out["length_mm"] = _num(sum(segments)) if segments else _to_number(out["length_mm"])

    incomplete = (out["iso_mm2"] is None or out["length_mm"] is None
                  or not (out["from_connection"] and out["to_connection"]))
    out["confidence"] = _score(out["confidence_level"], incomplete)
    return out


def _check_wires(wires, errors, warnings):
    seen: dict[str, int] = {}
    for wire in wires:
        number = wire["wire_number"] or ""
        seen[number.upper()] = seen.get(number.upper(), 0) + 1
        if not number:
            errors.append("Wire without a wire number.")
        if wire["length_mm"] is not None and wire["length_mm"] <= 0:
            errors.append(f"Wire {number} has an invalid length ({wire['length_mm']}).")
        if any(s <= 0 for s in wire["length_segments_mm"]):
            errors.append(f"Wire {number} has a zero or negative length segment.")
        if (wire["from_connection"] and wire["to_connection"]
                and _squash(wire["from_connection"]) == _squash(wire["to_connection"])
                and wire["from_cavity"] == wire["to_cavity"]):
            warnings.append(f"Wire {number} starts and ends at the same point.")
    for number, count in seen.items():
        if number and count > 1:
            errors.append(f"Wire number {number} appears {count} times.")
    _warn_missing(wires, warnings, lambda w: w["iso_mm2"] is None, "no size")
    _warn_missing(wires, warnings, lambda w: w["length_mm"] is None, "no length; totals exclude them")
    _warn_missing(wires, warnings,
                  lambda w: not (w["from_connection"] and w["to_connection"]), "a missing end connection")


def _warn_missing(wires, warnings, test, what):
    numbers = [w["wire_number"] or "?" for w in wires if test(w)]
    if numbers:
        warnings.append(f"Wires with {what}: {', '.join(numbers)}.")


def _separate_repeated_names(wires: list[dict], warnings: list[str]) -> None:
    """Drawings without wire numbers are keyed by signal or ferrule name, and
    the same name can sit on two pins. When the rows are different wires, the
    pin number is added to the name. Identical rows are left alone and are
    reported as duplicates by the checks."""
    groups: dict[str, list[dict]] = {}
    for wire in wires:
        if wire["wire_number"]:
            groups.setdefault(wire["wire_number"].upper(), []).append(wire)
    taken = set(groups)
    for group in groups.values():
        ends = {(w["from_connection"], w["from_cavity"], w["to_connection"], w["to_cavity"]) for w in group}
        if len(group) < 2 or len(ends) < len(group):
            continue
        name = group[0]["wire_number"]
        for position, wire in enumerate(group, start=1):
            pin = wire["from_cavity"] or wire["to_cavity"]
            label = f"{name} (pin {pin})" if pin else f"{name} #{position}"
            if label.upper() in taken:
                label = f"{name} #{position}"
            taken.add(label.upper())
            wire["wire_number"] = label
        warnings.append(f"The name '{name}' is used by {len(group)} wires; the pin number was added to tell them apart.")


def pin_to_pin(wires: list[dict]) -> list[dict]:
    """One row per wire in the order of the drawing: which pin connects to
    which pin, with the signal it carries."""
    return [{
        "from_connector": wire["from_connection"],
        "from_pin": wire["from_cavity"],
        "to_connector": wire["to_connection"],
        "to_pin": wire["to_cavity"],
        "signal_name": wire["wire_number"],
        "wire_size": wire["wire_size"],
        "colour": wire["colour"] or wire["colour_code"],
        "length_mm": wire["length_mm"],
    } for wire in wires]


def _source_file(source) -> dict | None:
    """Reference to the stored original document, if the upload was kept."""
    if not isinstance(source, dict) or not source.get("id"):
        return None
    return {"id": str(source["id"]), "filename": _text(source.get("filename")),
            "size_bytes": source.get("size_bytes")}


def _normalise_engineering(engineering) -> dict:
    engineering = engineering or {}
    specifications = []
    for spec in engineering.get("specifications") or []:
        if isinstance(spec, dict) and _text(spec.get("name")):
            specifications.append({"name": _text(spec.get("name")), "value": _text(spec.get("value"))})
    requirements = [_text(r) for r in engineering.get("requirements") or [] if _text(r)]
    return {"specifications": specifications, "requirements": requirements}


def summarise_wires(wires: list[dict]) -> list[dict]:
    """Total length per wire type: same size, colour, shielding and spec."""
    groups: OrderedDict = OrderedDict()
    for wire in wires:
        key = (wire["iso_mm2"], (wire["colour_code"] or "").upper(), wire["shielded"], wire["wire_type"])
        group = groups.setdefault(key, {
            "wire_type": wire["wire_type"],
            "iso_mm2": wire["iso_mm2"],
            "gauge_awg": wire["gauge_awg"],
            "colour_code": wire["colour_code"],
            "colour": wire["colour"],
            "shielded": wire["shielded"],
            "wire_numbers": [],
            "wire_count": 0,
            "total_length_mm": 0,
            "total_length_m": 0,
            "uom": "MTR",
        })
        group["wire_numbers"].append(wire["wire_number"])
        group["wire_count"] += 1
        group["total_length_mm"] += wire["length_mm"] or 0
    for group in groups.values():
        group["total_length_mm"] = _num(group["total_length_mm"])
        group["total_length_m"] = round(group["total_length_mm"] / 1000, 3)
    return sorted(groups.values(), key=lambda g: (-(g["iso_mm2"] or 0), g["colour_code"] or "", g["shielded"]))


def list_connections(wires: list[dict]) -> list[dict]:
    """Which wires land on each connector, device or joint."""
    points: OrderedDict = OrderedDict()
    for wire in wires:
        for end in ("from", "to"):
            name = wire[f"{end}_connection"]
            if not name:
                continue
            point = points.setdefault(_squash(name), {
                "name": name,
                "type": "splice" if _SPLICE.match(name.strip()) else "termination",
                "wire_count": 0,
                "wires": [],
            })
            point["wires"].append({"wire_number": wire["wire_number"], "cavity": wire[f"{end}_cavity"]})
            point["wire_count"] += 1
    return list(points.values())


# ---- confidence and recheck ------------------------------------------------

def _level(value) -> str:
    value = str(value or "").strip().lower()
    return value if value in CONFIDENCE_SCORES else DEFAULT_LEVEL


def _lower(a: str, b: str) -> str:
    return a if CONFIDENCE_SCORES[a] <= CONFIDENCE_SCORES[b] else b


def _score(level: str, incomplete: bool) -> int:
    score = CONFIDENCE_SCORES[level]
    return min(score, INCOMPLETE_CAP) if incomplete else score


def _join(*parts) -> str | None:
    return " ".join(p for p in parts if p) or None


def _flat(items: list[dict], prefix: str = ""):
    """Yield (ref, item) for every item; ref is its position, e.g. "0.3"."""
    for index, item in enumerate(items):
        ref = f"{prefix}{index}"
        yield ref, item
        yield from _flat(item["children"], f"{ref}.")


def _confidence_summary(items: list[dict], wires: list[dict]) -> dict:
    product_scores = [item["confidence"] for _, item in _flat(items)]
    wire_scores = [wire["confidence"] for wire in wires]
    every = product_scores + wire_scores
    mean = lambda scores: round(sum(scores) / len(scores)) if scores else None
    return {
        "overall": mean(every),
        "products": mean(product_scores),
        "wiring": mean(wire_scores),
        "review_threshold": settings.review_threshold,
        "needs_review": sum(score < settings.review_threshold for score in every),
        "total_rows": len(every),
    }


def select_for_review(result: dict) -> dict:
    """Rows below the review threshold, by identity only. Earlier values are
    left out on purpose so the second reading is not led by the first."""
    threshold = settings.review_threshold
    return {
        "items": [
            {"ref": ref, "item_description": item["item_description"], "product": item["product"],
             "part_number": item["part_number"], "mfg_part_number": item["mfg_part_number"]}
            for ref, item in _flat(result["items"]) if item["confidence"] < threshold
        ],
        "wires": [
            {"wire_number": wire["wire_number"]}
            for wire in result["wiring"]["wires"] if wire["confidence"] < threshold and wire["wire_number"]
        ],
    }


ITEM_COMPARE = ("part_number", "mfg_part_number", "quantity", "uom")
WIRE_COMPARE = ("iso_mm2", "colour_code", "shielded", "length_mm",
                "from_connection", "from_cavity", "to_connection", "to_cavity")


def apply_recheck(result: dict, second: dict) -> dict:
    """Compare a second reading with the current rows.

    Same values on both readings: the row takes the second reading's level,
    since two independent reads agree. Different values: the row is updated to
    the second reading, held at "medium" at best and the change is noted, so a
    person still looks at it.
    """
    result = finalise(result)
    warnings = result["warnings"]
    standard = result["wiring"]["wire_standard"]
    requested = select_for_review(result)

    items = dict(_flat(result["items"]))
    wanted = {entry["ref"] for entry in requested["items"]}
    for raw in second.get("items") or []:
        try:
            new = RawItem.model_validate(raw)
        except ValidationError:
            continue
        item = items.get(new.ref or "")
        if item is None or new.ref not in wanted:
            continue
        uom = new.uom or item["uom"]
        if new.locations or new.quantity is not None:
            quantity, level, note = _rate_item(new, uom, [])
        else:  # the second reading could not size it either: leave the quantity alone
            quantity, level, note = None, _level(new.confidence), new.confidence_note
        candidate = {"part_number": new.part_number, "mfg_part_number": new.mfg_part_number,
                     "quantity": quantity, "uom": uom}
        _settle(item, candidate, ITEM_COMPARE, level, note, _label(item), warnings)

    wires = {(w["wire_number"] or "").upper(): w for w in result["wiring"]["wires"]}
    wanted = {entry["wire_number"].upper() for entry in requested["wires"]}
    for raw in second.get("wires") or []:
        try:
            new = RawWire.model_validate(raw)
        except ValidationError:
            continue
        wire = wires.get(new.wire_number.upper())
        if wire is None or new.wire_number.upper() not in wanted:
            continue
        data = new.model_dump()
        level = _level(data.pop("confidence"))
        candidate = _normalise_wire({**data, "length_mm": None}, standard)
        changed = _settle(wire, candidate, WIRE_COMPARE, level, new.confidence_note,
                          f"wire {wire['wire_number']}", warnings)
        if changed:
            for key in ("wire_size", "gauge_awg", "colour", "length_segments_mm"):
                wire[key] = candidate[key]
            wire["remarks"] = candidate["remarks"] or wire["remarks"]

    return finalise(result)


def _settle(row: dict, candidate: dict, keys, level: str, note, label: str, warnings: list[str]) -> bool:
    """Apply one rechecked row. Returns True if any value changed."""
    changes = []
    for key in keys:
        old, new = row[key], candidate[key]
        if new is None or _same(old, new):
            continue  # an empty second reading never erases a value
        changes.append(f"{key.replace('_', ' ')} {old if old is not None else 'blank'} -> {new}")
        row[key] = new
    if changes:
        row["confidence_level"] = _lower(level, "medium")
        row["confidence_note"] = _join(f"Changed on recheck: {'; '.join(changes)}.", note)
        warnings.append(f"Recheck changed {label}: {'; '.join(changes)}.")
    else:
        row["confidence_level"] = level
        row["confidence_note"] = _join("Same result on recheck.", note if level != "high" else None)
    return bool(changes)


def _same(a, b) -> bool:
    if isinstance(a, str) and isinstance(b, str):
        return _squash(a) == _squash(b)
    return a == b


# ---- conversions ---------------------------------------------------------

def mm2_to_awg(area_mm2: float) -> int | None:
    """Nearest AWG size for a metric cross-section."""
    if not area_mm2 or area_mm2 <= 0:
        return None
    gauge = round(36 - 39 * math.log(area_mm2 / 0.012668, 92) / 2)
    return gauge if gauge >= 0 else None


def awg_to_mm2(gauge: float) -> float:
    return round(0.012668 * 92 ** ((36 - gauge) / 19.5), 2)


def colour_name(code: str) -> str | None:
    """Colour in words for a code such as "BR/B". A colour already written out
    ("RED") is returned in title case."""
    names = {name.upper(): name for name in COLOUR_CODES.values()}
    parts = [COLOUR_CODES.get(p.strip().upper()) or names.get(p.strip().upper())
             for p in re.split(r"[/\-]", code)]
    return "/".join(parts) if parts and all(parts) else None


# ---- small helpers -------------------------------------------------------

def _text(value):
    if value is None:
        return None
    value = str(value).strip()
    return value or None


def _to_number(value):
    if value is None or value == "" or isinstance(value, bool):
        return None
    try:
        return _num(float(value))
    except (TypeError, ValueError):
        return None


def _num(value):
    """2.0 -> 2, 0.350000001 -> 0.35"""
    if value is None:
        return None
    value = round(float(value), 4)
    return int(value) if value == int(value) else value


def _squash(value: str) -> str:
    """Comparison key: case, spacing and punctuation are ignored, but polarity
    is kept, so "BATT +VE" and "BATT -VE" stay different."""
    value = value.upper().replace("+", "POS")
    value = re.sub(r"\(-\)|-(?=VE\b)|(?<=\w)-$", "NEG", value)
    return re.sub(r"[^A-Z0-9]", "", value)


def _label(item: dict) -> str:
    return item.get("part_number") or item.get("mfg_part_number") or item.get("item_description") or "unnamed"


def _unique(values: list[str]) -> list[str]:
    return list(OrderedDict.fromkeys(values))


def _short(exc: ValidationError) -> str:
    first = exc.errors()[0]
    return f"{'.'.join(str(p) for p in first['loc'])}: {first['msg']}"
