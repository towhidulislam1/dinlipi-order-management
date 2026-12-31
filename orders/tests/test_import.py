"""Excel import."""
import io

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from openpyxl import Workbook

from orders import models as m
from orders.excel_import import build_template


def as_upload(book, name="data.xlsx"):
    buffer = io.BytesIO()
    book.save(buffer)
    return SimpleUploadedFile(name, buffer.getvalue())


class ExcelImportTests(TestCase):
    def setUp(self):
        User.objects.create_user("u", password="pass12345")
        self.client.login(username="u", password="pass12345")

    def send(self, upload, commit=False):
        return self.client.post("/api/import/", {"file": upload, **({"commit": "1"} if commit else {})})

    def totals(self):
        return m.Order.objects.count(), m.Style.objects.count(), m.POLine.objects.count()

    def test_preview_saves_nothing(self):
        data = self.send(as_upload(build_template())).json()
        self.assertEqual(data["errors"], [])
        self.assertEqual(data["counts"], {"orders": 1, "styles": 2, "po_lines": 2})
        self.assertFalse(data["saved"])
        self.assertEqual(self.totals(), (0, 0, 0))

    def test_confirm_saves_everything(self):
        self.assertTrue(self.send(as_upload(build_template()), commit=True).json()["saved"])
        self.assertEqual(self.totals(), (1, 2, 2))
        self.assertEqual(m.Order.objects.get().state, "Running")
        self.assertEqual(list(m.POLine.objects.values_list("lot", "size", "quantity")),
                         [("Lot-1", "M", 600), ("Lot-2", "L", 400)])

    def test_same_file_cannot_be_imported_twice(self):
        self.send(as_upload(build_template()), commit=True)
        data = self.send(as_upload(build_template()), commit=True).json()
        self.assertFalse(data["saved"])
        self.assertIn("already exists", " ".join(data["errors"]))
        self.assertEqual(self.totals(), (1, 2, 2))

    def test_one_bad_row_saves_nothing(self):
        book = build_template()
        book["Styles"]["F3"] = "many"
        data = self.send(as_upload(book), commit=True).json()
        self.assertTrue(data["errors"][0].startswith("Styles, row 3"))
        self.assertEqual(self.totals(), (0, 0, 0))

    def test_text_dates_are_accepted(self):
        book = build_template()
        book["Orders"]["E2"], book["Orders"]["F2"] = "01/02/2027", "2027-05-01"
        self.assertEqual(self.send(as_upload(book), commit=True).json()["errors"], [])
        self.assertEqual(str(m.Order.objects.get().order_date), "2027-02-01")

    def test_wrong_files_are_refused(self):
        self.assertEqual(self.send(SimpleUploadedFile("a.xlsx", b"not excel")).status_code, 400)
        self.assertEqual(self.send(SimpleUploadedFile("a.csv", b"a,b")).status_code, 400)
        self.assertEqual(self.send(as_upload(Workbook())).status_code, 400)

    def test_needs_login(self):
        self.client.logout()
        self.assertEqual(self.send(as_upload(build_template())).status_code, 401)
        self.assertEqual(self.client.get("/api/import/template/").status_code, 401)

    def test_template_download(self):
        response = self.client.get("/api/import/template/")
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.content.startswith(b"PK"))
