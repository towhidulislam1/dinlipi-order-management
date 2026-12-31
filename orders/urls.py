from django.urls import path

from . import views as v

urlpatterns = [
    path("", v.index, name="index"),
    path("api/me/", v.me),
    path("api/login/", v.sign_in),
    path("api/logout/", v.sign_out),
    path("api/state/", v.state),
    path("api/reset/", v.reset_demo),
    path("api/import/", v.import_excel),
    path("api/import/template/", v.import_template),
    path("api/orders/", v.order_create),
    path("api/orders/<int:order_id>/", v.order_update),
    path("api/orders/<int:order_id>/styles/", v.style_create),
    path("api/orders/<int:order_id>/entries/", v.entry_create),
    path("api/styles/<int:style_id>/status/<str:module>/", v.module_status),
    path("api/styles/<int:style_id>/operations/", v.operation_create),
    path("api/styles/<int:style_id>/copy-previous/", v.copy_previous),
    path("api/styles/<int:style_id>/po/", v.po),
    path("api/styles/<int:style_id>/po/edit/", v.po_edit),
    path("api/styles/<int:style_id>/po/lot/", v.po_add_lot),
    path("api/styles/<int:style_id>/production/", v.production),
    path("api/styles/<int:style_id>/documents/", v.document_upload),
    path("api/operations/<int:operation_id>/", v.operation_detail),
    path("api/operations/<int:operation_id>/assign/", v.operation_assign),
    path("api/po-lines/<int:line_id>/", v.po_line),
    path("api/documents/<int:doc_id>/", v.document_delete),
    path("api/heads/", v.head_create),
    path("api/entries/<int:entry_id>/", v.entry_detail),
    path("files/style/<int:doc_id>/", v.style_file, name="style_file"),
    path("files/entry/<int:doc_id>/", v.entry_file, name="entry_file"),
]
