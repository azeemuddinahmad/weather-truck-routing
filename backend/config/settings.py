"""Django settings, read from the environment (and the repo-root `.env` in local dev)."""

import os
from pathlib import Path

import environ
from django.core.exceptions import ImproperlyConfigured

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env()
# Real environment variables win over the file, so hosted env vars are never shadowed.
env.read_env(BASE_DIR.parent / ".env")

# Vercel sets VERCEL_ENV on deployed builds and functions (`vercel dev` sets "development").
DEPLOYED = env.str("VERCEL_ENV", default="") in {"production", "preview"}

DEBUG = not DEPLOYED and env.bool("DJANGO_DEBUG", default=False)

# Read directly: django-environ would treat a key starting with "$" as a reference to another var.
SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
if not SECRET_KEY:
    if DEPLOYED:
        raise ImproperlyConfigured(
            "DJANGO_SECRET_KEY is missing: set it in the Vercel project's environment variables."
        )
    # The API is stateless and signs nothing, so a fixed key is safe for local runs.
    SECRET_KEY = "django-insecure-local-dev-only"

ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])
if DEPLOYED:
    # Vercel routes requests by host, so only this project's *.vercel.app domains reach it.
    ALLOWED_HOSTS.append(".vercel.app")

TOMTOM_API_KEY = env.str("TOMTOM_API_KEY", default="")

INSTALLED_APPS = [
    "rest_framework",
    "api",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

# No models, sessions or users: the app runs without a database.
DATABASES = {}

# Per-instance memory only: no shared store. One plan can cache thousands of weather hours.
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "OPTIONS": {"MAX_ENTRIES": 50_000},
    }
}

# httpx logs request URLs at INFO, and TomTom's carry the API key.
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {"plain": {"format": "%(levelname)s %(name)s: %(message)s"}},
    "handlers": {"stderr": {"class": "logging.StreamHandler", "formatter": "plain"}},
    "loggers": {
        # Django prints request errors only when DEBUG is on; deployed logs need them too.
        "django.request": {"handlers": ["stderr"], "level": "ERROR", "propagate": False},
        # Why TomTom failed; not propagated, so a root handler can't print it twice.
        "api": {"handlers": ["stderr"], "level": "WARNING", "propagate": False},
        "httpx": {"level": "WARNING"},
        "httpcore": {"level": "WARNING"},
    },
}

TIME_ZONE = "UTC"
USE_TZ = True

REST_FRAMEWORK = {
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    # Without this DRF imports django.contrib.auth, which is not installed.
    "UNAUTHENTICATED_USER": None,
}
