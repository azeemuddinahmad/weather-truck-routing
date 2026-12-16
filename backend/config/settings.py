"""Django settings, read from the environment (and the repo-root `.env` in local dev)."""

from pathlib import Path

import environ

BASE_DIR = Path(__file__).resolve().parent.parent

env = environ.Env()
# Real environment variables win over the file, so hosted env vars are never shadowed.
env.read_env(BASE_DIR.parent / ".env")

DEBUG = env.bool("DJANGO_DEBUG", default=False)
# The API is stateless and signs nothing, so the dev fallback only matters if signing is added.
SECRET_KEY = env.str("DJANGO_SECRET_KEY", default="django-insecure-local-dev-only")
ALLOWED_HOSTS = env.list("DJANGO_ALLOWED_HOSTS", default=["localhost", "127.0.0.1"])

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
    "loggers": {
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
