import ipaddress
import socket
from urllib.parse import urlparse


class SSRFError(ValueError):
    """Raised when an outbound HTTP target is blocked by SSRF protection."""


def _is_blocked_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_outbound_url(url: str, *, allow_private: bool = False) -> str:
    parsed = urlparse(url.strip())
    if parsed.scheme not in ("http", "https"):
        raise SSRFError(f"Blocked URL scheme '{parsed.scheme}'. Only http and https are allowed.")
    host = parsed.hostname
    if not host:
        raise SSRFError("URL must include a valid hostname.")

    if allow_private:
        return url

    lower_host = host.lower()
    if lower_host in ("localhost", "localhost.localdomain", "metadata.google.internal"):
        raise SSRFError(f"Blocked internal hostname '{host}'.")

    # Check literal IP first
    try:
        if _is_blocked_ip(host):
            raise SSRFError(f"Blocked private/internal IP address '{host}'.")
        return url
    except ValueError:
        pass

    # Resolve DNS and verify all returned addresses are public
    try:
        infos = socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80))
    except socket.gaierror as exc:
        raise SSRFError(f"Could not resolve hostname '{host}': {exc}") from exc

    for info in infos:
        addr = info[4][0]
        if _is_blocked_ip(addr):
            raise SSRFError(f"Hostname '{host}' resolved to blocked IP '{addr}'.")

    return url
