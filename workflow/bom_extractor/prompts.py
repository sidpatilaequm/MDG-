"""Prompts and tool schemas for the two extraction passes.

Products and wiring are extracted in separate requests. Each request forces a
single tool call, so the reply is always JSON matching the schema below.
"""

SYSTEM = """You read engineering drawings, wiring harness drawings and technical \
documents and transcribe what is on them into structured data.

Rules:
- Record only what the document shows. If a value is not printed, use null. \
Never guess part numbers, manufacturers or websites.
- Copy identifiers exactly as printed, including dashes, slashes and brackets.
- You receive the extracted text layer, one overview image per page and, for \
dense pages, enlarged tiles of the same page. Tiles overlap slightly; do not \
count anything twice because it shows up in two tiles.
- Rate every entry with `confidence`: "high" when every value is clearly legible and unambiguous, "medium" when something was hard to read, partly hidden or inferred from a note, "low" when you had to assume a value or could not confirm it. For anything other than "high", say what is uncertain in `confidence_note`. Be candid: an honest "low" is more useful than a wrong "high".
- Do not add things up. Quantities and lengths are totalled downstream, so \
report the individual instances and dimensions you can see."""

PRODUCTS_TASK = """Extract the bill of materials for this document.

1. Fill drawing_details from the title block.
2. List every physical component as one entry in `items`:
   - The assembly the drawing describes is the single top-level item \
(parent_key null). Its part_number is the drawing/part number from the title block.
   - Everything that goes into it is a child. Use deeper levels only when the \
document shows a real sub-assembly.
   - Include parts that are only called out in views, detail views or notes \
(connectors, terminals, lugs, seals, caps, diodes, relays, sleeves, heat shrink, \
tape, labels, fasteners and so on).
   - Do NOT list individual wires or cables here. They are handled separately.
3. For each item:
   - `part_number` is the drawing owner's own item code. `mfg_part_number` is a \
supplier catalogue number. Numbers printed beside a connector or terminal on a \
harness drawing are normally supplier numbers.
   - `locations`: one short entry per physical instance, naming where it sits \
(for example the connector name, circuit number or branch). The quantity is \
counted from this list.
   - `quantity`: fill this only when instances cannot be listed, or when the \
item is measured (length, weight). Otherwise leave it null.
   - `uom`: "Nos" for counted items, "MTR" for length, or the unit printed.
4. Tape, sleeve or heat shrink that covers a dimensioned section: give the \
covered length in metres as `quantity` (uom "MTR") and name the dimensions used \
in `remarks`. If the drawing does not size it, still list it with quantity null \
and say so in `remarks`.
5. Ferrules, labels and stickers: count only the ones the drawing calls out. Do \
not assume one per wire or per wire end unless the drawing says so.
6. `specifications`: requirements printed as a name and a value that are not \
parts, for example wire gauge and standard, wire colour, overall length, sleeve \
material, glue, pin 1 marking, conductor resistance, tolerances. Copy the name \
and value as printed.
7. `requirements`: the general notes (quality, inspection, handling, testing), \
one entry per note, as printed and without the note number."""

WIRING_TASK = """Extract the wiring data for this document.

List every wire or circuit as one entry in `wires`. Use the circuit/wire table \
if there is one and cross-check it against the connector views.

For each wire:
- `wire_number`: circuit or wire number exactly as printed.
- `wire_size`: the size exactly as printed (for example "0.5" or "18 AWG").
- `iso_mm2`: cross-section in mm2 when the size is metric. `gauge_awg`: AWG \
number when the size is given as a gauge. Fill only the one that is printed.
- `diameter_mm`: outer diameter, only if printed.
- `colour_code` as printed (for example "BR/B"); `colour` in words only if the \
document has a colour legend.
- `wire_type`: wire specification or standard if stated, including in notes.
- `shielded`: true when the table or a note says so.
- `from_connection` / `to_connection`: the connector, joint or device at each \
end, as printed. `from_cavity` / `to_cavity`: pin or cavity number if the \
connector view shows it.
- `length_segments_mm`: the individual dimensions along the route of this wire \
from one end to the other, read from the dimension lines on the layout, in \
order. Do not sum them. If a length is printed directly for the wire, put that \
single value in the list. Leave the list empty if the route cannot be dimensioned.
- `remarks`: anything you had to assume about the route (for example where an \
undimensioned joint sits).

If the document has no wiring at all, return an empty `wires` list."""

_NULLABLE_STR = {"type": ["string", "null"]}
_NULLABLE_NUM = {"type": ["number", "null"]}

_CONFIDENCE = {
    "confidence": {"type": "string", "enum": ["high", "medium", "low"]},
    "confidence_note": {"type": ["string", "null"], "description": "What is uncertain, if anything."},
}

PRODUCTS_TOOL = {
    "name": "record_bom",
    "description": "Record the bill of materials read from the document.",
    "input_schema": {
        "type": "object",
        "properties": {
            "drawing_details": {
                "type": "object",
                "properties": {
                    "drawing_number": _NULLABLE_STR,
                    "drawing_name": _NULLABLE_STR,
                    "revision": _NULLABLE_STR,
                    "product_name": _NULLABLE_STR,
                    "product_description": _NULLABLE_STR,
                    "unit_system": {
                        "type": ["string", "null"],
                        "description": "Metric or Imperial, if stated.",
                    },
                },
                "required": ["drawing_number", "drawing_name"],
            },
            "items": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "key": {"type": "string", "description": "Unique id for this entry, e.g. i1."},
                        "parent_key": {"type": ["string", "null"], "description": "key of the parent item."},
                        "part_number": _NULLABLE_STR,
                        "product": {"type": ["string", "null"], "description": "Short category: Harness, Connector, Terminal, Tape..."},
                        "product_description": _NULLABLE_STR,
                        "item_description": {"type": "string"},
                        "mfg_part_number": _NULLABLE_STR,
                        "manufacturer": _NULLABLE_STR,
                        "website": _NULLABLE_STR,
                        "locations": {"type": "array", "items": {"type": "string"}},
                        "quantity": _NULLABLE_NUM,
                        "uom": _NULLABLE_STR,
                        "remarks": _NULLABLE_STR,
                        **_CONFIDENCE,
                    },
                    "required": ["key", "parent_key", "item_description", "confidence"],
                },
            },
            "specifications": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {"name": {"type": "string"}, "value": {"type": "string"}},
                    "required": ["name", "value"],
                },
            },
            "requirements": {"type": "array", "items": {"type": "string"}},
        },
        "required": ["drawing_details", "items", "specifications", "requirements"],
    },
}

WIRING_TOOL = {
    "name": "record_wiring",
    "description": "Record the wires and circuits read from the document.",
    "input_schema": {
        "type": "object",
        "properties": {
            "wire_standard": {"type": ["string", "null"], "description": "Wire specification that applies to all wires, if stated."},
            "wires": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "wire_number": {"type": "string"},
                        "wire_size": _NULLABLE_STR,
                        "iso_mm2": _NULLABLE_NUM,
                        "gauge_awg": _NULLABLE_NUM,
                        "diameter_mm": _NULLABLE_NUM,
                        "colour_code": _NULLABLE_STR,
                        "colour": _NULLABLE_STR,
                        "wire_type": _NULLABLE_STR,
                        "shielded": {"type": "boolean"},
                        "from_connection": _NULLABLE_STR,
                        "from_cavity": _NULLABLE_STR,
                        "to_connection": _NULLABLE_STR,
                        "to_cavity": _NULLABLE_STR,
                        "length_segments_mm": {"type": "array", "items": {"type": "number"}},
                        "remarks": _NULLABLE_STR,
                        **_CONFIDENCE,
                    },
                    "required": ["wire_number", "confidence"],
                },
            },
        },
        "required": ["wires"],
    },
}


# --------------------------------------------------------------------------
# Recheck: a second, independent read of the entries flagged for review
# --------------------------------------------------------------------------

RECHECK_TASK = """Some entries read from this document earlier need a second \
look. They are listed below by identity only; the values read earlier are \
deliberately left out.

Read the document again for each listed entry and report what it shows, using \
the same rules as a first extraction:
- Items: return the same `ref`. Fill part numbers, description, `locations` \
(one entry per physical instance), `quantity` only when instances cannot be \
listed, and `uom`.
- Wires: return the same `wire_number`. Fill size, colour, shielding, both end \
connections and cavities, and `length_segments_mm` along the route.
- Rate each entry with `confidence` and explain anything uncertain in \
`confidence_note`. If the document does not allow a value to be determined, \
leave it null and say so.

Return every listed entry and nothing else.

Entries to recheck:
"""


def _recheck_tool() -> dict:
    item = dict(PRODUCTS_TOOL["input_schema"]["properties"]["items"]["items"]["properties"])
    del item["key"], item["parent_key"]
    item = {"ref": {"type": "string", "description": "The ref given in the request."}, **item}
    wire = WIRING_TOOL["input_schema"]["properties"]["wires"]["items"]["properties"]
    return {
        "name": "record_recheck",
        "description": "Record the second reading of the listed entries.",
        "input_schema": {
            "type": "object",
            "properties": {
                "items": {"type": "array", "items": {
                    "type": "object", "properties": item,
                    "required": ["ref", "item_description", "confidence"]}},
                "wires": {"type": "array", "items": {
                    "type": "object", "properties": wire,
                    "required": ["wire_number", "confidence"]}},
            },
            "required": ["items", "wires"],
        },
    }


RECHECK_TOOL = _recheck_tool()
