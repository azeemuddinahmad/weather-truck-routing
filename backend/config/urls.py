"""Root URL configuration: every endpoint lives under `/api/`."""

from django.urls import include, path

urlpatterns = [
    path("api/", include("api.urls")),
]
