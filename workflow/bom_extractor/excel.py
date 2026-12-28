"""Excel export of a response document.

Sheets:
    BOM               products only, one row per item with its level
    Wires             one row per wire or circuit
    Pin to Pin        from connector and pin to connector and pin, per signal
    Wire Summary      total length per wire type
    Wire Connections  the wires landing on each connector, device or joint
    Specifications    engineering specifications and general requirements
    Notes             validation errors and warnings

Confidence scores are a review aid in the UI and are left out of the file.
"""
from __future__ import annotations

import math
from io import BytesIO

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

# Palette
NAVY, TEAL, SLATE, GREY = "1F3A4A", "127C6B", "445B67", "7A8B94"
RED, AMBER, LINE = "A32A50", "8A5A00", "BFCBCB"
FILL_TITLE = PatternFill("solid", fgColor=NAVY)
FILL_HEADER = PatternFill("solid", fgColor=TEAL)
FILL_GROUP = PatternFill("solid", fgColor="EEF2F1")    # top-level and total rows
FILL_VALUE = PatternFill("solid", fgColor="DCEFEA")    # quantities and lengths
FILL_MISSING = PatternFill("solid", fgColor="FFF3C4")  # value the drawing does not give
BORDER = Border(*(Side(style="thin", color=LINE),) * 4)

FONT = "Arial"
TO_CONFIRM = "TO BE CONFIRMED"
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
LEFT = Alignment(vertical="center", wrap_text=True)
ROW_HEIGHT = 18

# Column: (heading, key, width, kind)
#   kind: "text" left aligned, "mid" centred, "value" centred on a green fill
BOM_COLUMNS = [
    ("LEVEL", "level", 8, "mid"), ("PARENT PART NO", "parent_part_number", 16, "text"),
    ("PART NO", "part_number", 16, "text"), ("PRODUCT", "product", 15, "mid"),
    ("PRODUCT DESCRIPTION", "product_description", 38, "text"),
    ("ITEM DESCRIPTION", "item_description", 46, "text"), ("MFG PART NO", "mfg_part_number", 18, "text"),
    ("MANUFACTURER", "manufacturer", 18, "text"), ("WEBSITE", "website", 18, "text"),
    ("QTY", "quantity", 9, "value"), ("UOM", "uom", 8, "mid"),
]
WIRE_COLUMNS = [
    ("WIRE NO", "wire_number", 11, "mid"), ("SIZE", "wire_size", 8, "mid"), ("ISO mm2", "iso_mm2", 9, "mid"),
    ("AWG", "gauge_awg", 7, "mid"), ("DIA mm", "diameter_mm", 8, "mid"), ("COLOUR CODE", "colour_code", 10, "mid"),
    ("COLOUR", "colour", 15, "text"), ("WIRE TYPE", "wire_type", 12, "mid"), ("SHIELDED", "shielded", 10, "mid"),
    ("LENGTH mm", "length_mm", 11, "value"), ("FROM", "from_connection", 28, "text"),
    ("FROM CAVITY", "from_cavity", 9, "mid"), ("TO", "to_connection", 28, "text"),
    ("TO CAVITY", "to_cavity", 9, "mid"), ("REMARKS", "remarks", 60, "text"),
]
PIN_COLUMNS = [
    ("FROM CONNECTOR", "from_connector", 30, "text"), ("FROM PIN", "from_pin", 10, "value"),
    ("TO CONNECTOR", "to_connector", 30, "text"), ("TO PIN", "to_pin", 10, "value"),
    ("SIGNAL / FERRULE NAME", "signal_name", 34, "text"), ("SIZE", "wire_size", 13, "mid"),
    ("COLOUR", "colour", 15, "mid"), ("LENGTH mm", "length_mm", 11, "mid"),
]
SPEC_COLUMNS = [("NO", "number", 6, "mid"), ("SPECIFICATION", "name", 34, "text"), ("VALUE", "value", 90, "text")]
SUMMARY_COLUMNS = [
    ("WIRE TYPE", "wire_type", 13, "mid"), ("ISO mm2", "iso_mm2", 9, "mid"), ("AWG", "gauge_awg", 7, "mid"),
    ("COLOUR CODE", "colour_code", 10, "mid"), ("COLOUR", "colour", 18, "text"), ("SHIELDED", "shielded", 10, "mid"),
    ("WIRE NOS", "wire_numbers", 44, "text"), ("COUNT", "wire_count", 8, "mid"),
    ("TOTAL mm", "total_length_mm", 11, "value"), ("TOTAL m", "total_length_m", 10, "value"), ("UOM", "uom", 8, "mid"),
]
CONNECTION_COLUMNS = [
    ("CONNECTION", "name", 34, "text"), ("TYPE", "type", 14, "mid"), ("WIRES", "wire_count", 8, "value"),
    ("WIRE NO (CAVITY)", "wires", 80, "text"),
]
NOTE_COLUMNS = [("NO", "number", 6, "mid"), ("TYPE", "type", 11, "mid"), ("MESSAGE", "message", 120, "text")]


def flatten_items(items: list[dict]) -> list[dict]:
    rows = []
    for item in items:
        rows.append(item)
        rows.extend(flatten_items(item.get("children") or []))
    return rows


def build_workbook(result: dict) -> bytes:
    details = result.get("drawing_details") or {}
    wiring = result.get("wiring") or {}
    heading = "   ".join(v for v in (details.get("drawing_number"),
                                    details.get("drawing_name") or details.get("product_name")) if v) or "BOM"
    revision = f"Rev {details['revision']}.  " if details.get("revision") else ""
    wires, summary = wiring.get("wires") or [], wiring.get("wire_summary") or []
    items = flatten_items(result.get("items") or [])
    standard = f"  Wire specification: {wiring['wire_standard'].rstrip('. ')}." if wiring.get("wire_standard") else ""

    wb = Workbook()

    ws = wb.active
    ws.title = "BOM"
    _sheet(ws, f"{heading}  \u2014  BILL OF MATERIAL",
           f"{revision}{len(items)} items, {result.get('bom_structure') or 'Single-level'}. "
           "Wires are listed on the Wires and Wire Summary sheets.",
           BOM_COLUMNS, items, style=_style_item)

    _sheet(wb.create_sheet("Wires"), f"{heading}  \u2014  WIRES",
           f"{revision}{len(wires)} wires.{standard}  Lengths are routed lengths in mm with no cut allowance.",
           WIRE_COLUMNS, wires)

    _sheet(wb.create_sheet("Pin to Pin"), f"{heading}  \u2014  PIN TO PIN CONNECTIONS",
           f"{revision}One row per wire, in the order of the drawing. A blank pin means the end is a lug, "
           "splice or bare wire, or the drawing gives no pin number.",
           PIN_COLUMNS, wiring.get("pin_to_pin") or [], style=_style_pin)

    ws = wb.create_sheet("Wire Summary")
    last = _sheet(ws, f"{heading}  \u2014  WIRE SUMMARY",
                  f"{revision}Wires grouped by type, size, colour and shielding. Total m is the quantity to order.",
                  SUMMARY_COLUMNS, summary)
    if summary:
        _total_row(ws, last + 1, len(SUMMARY_COLUMNS), {
            7: "TOTAL", 8: sum(g.get("wire_count") or 0 for g in summary),
            9: sum(g.get("total_length_mm") or 0 for g in summary),
            10: round(sum(g.get("total_length_m") or 0 for g in summary), 3), 11: "MTR"})

    connections = [{**point, "wires": ", ".join(
        f"{w['wire_number']} ({w['cavity']})" if w.get("cavity") else str(w["wire_number"]) for w in point["wires"])}
        for point in wiring.get("connections") or []]
    _sheet(wb.create_sheet("Wire Connections"), f"{heading}  \u2014  WIRE CONNECTIONS",
           f"{revision}Wires landing on each connector, device or joint. Cavity numbers are in brackets.",
           CONNECTION_COLUMNS, connections, style=_style_connection)

    engineering = result.get("engineering") or {}
    specs = [dict(spec) for spec in engineering.get("specifications") or []]
    specs += [{"name": "General requirement", "value": text} for text in engineering.get("requirements") or []]
    for number, spec in enumerate(specs, start=1):
        spec["number"] = number
    _sheet(wb.create_sheet("Specifications"), f"{heading}  \u2014  SPECIFICATIONS AND REQUIREMENTS",
           f"{revision}Engineering specifications and general notes as printed on the drawing."
           if specs else f"{revision}The drawing gives no separate specifications or general notes.",
           SPEC_COLUMNS, specs, style=_style_spec)

    notes = ([{"type": "Error", "message": m} for m in result.get("validation_errors") or []]
             + [{"type": "Warning", "message": m} for m in result.get("warnings") or []])
    for number, note in enumerate(notes, start=1):
        note["number"] = number
    _sheet(wb.create_sheet("Notes"), f"{heading}  \u2014  NOTES",
           f"{revision}Points raised while reading the drawing. Check these before releasing the BOM."
           if notes else f"{revision}No errors or warnings were raised for this document.",
           NOTE_COLUMNS, notes, style=_style_note)

    buffer = BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


# --------------------------------------------------------------------------
# Sheet layout
# --------------------------------------------------------------------------

def _sheet(ws, title: str, subtitle: str, columns, rows, style=None) -> int:
    """Title bar, subtitle, header row and one bordered row per record.
    Returns the number of the last row written."""
    end = get_column_letter(len(columns))
    ws.sheet_view.showGridLines = False
    ws.sheet_properties.pageSetUpPr.fitToPage = True  # print one page wide
    ws.page_setup.fitToHeight = 0
    ws.page_setup.orientation = "landscape"

    ws.merge_cells(f"A1:{end}1")
    ws["A1"] = title
    ws["A1"].font, ws["A1"].fill = _font(12, True, "FFFFFF"), FILL_TITLE
    ws["A1"].alignment = Alignment(vertical="center")
    ws.row_dimensions[1].height = 24
    ws.merge_cells(f"A2:{end}2")
    ws["A2"] = subtitle
    ws["A2"].font, ws["A2"].alignment = _font(9, color=SLATE), Alignment(vertical="center")
    ws.row_dimensions[2].height = 16.5

    for index, (heading, _, width, _) in enumerate(columns, start=1):
        cell = ws.cell(4, index, heading)
        cell.font, cell.fill, cell.alignment, cell.border = _font(10, True, "FFFFFF"), FILL_HEADER, CENTER, BORDER
        ws.column_dimensions[get_column_letter(index)].width = width
    ws.row_dimensions[4].height = 24
    ws.freeze_panes = "A5"

    row = 4
    for row, record in enumerate(rows, start=5):
        lines = 1
        for index, (_, key, width, kind) in enumerate(columns, start=1):
            value = _cell(record.get(key))
            cell = ws.cell(row, index, value)
            cell.font, cell.border = _font(9.5), BORDER
            cell.alignment = LEFT if kind == "text" else CENTER
            if kind == "value":
                cell.fill = FILL_VALUE if value is not None else FILL_MISSING
            if value is not None:
                lines = max(lines, math.ceil(len(str(value)) / (width * 1.1)))
        ws.row_dimensions[row].height = ROW_HEIGHT if lines == 1 else 13.5 * lines + 4
        if style:
            style(ws, row, record, columns)
    if rows:
        ws.auto_filter.ref = f"A4:{end}{row}"
    return row


def _style_item(ws, row, item, columns):
    keys = [key for _, key, _, _ in columns]
    level = item.get("level") or 1
    description = ws.cell(row, keys.index("item_description") + 1)
    description.alignment = Alignment(vertical="center", wrap_text=True, indent=(level - 1) * 2)
    if level == 1:
        for index in range(1, len(columns) + 1):
            cell = ws.cell(row, index)
            cell.font = _font(9.5, True, NAVY)
            if keys[index - 1] != "quantity":
                cell.fill = FILL_GROUP
    elif not item.get("manufacturer"):
        cell = ws.cell(row, keys.index("manufacturer") + 1, TO_CONFIRM)
        cell.font = _font(8.5, True, RED)


def _style_pin(ws, row, record, columns):
    for index in (2, 4):  # a missing pin is normal for lugs and splices, so no warning colour
        if ws.cell(row, index).value is None:
            ws.cell(row, index).fill = PatternFill(fill_type=None)
    ws.cell(row, 5).font = _font(9.5, True, NAVY)


def _style_spec(ws, row, spec, columns):
    ws.cell(row, 2).font = _font(9.5, True, NAVY)


def _style_connection(ws, row, point, columns):
    if point.get("type") == "splice":
        ws.cell(row, 2).font = _font(9.5, True, TEAL)


def _style_note(ws, row, note, columns):
    colour = RED if note["type"] == "Error" else AMBER
    ws.cell(row, 2).font = _font(9, True, colour)


def _total_row(ws, row, width, values: dict):
    for index in range(1, width + 1):
        cell = ws.cell(row, index, values.get(index))
        cell.font, cell.fill, cell.border, cell.alignment = _font(9.5, True, NAVY), FILL_GROUP, BORDER, CENTER
    ws.row_dimensions[row].height = ROW_HEIGHT


def _font(size, bold=False, color="000000"):
    return Font(name=FONT, size=size, bold=bold, color=color)


def _cell(value):
    if isinstance(value, bool):
        return "Yes" if value else "No"
    if isinstance(value, list):
        return ", ".join(str(v) for v in value)
    return value
