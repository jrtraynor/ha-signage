"""Constants for Signage."""

import hashlib
from urllib.parse import urlsplit

DOMAIN = "ha_signage"
PLATFORMS = ["switch", "select", "media_player"]

CONF_PLAYLISTS = "playlists"
CONF_SCREENS = "screens"
CONF_FILES = "files"
CONF_PICTURE_SECONDS = "picture_seconds"
CONF_SHUFFLE = "shuffle"
CONF_MEDIA_PLAYER = "media_player"
CONF_PLAYLIST = "playlist"
CONF_NAME = "name"
CONF_KIND = "kind"
KIND_CAST = "cast"  # a Cast TV: Home Assistant casts each file in turn
KIND_PC = "pc"  # a PC running the signage agent: it gets the playlist over MQTT

# schedule (per screen)
CONF_ENABLED = "enabled"  # screen on/off: off = stopped, powered off, schedule ignored
CONF_SCHEDULE = "schedule"  # {"mode": "default"|"own"|"none", "days": [0..6, Monday = 0], "start": "HH:MM", "end": "HH:MM", "keep_on": bool}
CONF_DEFAULT_SCHEDULE = "default_schedule"  # {"days", "start", "end", "keep_on", "workday_entity"}
CONF_WORKDAY_ENTITY = "workday_entity"  # optional on/off entity: only run while it is on
MODE_DEFAULT, MODE_OWN, MODE_NONE = "default", "own", "none"
CONF_POWER_ENTITY = "power_entity"  # optional: turned on at the start, off at the end
CONF_START_VOLUME = "start_volume"  # optional 0-100, set after powering on
POWER_ON_WAIT = 15  # seconds between powering a TV on and starting its playlist
DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"]

MQTT_PREFIX = "ha_signage"
PC_URL_DAYS = 7  # download links sent to PCs last this long
PC_REPUBLISH_HOURS = 12  # and are renewed this often

DEFAULT_PICTURE_SECONDS = 150

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp"}
VIDEO_EXTENSIONS = {".mp4", ".m4v", ".mov", ".mkv", ".webm", ".avi"}

THUMB_URL = "/api/ha_signage/thumb/{key}"
RTSP_PROXY_URL = "/api/ha_signage/rtsp/{stream_id}"
DISPLAY_PLAYLIST_URL = "/api/ha_signage/display/{screen_id}/playlist"
DISPLAY_STATUS_URL = "/api/ha_signage/display/{screen_id}/status"


def signal_screen_update(screen_id: str) -> str:
    """Dispatcher signal sent when a screen starts, stops or shows a new file."""
    return f"{DOMAIN}_update_{screen_id}"


def is_rtsp_url(value: str) -> bool:
    """Return True if value is an RTSP/RTSPS stream URL."""
    return isinstance(value, str) and value.strip().lower().startswith(("rtsp://", "rtsps://"))


def rtsp_stream_id(url: str) -> str:
    """Stable 16-char hex ID for an RTSP stream URL (used for the HA proxy endpoint)."""
    return hashlib.sha1(url.strip().encode()).hexdigest()[:16]


def rtsp_label(url: str) -> str:
    """Human-readable label for an RTSP URL with credentials stripped."""
    parsed = urlsplit(url.strip())
    host = parsed.hostname or ""
    port = f":{parsed.port}" if parsed.port else ""
    path = parsed.path or ""
    return f"{host}{port}{path}" or "RTSP stream"


def normalize_playlist_item(entry: str | dict) -> dict[str, str | int | None]:
    """Normalize a playlist item (legacy string path or {file, duration, title} dict)."""
    if isinstance(entry, str):
        return {"file": entry, "duration": None, "title": None}
    file_path = str(entry.get("file", "")).strip()
    raw_duration = entry.get("duration")
    duration: int | None = None
    if raw_duration is not None and raw_duration != "":
        val = int(raw_duration)
        if val > 0:
            duration = val
    raw_title = entry.get("title")
    title = str(raw_title).strip() if raw_title else None
    return {"file": file_path, "duration": duration, "title": title or None}


def playlist_items(playlist: dict | None) -> list[dict[str, str | int | None]]:
    """Return normalized playlist items: [{'file': rel, 'duration': int | None}, ...]."""
    if not playlist:
        return []
    items = []
    for entry in playlist.get(CONF_FILES, []):
        item = normalize_playlist_item(entry)
        if item["file"]:
            items.append(item)
    return items


def playlist_file_names(playlist: dict | None) -> list[str]:
    """Return just the relative file paths in a playlist."""
    return [item["file"] for item in playlist_items(playlist)]
