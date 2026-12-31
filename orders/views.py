"""JSON API used by the screens. Each change returns the fresh data."""
from functools import wraps
import json
import logging
from pathlib import Path

from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.core.exceptions import ImproperlyConfigured, ValidationError
from django.db import DatabaseError, IntegrityError
from django.http import FileResponse, Http404, HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, render
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods, require_POST

from . import models as m
from . import excel_import, services
from .seed import seed_demo
from .serializers import build_state

logger = logging.getLogger(__name__)

# নিরাপত্তা: শুধু PDF আর ছবি ব্রাউজারে সরাসরি খোলে, বাকি সব ফাইল download হয়।
INLINE_TYPES = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}


# সব error একই ফরম্যাটে {"error": ...} হিসেবে ফ্রন্টএন্ডে যায়।
def error(message, status=400):
    return JsonResponse({"error": message}, status=status)


def _validation_message(exc, fallback="Invalid request."):
    messages = getattr(exc, "messages", None)
    if messages:
        return messages[0]
    return str(exc) or fallback


# সব API-র সাধারণ নিয়ম:
# - লগইন ছাড়া কোনো ডাটা দেখা বা বদলানো যাবে না (401)।
# - business rule ভাঙলে পড়ার মতো error message যাবে (400)।
# - সফল হলে সর্বশেষ সব ডাটা (state) ফেরত যায়, যাতে স্ক্রিন আপডেট হয়।
def api(*methods):
    """Logged-in JSON endpoint: validation problems come back as readable messages."""
    def decorate(view):
        @require_http_methods(list(methods))
        @wraps(view)
        def wrapper(request, *args, **kwargs):
            if not request.user.is_authenticated:
                return error("Please sign in again.", 401)
            try:
                message = view(request, *args, **kwargs)
            except ValidationError as exc:
                return error(_validation_message(exc))
            except Http404:
                return error("This record no longer exists. Refresh the page.", 404)
            except IntegrityError:
                return error("That would create a duplicate record.")
            try:
                state_data = build_state()
            except Exception:
                logger.exception("build_state() failed in %s", view.__name__)
                return error("Saved, but failed to refresh workspace data.", 500)
            extra = message if isinstance(message, dict) else {"message": message}
            return JsonResponse({"state": state_data, **extra})
        return wrapper
    return decorate


# ডাটা JSON হোক বা ফাইলসহ form হোক, দুটোকেই dictionary বানানো হয়।
def body(request):
    """Request data as a dict, whether sent as JSON or as a form with files."""
    content_type = (request.content_type or "").split(";")[0].strip().lower()
    if content_type == "application/json":
        try:
            data = json.loads(request.body or b"{}")
        except (ValueError, UnicodeDecodeError):
            raise ValidationError("The request could not be read.")
        if not isinstance(data, dict):
            raise ValidationError("The request could not be read.")
        return data
    return request.POST.dict()


# কে ফাইল upload বা production entry করেছে, সেই নাম রেকর্ডে রাখার জন্য।
def who(user):
    name = user.get_full_name() or user.get_username()
    return name[:1].upper() + name[1:]


# style না পাওয়া গেলে 404।
def get_style(style_id):
    return get_object_or_404(m.Style, pk=style_id)


# ---------------------------------------------------------------- page and session
# মূল পেজ। এখানে CSRF cookie সেট হয়। DEMO_MODE চালু থাকলে demo login ও Reset বাটন দেখায়।
@ensure_csrf_cookie
@require_GET
def index(request):
    return render(request, "index.html", {"demo": settings.DEMO_MODE})


# পেজ লোডের সময় দেখে কেউ লগইন আছে কিনা; থাকলে ডাটাসহ ফেরত দেয়।
@require_GET
def me(request):
    if not request.user.is_authenticated:
        return JsonResponse({"user": None})
    try:
        state_data = build_state()
    except Exception:
        logger.exception("build_state() failed in me() for user %s", request.user.get_username())
        return error("Failed to load workspace data.", 500)
    return JsonResponse({"user": who(request.user), "state": state_data})


# লগইন: user name ও password Django authentication দিয়ে যাচাই হয়। ভুল হলে 401।
@csrf_protect
@require_POST
def sign_in(request):
    try:
        data = body(request)
    except ValidationError as exc:
        return error(_validation_message(exc, "The request could not be read."))

    username = str(data.get("username", "")).strip()
    password = str(data.get("password", ""))
    if not username or not password:
        return error("User name and password are required.", 400)

    try:
        user = authenticate(request, username=username, password=password)
    except (DatabaseError, ImproperlyConfigured):
        logger.exception("Authentication failed during API login")
        return error("Could not verify credentials.", 500)
    if user is None:
        return error("Wrong user name or password.", 401)

    try:
        login(request, user)
    except (DatabaseError, ImproperlyConfigured, ValueError):
        logger.exception("Session login failed")
        return error("Could not start session.", 500)

    try:
        state_data = build_state()
    except Exception:
        logger.exception("build_state() failed after login for user %s", username)
        return error("Signed in, but failed to load workspace data.", 500)

    return JsonResponse({"user": who(user), "state": state_data})


# লগআউট: session শেষ করে।
@csrf_protect
@require_POST
def sign_out(request):
    logout(request)
    return JsonResponse({"ok": True})


# সব ডাটা নতুন করে আনার API।
@api("GET")
def state(request):
    return None


# নিয়ম: শুধু DEMO_MODE চালু থাকলে sample data reset করা যায়।
# সতর্কতা: যে কোনো লগইন করা user এটা করতে পারে, সব ডাটা মুছে যায়।
@api("POST")
def reset_demo(request):
    if not settings.DEMO_MODE:
        raise ValidationError("Reset is switched off.")
    seed_demo()
    return "Demo data reset"


# ---------------------------------------------------------------- orders and styles
# নতুন order। ref নম্বর সিস্টেম নিজে তৈরি করে (services.save_order)।
@api("POST")
def order_create(request):
    order = services.save_order(body(request))
    return {"message": f"Order {order.ref} created", "id": f"o{order.pk}"}


# order edit। ref বদলানো যায় না; accounting entry থাকলে currency বদলানো যায় না।
@api("POST")
def order_update(request, order_id):
    services.save_order(body(request), get_object_or_404(m.Order, pk=order_id))
    return "Order saved"


# order-এ style যোগ। style no unique হতে হবে; New order হলে Running হয়ে যায়।
@api("POST")
def style_create(request, order_id):
    order = get_object_or_404(m.Order, pk=order_id)
    style = services.add_style(order, body(request))
    return f"Style {style.style_no} added to {order.ref}"


# OB, PO, Production বা Documents-এর status হাতে সেট করা।
@api("POST")
def module_status(request, style_id, module):
    services.set_module_status(get_style(style_id), module, body(request).get("status"))
    return None


# ---------------------------------------------------------------- operational bulletin
# নতুন operation: অন্তত একজন worker লাগে, আর worker count operation count-এর বেশি হতে পারে না।
@api("POST")
def operation_create(request, style_id):
    operation = services.add_operation(get_style(style_id), body(request))
    n = operation.assignments.count()
    return f"Operation added with {n} employee{'' if n == 1 else 's'}"


# operation edit বা delete।
# count assigned worker-এর চেয়ে কমানো যায় না। সব operation মুছলে OB status Not Started হয়।
@api("PATCH", "DELETE")
def operation_detail(request, operation_id):
    operation = get_object_or_404(m.Operation, pk=operation_id)
    if request.method == "DELETE":
        services.delete_operation(operation)
    else:
        data = body(request)
        services.update_operation(operation, data.get("field"), data.get("value"))
    return None


# নির্দিষ্ট তারিখ ও line-এ operation-এ worker assign করা।
@api("POST")
def operation_assign(request, operation_id):
    operation = get_object_or_404(m.Operation, pk=operation_id)
    data = body(request)
    n = services.assign_workers(operation, data)
    return f"{n} employee{'' if n == 1 else 's'} assigned to {operation.name} on {data.get('line')}"


# আগের সর্বশেষ তারিখের assignment বেছে নেওয়া তারিখে copy করা।
@api("POST")
def copy_previous(request, style_id):
    previous = services.copy_previous_day(get_style(style_id), body(request))
    return f"Copied employees of all lines from {previous:%d %b %Y}"


# ---------------------------------------------------------------- purchase orders
# PO যোগ বা মুছে ফেলা। একই style-এ PO number দুইবার হতে পারে না।
@api("POST", "DELETE")
def po(request, style_id):
    style, data = get_style(style_id), body(request)
    if request.method == "DELETE":
        services.remove_po(style, data.get("po"))
        return "PO removed"
    services.add_po(style, data)
    return f"PO {str(data.get('po', '')).strip()} added"


# PO number ও ship date বদলালে ওই PO-র সব line-এ প্রযোজ্য হয়।
@api("POST")
def po_edit(request, style_id):
    data = body(request)
    services.edit_po(get_style(style_id), data.get("old"), data)
    return "PO saved"


# PO-তে নতুন lot line; lot number আগেরগুলোর সাথে মিলবে না।
@api("POST")
def po_add_lot(request, style_id):
    services.add_lot(get_style(style_id), body(request).get("po"))
    return None


# lot line edit বা delete। শেষ line মুছলে PO status Not Started হয়।
@api("PATCH", "DELETE")
def po_line(request, line_id):
    line = get_object_or_404(m.POLine, pk=line_id)
    if request.method == "DELETE":
        services.delete_po_line(line)
    else:
        data = body(request)
        services.update_po_line(line, data.get("field"), data.get("value"))
    return None


# ---------------------------------------------------------------- production
# production entry যোগ বা (তারিখ + stage ধরে) মুছে ফেলা।
# Sewing হলে সব operation-এ worker assign থাকতে হবে এবং worker pay হিসাব হয়।
@api("POST", "DELETE")
def production(request, style_id):
    style, data = get_style(style_id), body(request)
    if request.method == "DELETE":
        services.remove_production(style, data.get("date"), data.get("stage"))
        return "Entries removed"
    entry = services.add_production(style, data, who(request.user))
    unassigned = entry.pay_lines.filter(employee=None).exists()
    return (
        "Output recorded. Some operations have no worker on this date"
        if unassigned
        else "Output recorded"
    )


# ---------------------------------------------------------------- documents
# style-এ ফাইল upload (প্রতিটা সর্বোচ্চ 10 MB); docs status Not Started থেকে In Progress হয়।
@api("POST")
def document_upload(request, style_id):
    n = services.upload_documents(
        get_style(style_id),
        request.POST.get("category"),
        request.FILES.getlist("files"),
        who(request.user),
    )
    return f"{n} file(s) uploaded"


# ফাইল delete। শেষ ফাইল মুছলে docs status Not Started হয়।
@api("DELETE")
def document_delete(request, doc_id):
    services.delete_document(get_object_or_404(m.StyleDocument, pk=doc_id))
    return "Document deleted"


# নিরাপত্তা: ফাইল শুধু লগইন করা user পাবে।
# PDF ও ছবি ছাড়া অন্য ফাইল ব্রাউজারে খোলে না, download হয়।
def _send_file(request, model, doc_id):
    # Check the login first, so a signed-out visitor cannot learn which files exist.
    if not request.user.is_authenticated:
        return error("Please sign in again.", 401)
    doc = get_object_or_404(model, pk=doc_id)
    if not doc.file or not doc.file.storage.exists(doc.file.name):
        raise Http404("No file")
    kind = INLINE_TYPES.get(Path(doc.name).suffix.lower())
    inline = kind is not None and request.GET.get("download") != "1"
    file_handle = doc.file.open("rb")
    response = FileResponse(
        file_handle,
        as_attachment=not inline,
        filename=doc.name,
        content_type=kind or "application/octet-stream",
    )
    response["X-Content-Type-Options"] = "nosniff"
    return response


# style document খোলা বা download।
@require_GET
def style_file(request, doc_id):
    return _send_file(request, m.StyleDocument, doc_id)


# accounting voucher বা invoice খোলা বা download।
@require_GET
def entry_file(request, doc_id):
    return _send_file(request, m.EntryDocument, doc_id)


# ---------------------------------------------------------------- accounting
# নতুন account head (Earning বা Expenditure); একই নাম দুইবার হয় না।
@api("POST")
def head_create(request):
    head = services.add_head(body(request))
    return f"{head.name} added under {head.type}"


# order-এ accounting entry যোগ, সাথে ফাইল দেওয়া যায়।
@api("POST")
def entry_create(request, order_id):
    order = get_object_or_404(m.Order, pk=order_id)
    entry = services.save_entry(order, body(request), request.FILES.getlist("docs"))
    return f"Entry added under {entry.head.name}"


# accounting entry edit (ফাইল যোগ বা বাদ) অথবা delete।
@api("POST", "DELETE")
def entry_detail(request, entry_id):
    entry = get_object_or_404(m.AccountEntry, pk=entry_id)
    if request.method == "DELETE":
        services.delete_entry(entry)
        return "Entry deleted"
    services.save_entry(
        entry.order,
        body(request),
        request.FILES.getlist("docs"),
        request.POST.getlist("rmdoc"),
        entry,
    )
    return "Entry saved"


# ---------------------------------------------------------------- Excel import
@require_GET
def import_template(request):
    if not request.user.is_authenticated:
        return error("Please sign in again.", 401)
    response = HttpResponse(content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    response["Content-Disposition"] = 'attachment; filename="dinlipi-import-template.xlsx"'
    excel_import.build_template().save(response)
    return response


@api("POST")
def import_excel(request):
    upload = request.FILES.get("file")
    if upload is None:
        raise ValidationError("Choose an Excel file.")
    commit = request.POST.get("commit") == "1"
    counts, errors = excel_import.run_import(upload, commit)
    result = {"counts": counts, "errors": errors[:50], "saved": commit and not errors}
    if result["saved"]:
        result["message"] = (f"Imported {counts['orders']} orders, {counts['styles']} styles, "
                             f"{counts['po_lines']} PO lines")
    return result
