"""Turn the database into the JSON shape the screens read."""
from django.db.models import Prefetch

from . import models as m
from .services import next_order_ref


def _date(value):
    return value.isoformat() if value else None


def _num(value, default=0.0):
    return float(value) if value is not None else default


def _doc(doc, prefix):
    try:
        size = doc.size_label
    except Exception:
        size = ""
    return {
        "id": f"{prefix}{doc.pk}",
        "name": doc.name,
        "size": size,
        "hasFile": bool(doc.file),
    }


def order_data(o):
    return {
        "id": f"o{o.pk}",
        "ref": o.ref,
        "buyer": o.buyer.name if o.buyer else "",
        "season": o.season,
        "merch": o.merchandiser,
        "date": _date(o.order_date),
        "ship": _date(o.ship_date),
        "state": o.state,
        "currency": o.currency,
        "pay": o.payment_terms,
        "remarks": o.remarks,
    }


def operation_data(x):
    roster = {}
    for a in x.assignments.all():
        work_date = _date(a.work_date)
        if not work_date:
            continue
        line = roster.setdefault(work_date, {}).setdefault(a.line or "", [])
        line.append({"id": a.employee.code if a.employee else "", "n": a.count})
    return {
        "id": x.pk,
        "op": x.name,
        "m": x.machine,
        "count": x.count,
        "smv": _num(x.smv),
        "rate": _num(x.rate),
        "roster": roster,
    }


def production_data(e):
    row = {
        "date": _date(e.date),
        "stage": e.stage,
        "line": e.line or "—",
        "qty": e.quantity,
    }
    if e.stage == "Sewing":
        row["pay"] = [
            {
                "emp": p.employee.code if p.employee else "",
                "op": p.operation_name,
                "line": p.line,
                "pcs": _num(p.pieces),
                "amt": _num(p.amount),
            }
            for p in e.pay_lines.all()
        ]
    return row


def style_data(s):
    return {
        "id": f"s{s.pk}",
        "orderId": f"o{s.order_id}",
        "no": s.style_no,
        "name": s.description,
        "item": s.item,
        "fabric": s.fabric,
        "qty": s.quantity,
        "fob": _num(s.fob),
        "colors": s.colors,
        "status": {
            "ob": s.ob_status,
            "po": s.po_status,
            "prod": s.prod_status,
            "docs": s.docs_status,
        },
        "ob": {
            "operators": s.operators,
            "eff": s.efficiency,
            "hours": s.hours,
            "ops": [operation_data(x) for x in s.operations.all()],
        },
        "pos": [
            {
                "id": p.pk,
                "po": p.po_number,
                "lot": p.lot,
                "color": p.color,
                "size": p.size,
                "qty": p.quantity,
                "ship": _date(p.ship_date),
            }
            for p in s.po_lines.all()
        ],
        "prod": {"log": [production_data(e) for e in s.production.all()]},
        "docs": [
            {
                **_doc(d, "d"),
                "cat": d.category,
                "type": ((d.name or "").rsplit(".", 1)[-1] or "FILE")[:4].upper(),
                "by": d.uploaded_by,
                "date": _date(d.uploaded_on),
            }
            for d in s.documents.all()
        ],
    }


def build_state():
    styles = m.Style.objects.prefetch_related(
        Prefetch("operations__assignments", queryset=m.Assignment.objects.select_related("employee")),
        "po_lines",
        Prefetch("production__pay_lines", queryset=m.PayLine.objects.select_related("employee")),
        "documents",
    )
    entries = m.AccountEntry.objects.prefetch_related("documents")
    return {
        "orders": [order_data(o) for o in m.Order.objects.select_related("buyer")],
        "styles": [style_data(s) for s in styles],
        "emps": [{"id": e.code, "name": e.name} for e in m.Employee.objects.all()],
        "heads": [
            {
                "id": f"h{h.pk}",
                "name": h.name,
                "type": h.type,
                "subs": [x.name for x in h.subheads.all()],
            }
            for h in m.AccountHead.objects.prefetch_related("subheads")
        ],
        "entries": [
            {
                "id": f"a{e.pk}",
                "orderId": f"o{e.order_id}",
                "head": f"h{e.head_id}",
                "sub": e.sub_head,
                "style": f"s{e.style_id}" if e.style_id else "",
                "date": _date(e.date),
                "ref": e.reference,
                "amt": _num(e.amount),
                "status": e.status,
                "remarks": e.remarks,
                "docs": [_doc(d, "") for d in e.documents.all()],
            }
            for e in entries
        ],
        "nextRef": next_order_ref(),
    }