"""Errors the provider clients raise; messages never include request URLs, which carry keys."""


class ProviderError(Exception):
    """ProviderError means a provider failed or sent a response the client can't use."""


class ProviderRefused(ProviderError):
    """ProviderRefused means a provider turned down the request over rate limit or quota (429)."""


class NoRouteFound(ProviderError):
    """NoRouteFound means no truck route joins the places, or one isn't near a road."""
