"""Settings for the Dinlipi ERP order management project."""
import os
from pathlib import Path

from django.core.management.utils import get_random_secret_key

BASE_DIR = Path(__file__).resolve().parent.parent


def _secret_key():
    """Use DJANGO_SECRET_KEY if set, otherwise create one once and keep it locally."""
    if os.environ.get("DJANGO_SECRET_KEY"):
        return os.environ["DJANGO_SECRET_KEY"]
    path = BASE_DIR / ".secret_key"
    if not path.exists():
        path.write_text(get_random_secret_key(), encoding="utf-8")
    return path.read_text(encoding="utf-8").strip()


SECRET_KEY = _secret_key()
DEBUG = os.environ.get("DJANGO_DEBUG", "1") == "1"

ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "127.0.0.1,localhost").split(",")
    if host.strip()
]

CSRF_TRUSTED_ORIGINS = [
    f"https://{host}"
    for host in ALLOWED_HOSTS
    if host not in ("127.0.0.1", "localhost") and not host.startswith(".")
]

# Demo mode shows the "Reset demo data" button. Turn it off for real use.
DEMO_MODE = os.environ.get("DEMO_MODE", "1") == "1"
# When True, a stage cannot exceed the stage before it, and cutting cannot exceed the
# style quantity. Off by default because factories often cut extra pieces.
ENFORCE_STAGE_LIMITS = os.environ.get("ENFORCE_STAGE_LIMITS", "0") == "1"
MAX_UPLOAD_MB = 10

INSTALLED_APPS = [
    "jazzmin",  # admin panel theme, must stay above django.contrib.admin
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "orders",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "config.middleware.SeparateAdminSessionMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "console": {
            "format": "{asctime} {levelname} {name}: {message}",
            "style": "{",
        },
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "level": "ERROR",
            "formatter": "console",
        },
    },
    "loggers": {
        "django.request": {
            "handlers": ["console"],
            "level": "ERROR",
            "propagate": False,
        },
        "orders": {
            "handlers": ["console"],
            "level": "ERROR",
            "propagate": False,
        },
    },
    "root": {
        "handlers": ["console"],
        "level": "ERROR",
    },
}

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]

DATABASE_URL = os.environ.get("DATABASE_URL", "").strip()
if DATABASE_URL:
    import dj_database_url

    DATABASES = {
        "default": dj_database_url.config(
            default=DATABASE_URL,
            conn_max_age=600,
            ssl_require=not DEBUG,
        )
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": os.environ.get("DATABASE_PATH", BASE_DIR / "db.sqlite3"),
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = "Asia/Dhaka"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATICFILES_DIRS = [BASE_DIR / "static"]
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_ROOT = BASE_DIR / "media"  # served only through logged-in download views

STORAGES = {
    "default": {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
    },
    "staticfiles": {
        "BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# Look of the admin panel (/admin/).
JAZZMIN_SETTINGS = {
    "site_title": "Dinlipi ERP Admin",
    "site_header": "Dinlipi ERP",
    "site_brand": "Dinlipi ERP",
    "welcome_sign": "Dinlipi ERP Admin",
    "site_logo": "img/logo.svg",
    "login_logo": "img/logo.svg",
    "copyright": "Dinlipi Fashion",
    "search_model": ["orders.Order", "orders.Style"],
    "topmenu_links": [{"name": "Open ERP", "url": "index", "new_window": False}],
    "order_with_respect_to": [
        "orders",
        "orders.order",
        "orders.style",
        "orders.operation",
        "orders.poline",
        "orders.productionentry",
        "orders.styledocument",
        "orders.accountentry",
        "orders.buyer",
        "orders.employee",
        "orders.accounthead",
        "auth",
    ],
    "icons": {
        "auth.user": "fas fa-user",
        "auth.group": "fas fa-users",
        "orders.order": "fas fa-clipboard-list",
        "orders.style": "fas fa-tshirt",
        "orders.operation": "fas fa-cogs",
        "orders.poline": "fas fa-file-invoice",
        "orders.productionentry": "fas fa-industry",
        "orders.styledocument": "fas fa-folder-open",
        "orders.accountentry": "fas fa-money-bill-wave",
        "orders.buyer": "fas fa-handshake",
        "orders.employee": "fas fa-id-badge",
        "orders.accounthead": "fas fa-book",
    },
    "custom_css": "css/admin.css",
    "use_google_fonts_cdn": False,
    "show_ui_builder": False,
}

JAZZMIN_UI_TWEAKS = {
    "primary": "#2d7d93",
    "sidebar_theme": "dark",
    "navbar_fixed": True,
}