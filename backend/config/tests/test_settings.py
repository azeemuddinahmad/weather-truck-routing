import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parents[2]

READ_SETTINGS = """
import json, logging
import django
from django.conf import settings
django.setup()
logging.getLogger("django.request").error("request failed")
# A runtime may add its own root handler; the api logger must not print through it too.
logging.basicConfig()
logging.getLogger("api.views").warning("provider trouble")
print(json.dumps({
    "DEBUG": settings.DEBUG,
    "SECRET_KEY": settings.SECRET_KEY,
    "ALLOWED_HOSTS": settings.ALLOWED_HOSTS,
}))
"""


def load_settings(**env):
    """load_settings imports the settings in a fresh interpreter; .env fills only unset names."""
    return subprocess.run(
        [sys.executable, "-c", READ_SETTINGS],
        cwd=BACKEND,
        env={"PATH": os.environ["PATH"], "DJANGO_SETTINGS_MODULE": "config.settings", **env},
        capture_output=True,
        text=True,
        timeout=30,
    )


def settings_of(result):
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


@pytest.mark.parametrize("vercel_env", ["production", "preview"])
def test_deployed_settings_refuse_to_start_without_a_secret_key(vercel_env):
    result = load_settings(VERCEL_ENV=vercel_env, DJANGO_SECRET_KEY="")

    assert result.returncode != 0
    assert "ImproperlyConfigured: DJANGO_SECRET_KEY is missing" in result.stderr


def test_deployed_settings_use_the_secret_key_and_keep_debug_off():
    settings = settings_of(
        load_settings(VERCEL_ENV="production", DJANGO_SECRET_KEY="s3cret", DJANGO_DEBUG="true")
    )

    assert settings["SECRET_KEY"] == "s3cret"
    assert settings["DEBUG"] is False


def test_deployed_settings_take_a_secret_key_that_starts_with_a_dollar_sign():
    settings = settings_of(load_settings(VERCEL_ENV="production", DJANGO_SECRET_KEY="$3cret"))

    assert settings["SECRET_KEY"] == "$3cret"


def test_deployed_settings_allow_vercel_domains_and_listed_hosts():
    settings = settings_of(
        load_settings(
            VERCEL_ENV="production",
            DJANGO_SECRET_KEY="s3cret",
            DJANGO_ALLOWED_HOSTS="trucks.example.com",
        )
    )

    assert settings["ALLOWED_HOSTS"] == ["trucks.example.com", ".vercel.app"]


def test_deployed_settings_log_request_errors_to_stderr():
    result = load_settings(VERCEL_ENV="production", DJANGO_SECRET_KEY="s3cret")

    assert "request failed" in result.stderr


def test_deployed_settings_log_api_trouble_once_to_stderr_with_its_level():
    result = load_settings(VERCEL_ENV="production", DJANGO_SECRET_KEY="s3cret")

    assert "WARNING api.views: provider trouble" in result.stderr
    assert result.stderr.count("provider trouble") == 1


@pytest.mark.parametrize("vercel_env", ["", "development"])
def test_local_settings_fall_back_to_a_dev_secret_key(vercel_env):
    settings = settings_of(
        load_settings(
            VERCEL_ENV=vercel_env,
            DJANGO_SECRET_KEY="",
            DJANGO_DEBUG="true",
            DJANGO_ALLOWED_HOSTS="localhost",
        )
    )

    assert settings["SECRET_KEY"].startswith("django-insecure-")
    assert settings["DEBUG"] is True
    assert settings["ALLOWED_HOSTS"] == ["localhost"]
