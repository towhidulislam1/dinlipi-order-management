# Dinlipi ERP: Order Management

A garments factory order management system built with Django. It covers orders, styles,
operational bulletin (OB), purchase orders, production and worker pay, style documents,
and order-wise accounting.

## Run it

You need **Python 3.10 or newer** (on Windows, tick *Add Python to PATH* when installing).
The first run needs internet to download Django.

**Windows:** double-click `run_windows.bat`.

**Mac or Linux:** run `sh run_mac_linux.sh`.

Then open http://127.0.0.1:8000/. Keep the terminal window open while you use it.

| User | Password | Use |
|---|---|---|
| `merchandiser` | `demo1234` | The application |
| `admin` | `admin1234` | The application and Django admin at `/admin/` |

### Manual setup

```
python -m venv .venv
.venv\Scripts\activate          (Windows)
source .venv/bin/activate       (Mac, Linux)
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_demo
python manage.py runserver
```

## Tests

```
python manage.py test
```

38 tests cover login, the API and the business rules.

## How it is organised

```
config/              project settings and root URLs
orders/
  models.py          database tables
  forms.py           field validation
  services.py        business rules (every change goes through here)
  serializers.py     database -> JSON for the screens
  views.py, urls.py  the API
  admin.py           Django admin
  seed.py            sample data
  tests/             automated tests
templates/index.html the single page
static/              CSS, JavaScript and font
docs/                business rules, API list and the BRS documents
```

A request travels like this: screen (`static/js/app.js`) -> `views.py` -> `services.py`
-> `models.py`. The reply carries the fresh data and the screen redraws.

## Database

SQLite by default (`db.sqlite3`, created on first run). Set the `DATABASE_URL` environment
variable to use PostgreSQL. Uploaded files go to `media/`. Back up both the database and `media/`.

## Settings (environment variables)

| Name | Default | Meaning |
|---|---|---|
| `DEMO_MODE` | `1` | Shows the demo login hint and the *Reset demo data* button |
| `ENFORCE_STAGE_LIMITS` | `0` | `1` stops a production stage from exceeding the stage before it |
| `DJANGO_DEBUG` | `1` | Keep `1` for local use |
| `DJANGO_SECRET_KEY` | generated | Saved in `.secret_key` if not set |
| `DJANGO_ALLOWED_HOSTS` | `127.0.0.1,localhost` | Comma separated host names |

## Before real factory use

This is set up to run on one computer for development and demonstration. For live use:

- Change both passwords and set `DEMO_MODE=0`.
- Deploy behind a web server with HTTPS, set `DJANGO_DEBUG=0`, run `collectstatic`, and
  turn on Django's secure cookie settings (`python manage.py check --deploy` lists them).
- Add user roles. Today every signed-in user can do everything, including accounting.
- Move to PostgreSQL if many people will work at once.
- The screens reload all data after each change. That is fine at this size, but should be
  split into smaller requests once there are hundreds of styles.

## Not included

Maintenance, Inventory, Daily Labour Cost Management and Payments are other modules. They
appear as placeholder pages only.

Demo login: merchandiser / demo1234
