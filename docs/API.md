# API

All endpoints need a signed-in session, except `me` and `login`. Changes need the CSRF
token in the `X-CSRFToken` header. A successful change returns `{state, message}`.
A refused one returns `{error}` with status 400, 401 or 404.

| Method | URL | Purpose |
|---|---|---|
| GET | `/api/me/` | Current user and data |
| POST | `/api/login/`, `/api/logout/` | Sign in or out |
| GET | `/api/state/` | All data |
| POST | `/api/reset/` | Reload sample data (demo mode) |
| POST | `/api/orders/` | New order |
| POST | `/api/orders/<id>/` | Edit order |
| POST | `/api/orders/<id>/styles/` | Add style |
| POST | `/api/orders/<id>/entries/` | Add accounting entry (form data with files) |
| POST, DELETE | `/api/entries/<id>/` | Edit or delete entry |
| POST | `/api/heads/` | Add account head |
| POST | `/api/styles/<id>/status/<ob, po, prod or docs>/` | Set status |
| POST | `/api/styles/<id>/operations/` | Add operation |
| PATCH, DELETE | `/api/operations/<id>/` | Edit one field or remove |
| POST | `/api/operations/<id>/assign/` | Assign employees |
| POST | `/api/styles/<id>/copy-previous/` | Copy previous day |
| POST, DELETE | `/api/styles/<id>/po/` | Add or remove PO |
| POST | `/api/styles/<id>/po/edit/`, `/po/lot/` | Edit PO, add lot |
| PATCH, DELETE | `/api/po-lines/<id>/` | Edit or remove lot line |
| POST, DELETE | `/api/styles/<id>/production/` | Add output, remove a day's stage |
| POST | `/api/styles/<id>/documents/` | Upload files |
| DELETE | `/api/documents/<id>/` | Delete file |
| GET | `/files/style/<id>/`, `/files/entry/<id>/` | Open or download a file |
| GET | `/api/import/template/` | Download the Excel template |
| POST | `/api/import/` | Check an Excel file; `commit=1` saves it (all rows or nothing) |
