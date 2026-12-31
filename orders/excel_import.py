"""Import orders, styles and PO lines from one Excel file.

Every row is saved through services.py, so the same rules apply as on the screens.
It is all or nothing: one bad row means nothing is saved. A preview runs the same
import and then rolls it back.
"""
import datetime as dt

from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation

from . import models as m
from . import services

MAX_ROWS = 2000

# sheet name -> column headings
SHEETS = {
    "Orders": ["Order key", "Buyer", "Season", "Merchandiser", "Order date", "Ship date",
               "Currency", "Payment terms", "Remarks"],
    "Styles": ["Order key", "Style no", "Description", "Item", "Fabric", "Quantity", "FOB", "Colors"],
    "PO": ["Style no", "PO number", "Ship date", "Lot", "Color", "Size", "Quantity"],
}


# ---------------------------------------------------------------- the empty template
def build_template():
    """A workbook with the right headings and a small example that imports as it is."""
    today = timezone.localdate()
    ship = today + dt.timedelta(days=90)
    examples = {
        "Orders": [["ORD1", "Sample Buyer", "SS-27", "Merchandiser Name", today, ship,
                    "USD", "LC at sight", ""]],
        "Styles": [["ORD1", "XL-TS-001", "Men crew neck tee", "T-Shirt", "Cotton jersey", 1000, 3.5, "Navy, White"],
                   ["ORD1", "XL-PL-002", "Men polo", "Polo Shirt", "Cotton pique", 500, 6.25, "Black"]],
        "PO": [["XL-TS-001", "PO-9001", ship, "Lot-1", "Navy", "M", 600],
               ["XL-TS-001", "PO-9001", ship, "Lot-2", "White", "L", 400]],
    }
    book = Workbook()
    book.remove(book.active)
    for name, headings in SHEETS.items():
        sheet = book.create_sheet(name)
        sheet.append(headings)
        for row in examples[name]:
            sheet.append(row)
        for cell in sheet[1]:
            cell.font = Font(bold=True, color="FFFFFF")
            cell.fill = PatternFill("solid", fgColor="1B4653")
            sheet.column_dimensions[cell.column_letter].width = 20
        for row in sheet.iter_rows(min_row=2):
            for cell in row:
                if isinstance(cell.value, dt.date):
                    cell.number_format = "yyyy-mm-dd"
        sheet.freeze_panes = "A2"

    for sheet_name, column, values in (("Styles", "D", m.ITEMS), ("Orders", "G", [c for c, _ in m.Order.CURRENCIES])):
        rule = DataValidation(type="list", formula1=f'"{",".join(values)}"', allow_blank=True)
        book[sheet_name].add_data_validation(rule)
        rule.add(f"{column}2:{column}{MAX_ROWS + 1}")

    notes = book.create_sheet("How to use")
    for line in (
        "1. Delete the example rows and type your own data. Do not rename sheets or headings.",
        "2. Orders: give each new order a short Order key (ORD1, ORD2). The real reference is made by the system.",
        "3. Styles: Order key links a style to its order. To add to an existing order, write its RF-ORD reference.",
        "4. Every new order needs at least one style. Style no must be new.",
        "5. PO: one row per lot / colour / size. Rows with the same PO number make one PO.",
        "6. Dates: a date cell, or text as YYYY-MM-DD or DD/MM/YYYY.",
    ):
        notes.append([line])
    notes.column_dimensions["A"].width = 110
    return book


# ---------------------------------------------------------------- reading
def _text(value):
    """A cell as the text the forms expect."""
    if value is None:
        return ""
    if isinstance(value, (dt.datetime, dt.date)):
        return value.strftime("%Y-%m-%d")
    if isinstance(value, float):
        return str(int(value)) if value.is_integer() else str(round(value, 6))
    return str(value).strip()


def _date(value):
    text = _text(value)
    try:
        return dt.datetime.strptime(text, "%d/%m/%Y").strftime("%Y-%m-%d")
    except ValueError:
        return text


def _read_sheet(book, name):
    """Rows of a sheet as (row number, {heading: value}). Blank rows are skipped."""
    if name not in book.sheetnames:
        raise ValidationError(f"The sheet '{name}' is missing. Use the template.")
    rows = book[name].iter_rows(values_only=True)
    found = [_text(h).lower() for h in next(rows, [])]
    missing = [h for h in SHEETS[name] if h.lower() not in found]
    if missing:
        raise ValidationError(f"Sheet '{name}' has no column: {', '.join(missing)}.")
    out = []
    for number, values in enumerate(rows, start=2):
        if number > MAX_ROWS + 1:
            if any(_text(v) for v in values):
                raise ValidationError(f"Sheet '{name}' has more than {MAX_ROWS} rows.")
            break
        if any(_text(v) for v in values):
            cells = dict(zip(found, values))
            out.append((number, {h: cells.get(h.lower()) for h in SHEETS[name]}))
    return out


def read_workbook(upload):
    if not upload.name.lower().endswith(".xlsx"):
        raise ValidationError("Choose an Excel file that ends in .xlsx")
    services.check_uploads([upload])
    try:
        book = load_workbook(upload, read_only=True, data_only=True)
        data = {name: _read_sheet(book, name) for name in SHEETS}
    except ValidationError:
        raise
    except Exception:  # a damaged or renamed file can fail in many ways
        raise ValidationError("This file could not be read as an Excel workbook.")
    if not any(data.values()):
        raise ValidationError("The file has no data rows.")
    return data


# ---------------------------------------------------------------- saving
def _save(data):
    errors, counts = [], {"orders": 0, "styles": 0, "po_lines": 0}

    def attempt(sheet, number, action):
        try:
            with transaction.atomic():
                action()
        except ValidationError as exc:
            errors.append(f"{sheet}, row {number}: {exc.messages[0]}")
        except IntegrityError:
            errors.append(f"{sheet}, row {number}: this would create a duplicate record.")

    new_orders, order_rows = {}, {}

    for number, row in data["Orders"]:
        def add_order(row=row, number=number):
            key = _text(row["Order key"]).lower()
            if not key:
                raise ValidationError("Order key is empty.")
            if key in order_rows:
                raise ValidationError("This Order key is used twice.")
            order_rows[key] = number
            new_orders[key] = services.save_order({
                "buyer": _text(row["Buyer"]), "season": _text(row["Season"]),
                "merch": _text(row["Merchandiser"]), "date": _date(row["Order date"]),
                "ship": _date(row["Ship date"]), "currency": _text(row["Currency"]).upper() or "USD",
                "pay": _text(row["Payment terms"]), "state": "New", "remarks": _text(row["Remarks"])})
            counts["orders"] += 1
        attempt("Orders", number, add_order)

    items = {item.lower(): item for item in m.ITEMS}
    used_keys = set()
    for number, row in data["Styles"]:
        def add_style(row=row):
            key = _text(row["Order key"])
            used_keys.add(key.lower())
            order = new_orders.get(key.lower()) or m.Order.objects.filter(ref__iexact=key).first()
            if order is None:
                raise ValidationError(f"No order found for '{key}'. Check the Orders sheet.")
            order.refresh_from_db()
            item = _text(row["Item"])
            services.add_style(order, {
                "no": _text(row["Style no"]), "name": _text(row["Description"]),
                "item": items.get(item.lower(), item), "fabric": _text(row["Fabric"]),
                "qty": _text(row["Quantity"]), "fob": _text(row["FOB"]), "colors": _text(row["Colors"])})
            counts["styles"] += 1
        attempt("Styles", number, add_style)

    for key, number in order_rows.items():
        if key in new_orders and key not in used_keys:
            errors.append(f"Orders, row {number}: this order has no style in the Styles sheet.")

    started = set()  # (style id, po number) created by this file
    for number, row in data["PO"]:
        def add_po_line(row=row):
            style_no, po_number = _text(row["Style no"]), _text(row["PO number"])
            style = m.Style.objects.filter(style_no__iexact=style_no).first()
            if style is None:
                raise ValidationError(f"Style no '{style_no}' was not found.")
            ship = _date(row["Ship date"]) or style.order.ship_date.isoformat()
            mark = (style.pk, po_number.lower())
            existing = style.po_lines.filter(po_number__iexact=po_number).order_by("position", "id")
            if mark in started:
                services.add_lot(style, existing.last().po_number)
            else:
                services.add_po(style, {"po": po_number, "ship": ship})
            line = style.po_lines.filter(po_number__iexact=po_number).order_by("position", "id").last()
            for field, heading in (("lot", "Lot"), ("color", "Color"), ("size", "Size"), ("qty", "Quantity")):
                value = _text(row[heading])
                if value or field == "qty":  # an empty lot or colour keeps the automatic one
                    services.update_po_line(line, field, value)
            started.add(mark)
            counts["po_lines"] += 1
        attempt("PO", number, add_po_line)

    return counts, errors


def run_import(upload, commit):
    """Return (counts, errors). Data stays only if commit is true and there are no errors."""
    data = read_workbook(upload)
    with transaction.atomic():
        counts, errors = _save(data)
        if errors or not commit:
            transaction.set_rollback(True)
    return counts, errors
