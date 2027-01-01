"""What the Signage page (panel.js) talks to: websocket commands and uploads.

Any logged-in user may use them: the page is for the people who run the
screens, not only admins.
"""

from __future__ import annotations

import asyncio
import copy
from datetime import timedelta
from pathlib import Path
import re
from urllib.parse import quote

from aiohttp import web
import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.components.http import HomeAssistantView
from homeassistant.components.http.auth import async_sign_path
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError

from .schedule import (
    async_set_enabled,
    async_switch_screen,
    default_schedule,
    describe as describe_schedule,
    effective,
    screen_mode,
)
from .const import (
    CONF_DEFAULT_SCHEDULE,
    CONF_POWER_ENTITY,
    CONF_SCHEDULE,
    CONF_WORKDAY_ENTITY,
    CONF_FILES,
    CONF_KIND,
    CONF_NAME,
    CONF_PICTURE_SECONDS,
    CONF_PLAYLIST,
    CONF_PLAYLISTS,
    CONF_SCREENS,
    CONF_SHUFFLE,
    DEFAULT_PICTURE_SECONDS,
    DISPLAY_PLAYLIST_URL,
    DISPLAY_STATUS_URL,
    DOMAIN,
    IMAGE_EXTENSIONS,
    KIND_CAST,
    KIND_PC,
    PC_URL_DAYS,
    RTSP_PROXY_URL,
    THUMB_URL,
    VIDEO_EXTENSIONS,
    is_rtsp_url,
    normalize_playlist_item,
    playlist_file_names,
    playlist_items,
    rtsp_stream_id,
)

UPLOAD_URL = "/api/ha_signage/upload"
MAX_UPLOAD = 1024 * 1024 * 1024  # 1 GB


def _entry(hass: HomeAssistant):
    entries = hass.config_entries.async_loaded_entries(DOMAIN)
    if not entries:
        raise HomeAssistantError("Signage is not loaded")
    return entries[0]


def _sign_thumb(hass: HomeAssistant, info: dict | None) -> str | None:
    if not info or not info.get("thumb"):
        return None
    return async_sign_path(
        hass,
        THUMB_URL.format(key=f"{info['thumb']}.jpg"),
        timedelta(days=1),
        use_content_user=True,
    )


def _sign_media(hass: HomeAssistant, rel: str) -> str:
    path = f"/media/local/{rel}"
    signed = async_sign_path(
        hass,
        path,
        timedelta(days=1),
        use_content_user=True,
    )
    query = signed.split("?", 1)[1]
    return f"{quote(path)}?{query}"


def _name(hass: HomeAssistant, entity_id: str | None) -> str | None:
    if not entity_id:
        return None
    state = hass.states.get(entity_id)
    return state.name if state else entity_id


def _save(hass: HomeAssistant, entry, options: dict) -> None:
    # saving reloads the integration; playing screens carry on
    hass.config_entries.async_update_entry(entry, options=options)


@callback
def async_register(hass: HomeAssistant) -> None:
    for command in (
        ws_state,
        ws_browse,
        ws_scan_files,
        ws_create_folder,
        ws_rename_file,
        ws_save_playlist,
        ws_delete_playlist,
        ws_set_screen,
        ws_screen_power,
        ws_delete_file,
        ws_set_schedule,
        ws_set_default_schedule,
        ws_set_enabled,
    ):
        websocket_api.async_register_command(hass, command)
    hass.http.register_view(UploadView(hass))
    hass.http.register_view(RtspProxyView(hass))
    hass.http.register_view(DisplayPlaylistView(hass))
    hass.http.register_view(DisplayStatusView(hass))


@websocket_api.websocket_command({vol.Required("type"): "ha_signage/state"})
@websocket_api.async_response
async def ws_state(hass, connection, msg):
    from . import async_get_library
    from .pc import PcScreen

    entry = _entry(hass)
    library = await async_get_library(hass)
    playlists = []
    for name, pl in sorted(entry.options.get(CONF_PLAYLISTS, {}).items(), key=lambda x: x[0].lower()):
        items = []
        for item in playlist_items(pl):
            rel = item["file"]
            is_rtsp = is_rtsp_url(rel)
            cached = None if is_rtsp else library.cached_info(rel)
            entry_item = {
                "file": rel,
                "duration": item["duration"],
                "title": item.get("title") or library.title(rel),
                "kind": library.kind(rel),
                "media_duration": cached.get("duration") if cached else None,
                "thumb": _sign_thumb(hass, cached),
            }
            if is_rtsp:
                entry_item["proxy_url"] = async_sign_path(
                    hass,
                    RTSP_PROXY_URL.format(stream_id=rtsp_stream_id(rel)),
                    timedelta(days=PC_URL_DAYS),
                    use_content_user=True,
                )
            items.append(entry_item)
        playlists.append(
            {
                "name": name,
                "files": [i["file"] for i in items],
                "items": items,
                "picture_seconds": pl.get(CONF_PICTURE_SECONDS, DEFAULT_PICTURE_SECONDS),
                "shuffle": pl.get(CONF_SHUFFLE, True),
            }
        )
    screens = []
    for screen_id, player in entry.runtime_data.items():
        screen = player.screen
        item = {
            "id": screen_id,
            "name": screen.get(CONF_NAME) or screen_id,
            "kind": screen.get(CONF_KIND, KIND_CAST),
            "playlist": screen.get(CONF_PLAYLIST),
            "picture_seconds": screen.get(CONF_PICTURE_SECONDS) or 0,
            "enabled": screen.get("enabled", True),
            "mode": screen_mode(screen),
            "schedule": {
                "days": [0, 1, 2, 3, 4], "start": "08:30", "end": "18:00", "keep_on": False,
                **{k: v for k, v in (screen.get(CONF_SCHEDULE) or {}).items() if k in ("days", "start", "end", "keep_on")},
            },
            "schedule_text": describe_schedule(effective(entry.options, screen)),
            "keep_on": bool((effective(entry.options, screen) or {}).get("keep_on")),
            "workday_name": _name(hass, (effective(entry.options, screen) or {}).get("workday_entity")),
            "workday_entity": screen.get(CONF_WORKDAY_ENTITY),
            "power_name": _name(hass, screen.get(CONF_POWER_ENTITY)),
        }
        if isinstance(player, PcScreen):
            online = player.is_online
            status = player.status if online else {}
            rel = status.get("file")
            item.update(
                online=online,
                last_seen=player.last_seen,
                state=status.get("state", "off") if online else "offline",
                now_file=rel,
                now_title=library.title(rel) if rel else None,
            )
        else:
            item.update(
                online=True,
                state="playing" if player.running else "stopped",
                now_file=player.now_file,
                now_title=player.now_showing,
            )
        now_file = item["now_file"]
        if now_file and not is_rtsp_url(now_file):
            info = library.cached_info(now_file) or await library.async_info(now_file)
            item["now_thumb"] = _sign_thumb(hass, info)
        else:
            item["now_thumb"] = None
        screens.append(item)
    screens.sort(key=lambda s: s["name"].lower())
    default = default_schedule(entry.options)
    connection.send_result(
        msg["id"],
        {
            "playlists": playlists,
            "screens": screens,
            "default_schedule": {
                **{k: default[k] for k in ("days", "start", "end", "keep_on")},
                "text": describe_schedule(default),
                "workday_name": _name(hass, default.get("workday_entity")),
                "workday_entity": default.get("workday_entity"),
            },
            "workday_sensors": _workday_sensors(hass),
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_signage/browse",
        vol.Optional("path", default=""): str,
    }
)
@websocket_api.async_response
async def ws_browse(hass, connection, msg):
    """List immediate subfolders and files in one folder without blocking on ffmpeg."""
    from . import async_get_library

    library = await async_get_library(hass)
    path = msg["path"].strip().strip("/")
    try:
        folders, rels = await library.async_list_folder(path)
    except (ValueError, FileNotFoundError) as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    files = []
    for rel in rels:
        cached = library.cached_info(rel)
        files.append(
            {
                "name": rel,
                "title": library.title(rel),
                "kind": library.kind(rel),
                "duration": cached.get("duration") if cached else None,
                "thumb": _sign_thumb(hass, cached),
                "media_url": _sign_media(hass, rel),
                "scanned": cached is not None,
            }
        )
    connection.send_result(
        msg["id"],
        {"path": path, "folders": folders, "files": files},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_signage/scan_files",
        vol.Required("files"): [vol.All(str, vol.Strip, vol.Length(min=1))],
    }
)
@websocket_api.async_response
async def ws_scan_files(hass, connection, msg):
    """Generate thumbnails and durations for a small batch of uncached files."""
    from . import async_get_library

    library = await async_get_library(hass)
    limit = asyncio.Semaphore(2)

    async def scan_one(rel: str) -> dict | None:
        if not await library.async_file_exists(rel):
            return None
        async with limit:
            info = await library.async_info(rel)
        if info is None:
            return None
        return {
            "name": rel,
            "title": library.title(rel),
            "kind": library.kind(rel),
            "duration": info.get("duration"),
            "thumb": _sign_thumb(hass, info),
            "media_url": _sign_media(hass, rel),
            "scanned": True,
        }

    results = await asyncio.gather(*(scan_one(rel) for rel in msg["files"][:12]))
    connection.send_result(
        msg["id"],
        {"files": [r for r in results if r is not None]},
    )


_PLAYLIST_ITEM = vol.Any(
    vol.All(str, vol.Strip, vol.Length(min=1)),
    vol.Schema(
        {
            vol.Required("file"): vol.All(str, vol.Strip, vol.Length(min=1)),
            vol.Optional("duration", default=None): vol.Any(
                None, vol.All(vol.Coerce(int), vol.Range(min=1, max=86400))
            ),
            vol.Optional("title", default=None): vol.Any(
                None, vol.All(str, vol.Strip, vol.Length(max=80))
            ),
        }
    ),
)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_signage/save_playlist",
        vol.Optional("old_name"): str,
        vol.Required("name"): vol.All(str, vol.Strip, vol.Length(min=1, max=60)),
        vol.Required("files"): [_PLAYLIST_ITEM],
        vol.Required("picture_seconds"): vol.All(vol.Coerce(int), vol.Range(min=1, max=86400)),
        vol.Required("shuffle"): bool,
    }
)
@callback
def ws_save_playlist(hass, connection, msg):
    entry = _entry(hass)
    options = copy.deepcopy(dict(entry.options))
    playlists = options.setdefault(CONF_PLAYLISTS, {})
    old, name = msg.get("old_name"), msg["name"]
    if name != old and name in playlists:
        connection.send_error(msg["id"], "name_exists", "There is already a playlist with that name.")
        return
    if old and old != name:
        playlists.pop(old, None)
        for screen in options.get(CONF_SCREENS, {}).values():
            if screen.get(CONF_PLAYLIST) == old:
                screen[CONF_PLAYLIST] = name
    stored_files = []
    for raw in msg["files"]:
        item = normalize_playlist_item(raw)
        if not item["file"]:
            continue
        entry_dict: dict = {"file": item["file"]}
        if item["duration"] is not None:
            entry_dict["duration"] = item["duration"]
        if item.get("title"):
            entry_dict["title"] = item["title"]
        stored_files.append(entry_dict)
    playlists[name] = {
        CONF_FILES: stored_files,
        CONF_PICTURE_SECONDS: msg["picture_seconds"],
        CONF_SHUFFLE: msg["shuffle"],
    }
    _save(hass, entry, options)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {vol.Required("type"): "ha_signage/delete_playlist", vol.Required("name"): str}
)
@callback
def ws_delete_playlist(hass, connection, msg):
    entry = _entry(hass)
    options = copy.deepcopy(dict(entry.options))
    users = [
        s.get(CONF_NAME) or sid
        for sid, s in options.get(CONF_SCREENS, {}).items()
        if s.get(CONF_PLAYLIST) == msg["name"]
    ]
    if users:
        connection.send_error(
            msg["id"], "in_use", "Screens still play this playlist: " + ", ".join(users)
        )
        return
    options.get(CONF_PLAYLISTS, {}).pop(msg["name"], None)
    _save(hass, entry, options)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_signage/set_screen",
        vol.Required("screen_id"): str,
        vol.Optional("playlist"): str,
        vol.Optional("picture_seconds"): vol.All(vol.Coerce(int), vol.Range(min=0, max=86400)),
    }
)
@callback
def ws_set_screen(hass, connection, msg):
    entry = _entry(hass)
    options = copy.deepcopy(dict(entry.options))
    screen = options.get(CONF_SCREENS, {}).get(msg["screen_id"])
    if screen is None:
        connection.send_error(msg["id"], "not_found", "No such screen")
        return
    if "playlist" in msg:
        if msg["playlist"] not in options.get(CONF_PLAYLISTS, {}):
            connection.send_error(msg["id"], "not_found", "No such playlist")
            return
        screen[CONF_PLAYLIST] = msg["playlist"]
    if "picture_seconds" in msg:
        screen[CONF_PICTURE_SECONDS] = msg["picture_seconds"]
    _save(hass, entry, options)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_signage/screen_power",
        vol.Required("screen_id"): str,
        vol.Required("on"): bool,
    }
)
@callback
def ws_screen_power(hass, connection, msg):
    """Start or stop a Cast TV's playlist by hand (the TV's power is left alone)."""
    from .player import ScreenPlayer

    player = _entry(hass).runtime_data.get(msg["screen_id"])
    if not isinstance(player, ScreenPlayer):
        connection.send_error(msg["id"], "not_supported", "Only Cast TVs can be started here")
        return
    async_switch_screen(hass, player.screen_id, msg["on"], power=False)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_signage/create_folder",
        vol.Optional("path", default=""): str,
        vol.Required("name"): vol.All(str, vol.Strip, vol.Length(min=1, max=100)),
    }
)
@websocket_api.async_response
async def ws_create_folder(hass, connection, msg):
    """Create a new subfolder inside the given media folder."""
    from . import async_get_library

    library = await async_get_library(hass)
    parent_rel = msg["path"].strip().strip("/")
    folder_name = re.sub(r"[\x00-\x1f/\\]", "", msg["name"]).strip()
    if not folder_name or folder_name in (".", "..") or folder_name.startswith("."):
        connection.send_error(msg["id"], "invalid", "Invalid folder name")
        return
    try:
        parent = await hass.async_add_executor_job(library.resolve_folder, parent_rel)
    except (ValueError, FileNotFoundError) as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    target = parent / folder_name
    if await hass.async_add_executor_job(target.exists):
        connection.send_error(msg["id"], "exists", f"Folder {folder_name} already exists")
        return
    await hass.async_add_executor_job(target.mkdir)
    rel = f"{parent_rel}/{folder_name}" if parent_rel else folder_name
    connection.send_result(msg["id"], {"name": folder_name, "path": rel})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_signage/rename_file",
        vol.Required("old_name"): vol.All(str, vol.Strip, vol.Length(min=1)),
        vol.Required("new_name"): vol.All(str, vol.Strip, vol.Length(min=1, max=200)),
    }
)
@websocket_api.async_response
async def ws_rename_file(hass, connection, msg):
    """Rename a media file on disk and update any playlists referencing it."""
    from . import async_get_library

    entry = _entry(hass)
    library = await async_get_library(hass)
    old_rel = msg["old_name"].strip().strip("/")
    if not await library.async_file_exists(old_rel):
        connection.send_error(msg["id"], "not_found", "No such file")
        return
    old_path = (library.root / old_rel).resolve()
    raw_new = re.sub(r"[\x00-\x1f/\\]", "", msg["new_name"]).strip()
    if not raw_new or raw_new in (".", "..") or raw_new.startswith("."):
        connection.send_error(msg["id"], "invalid", "Invalid file name")
        return
    # Preserve extension if the user omitted it
    if not Path(raw_new).suffix:
        raw_new += old_path.suffix
    if Path(raw_new).suffix.lower() not in IMAGE_EXTENSIONS | VIDEO_EXTENSIONS:
        connection.send_error(msg["id"], "invalid", "Unsupported file extension")
        return
    new_path = old_path.with_name(raw_new)
    if new_path == old_path:
        connection.send_result(msg["id"], {"old_name": old_rel, "new_name": old_rel, "updated_playlists": []})
        return
    if await hass.async_add_executor_job(new_path.exists):
        connection.send_error(msg["id"], "exists", f"There is already a file called {raw_new}")
        return
    await hass.async_add_executor_job(old_path.rename, new_path)
    parent_rel = old_rel.rsplit("/", 1)[0] if "/" in old_rel else ""
    new_rel = f"{parent_rel}/{raw_new}" if parent_rel else raw_new
    if old_rel in library._cache:  # noqa: SLF001
        library._cache[new_rel] = library._cache.pop(old_rel)  # noqa: SLF001
        library._store.async_delay_save(lambda: library._cache, 10)  # noqa: SLF001

    options = copy.deepcopy(dict(entry.options))
    updated_playlists = []
    for pl_name, pl in options.get(CONF_PLAYLISTS, {}).items():
        changed = False
        new_files = []
        for raw_item in pl.get(CONF_FILES, []):
            item = normalize_playlist_item(raw_item)
            if item["file"] == old_rel:
                changed = True
                item["file"] = new_rel
            entry_dict: dict = {"file": item["file"]}
            if item["duration"] is not None:
                entry_dict["duration"] = item["duration"]
            if item.get("title"):
                entry_dict["title"] = item["title"]
            new_files.append(entry_dict)
        if changed:
            pl[CONF_FILES] = new_files
            updated_playlists.append(pl_name)
    if updated_playlists:
        _save(hass, entry, options)
    connection.send_result(
        msg["id"],
        {"old_name": old_rel, "new_name": new_rel, "updated_playlists": updated_playlists},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_signage/delete_file",
        vol.Required("name"): str,
        vol.Optional("force", default=False): bool,
    }
)
@websocket_api.async_response
async def ws_delete_file(hass, connection, msg):
    """Delete a file from the media folder (and remove it from playlists if force=True)."""
    from . import async_get_library

    entry = _entry(hass)
    name = msg["name"]
    used = [
        pl_name
        for pl_name, pl in entry.options.get(CONF_PLAYLISTS, {}).items()
        if name in playlist_file_names(pl)
    ]
    if used and not msg["force"]:
        connection.send_error(msg["id"], "in_use", "Used by playlist " + ", ".join(used))
        return
    library = await async_get_library(hass)
    if not await library.async_file_exists(name):
        connection.send_error(msg["id"], "not_found", "No such file")
        return
    path = (library.root / name).resolve()
    await hass.async_add_executor_job(path.unlink)
    library._cache.pop(name, None)  # noqa: SLF001
    if used:
        options = copy.deepcopy(dict(entry.options))
        for pl_name in used:
            pl = options.get(CONF_PLAYLISTS, {}).get(pl_name)
            if not pl:
                continue
            pl[CONF_FILES] = [
                raw_item
                for raw_item in pl.get(CONF_FILES, [])
                if normalize_playlist_item(raw_item)["file"] != name
            ]
        _save(hass, entry, options)
    connection.send_result(msg["id"], {"removed_from": used})


class UploadView(HomeAssistantView):
    """Upload pictures and videos into the media folder (or a subfolder)."""

    url = UPLOAD_URL
    name = f"api:{DOMAIN}:upload"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def post(self, request: web.Request) -> web.Response:
        from . import async_get_library

        hass = self.hass
        request._client_max_size = MAX_UPLOAD  # noqa: SLF001
        library = await async_get_library(hass)
        folder = request.query.get("folder", "").strip().strip("/")
        try:
            target_dir = await hass.async_add_executor_job(library.resolve_folder, folder)
        except (ValueError, FileNotFoundError) as err:
            return self.json_message(str(err), 400)
        reader = await request.multipart()
        saved = []
        while (field := await reader.next()) is not None:
            if field.name != "file" or not field.filename:
                continue
            name = Path(field.filename).name
            name = re.sub(r"[\x00-\x1f/\\\\]", "", name).strip()
            if not name or name.startswith(".") or Path(name).suffix.lower() not in IMAGE_EXTENSIONS | VIDEO_EXTENSIONS:
                return self.json_message(f"Not a picture or video: {field.filename}", 400)
            target = target_dir / name
            if await hass.async_add_executor_job(target.exists):
                return self.json_message(f"There is already a file called {name}", 409)
            part = target.with_name(f".{name}.part")
            handle = await hass.async_add_executor_job(part.open, "wb")
            try:
                while chunk := await field.read_chunk(1 << 20):
                    await hass.async_add_executor_job(handle.write, chunk)
            finally:
                await hass.async_add_executor_job(handle.close)
            await hass.async_add_executor_job(part.replace, target)
            saved.append(f"{folder}/{name}" if folder else name)
        return self.json({"saved": saved})


def _find_rtsp_url(hass: HomeAssistant, stream_id: str) -> str | None:
    """Resolve a stream_id only to an RTSP URL configured in a Signage playlist."""
    try:
        entry = _entry(hass)
    except HomeAssistantError:
        return None
    for pl in entry.options.get(CONF_PLAYLISTS, {}).values():
        for item in playlist_items(pl):
            rel = item["file"]
            if is_rtsp_url(rel) and rtsp_stream_id(rel) == stream_id:
                return rel
    return None


class RtspProxyView(HomeAssistantView):
    """Proxies a configured RTSP stream over HTTP via ffmpeg for remote displays."""

    url = RTSP_PROXY_URL
    name = f"api:{DOMAIN}:rtsp_proxy"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, stream_id: str) -> web.StreamResponse:
        from . import async_get_library

        if not re.fullmatch(r"[0-9a-f]{16}", stream_id):
            raise web.HTTPNotFound
        rtsp_url = _find_rtsp_url(self.hass, stream_id)
        if not rtsp_url:
            raise web.HTTPNotFound
        library = await async_get_library(self.hass)
        if not library.ffmpeg:
            return self.json_message("ffmpeg is not available on Home Assistant", 503)

        fmt = request.query.get("format", "ts").lower()
        if fmt == "mp4":
            content_type = "video/mp4"
            out_args = [
                "-c:v", "copy", "-c:a", "aac",
                "-movflags", "frag_keyframe+empty_moov+default_base_moof",
                "-f", "mp4", "pipe:1",
            ]
        else:
            content_type = "video/mp2t"
            out_args = [
                "-c:v", "copy", "-c:a", "aac",
                "-f", "mpegts", "pipe:1",
            ]

        proc = await asyncio.create_subprocess_exec(
            library.ffmpeg,
            "-hide_banner",
            "-loglevel", "error",
            "-rtsp_transport", "tcp",
            "-fflags", "nobuffer",
            "-flags", "low_delay",
            "-i", rtsp_url,
            *out_args,
            stdin=asyncio.subprocess.DEVNULL,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.DEVNULL,
        )
        response = web.StreamResponse(
            status=200,
            headers={
                "Content-Type": content_type,
                "Cache-Control": "no-store",
            },
        )
        await response.prepare(request)
        try:
            assert proc.stdout is not None
            while True:
                chunk = await proc.stdout.read(65536)
                if not chunk:
                    break
                await response.write(chunk)
        except (asyncio.CancelledError, ConnectionResetError, BrokenPipeError):
            pass
        finally:
            if proc.returncode is None:
                proc.terminate()
                try:
                    await asyncio.wait_for(proc.wait(), timeout=3)
                except TimeoutError:
                    proc.kill()
                    await proc.wait()
        return response


class DisplayPlaylistView(HomeAssistantView):
    """HTTP endpoint for display clients that can reach Home Assistant but not MQTT."""

    url = DISPLAY_PLAYLIST_URL
    name = f"api:{DOMAIN}:display_playlist"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def get(self, request: web.Request, screen_id: str) -> web.Response:
        from .pc import PcScreen

        try:
            entry = _entry(self.hass)
        except HomeAssistantError:
            return self.json_message("Signage is not loaded", 503)
        player = entry.runtime_data.get(screen_id)
        if not isinstance(player, PcScreen):
            return self.json_message(f"No display with ID {screen_id}", 404)
        player.mark_http_seen()
        payload = await player.async_build_playlist_payload()
        commands = player.pop_commands()
        if commands:
            payload["commands"] = commands
        return self.json(payload)


class DisplayStatusView(HomeAssistantView):
    """HTTP status reporting & command polling for non-MQTT display clients."""

    url = DISPLAY_STATUS_URL
    name = f"api:{DOMAIN}:display_status"
    requires_auth = True

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass

    async def post(self, request: web.Request, screen_id: str) -> web.Response:
        from .pc import PcScreen

        try:
            entry = _entry(self.hass)
        except HomeAssistantError:
            return self.json_message("Signage is not loaded", 503)
        player = entry.runtime_data.get(screen_id)
        if not isinstance(player, PcScreen):
            return self.json_message(f"No display with ID {screen_id}", 404)
        try:
            data = await request.json()
        except ValueError:
            return self.json_message("Invalid JSON body", 400)
        if not isinstance(data, dict):
            return self.json_message("Status body must be a JSON object", 400)
        player.receive_status(data, via_http=True)
        return self.json({"ok": True, "commands": player.pop_commands()})


_TIME = vol.Match(r"^([01]\d|2[0-3]):[0-5]\d$")


_SCHEDULE_FIELDS = {
    vol.Required("days"): [vol.All(int, vol.Range(min=0, max=6))],
    vol.Required("start"): _TIME,
    vol.Required("end"): _TIME,
    vol.Optional("keep_on", default=False): bool,
    # missing = leave as it is; None or "" = picked days; an entity = its workdays
    vol.Optional("workday_entity"): vol.Any(None, str),
}


def _workday_sensors(hass: HomeAssistant) -> list[dict]:
    """The Workday integration's sensors, to offer as the days to run on."""
    from homeassistant.helpers import entity_registry as er

    return sorted(
        ({"entity_id": e.entity_id, "name": _name(hass, e.entity_id)}
         for e in er.async_get(hass).entities.values()
         if e.platform == "workday" and e.domain == "binary_sensor" and not e.disabled),
        key=lambda w: (w["name"] or "").lower(),
    )


def _workday_from(hass, connection, msg) -> tuple[bool, str | None]:
    """(ok, entity): the workday entity in msg, checked; None = picked days."""
    entity = msg.get("workday_entity") or None
    if entity and hass.states.get(entity) is None:
        connection.send_error(msg["id"], "invalid", f"{entity} doesn't exist")
        return False, None
    return True, entity


def _schedule_from(msg) -> dict:
    return {
        "days": sorted(set(msg["days"])),
        "start": msg["start"],
        "end": msg["end"],
        "keep_on": msg["keep_on"],
    }


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_signage/set_schedule",
        vol.Required("screen_id"): str,
        vol.Required("mode"): vol.In(["default", "own", "none"]),
        vol.Optional("days", default=[0, 1, 2, 3, 4]): [vol.All(int, vol.Range(min=0, max=6))],
        vol.Optional("start", default="08:30"): _TIME,
        vol.Optional("end", default="18:00"): _TIME,
        vol.Optional("keep_on", default=False): bool,
        vol.Optional("workday_entity"): vol.Any(None, str),
    }
)
@callback
def ws_set_schedule(hass, connection, msg):
    """A screen's schedule: the default one, its own, or none."""
    entry = _entry(hass)
    options = copy.deepcopy(dict(entry.options))
    screen = options.get(CONF_SCREENS, {}).get(msg["screen_id"])
    if screen is None:
        connection.send_error(msg["id"], "not_found", "No such screen")
        return
    if msg["mode"] == "own" and msg["start"] == msg["end"]:
        connection.send_error(msg["id"], "invalid", "Start and end can't be the same")
        return
    if "workday_entity" in msg:
        ok, workday = _workday_from(hass, connection, msg)
        if not ok:
            return
        if workday:
            screen[CONF_WORKDAY_ENTITY] = workday
        else:
            screen.pop(CONF_WORKDAY_ENTITY, None)
    screen[CONF_SCHEDULE] = {"mode": msg["mode"], **_schedule_from(msg)}
    _save(hass, entry, options)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {vol.Required("type"): "ha_signage/set_default_schedule", **_SCHEDULE_FIELDS}
)
@callback
def ws_set_default_schedule(hass, connection, msg):
    """The default schedule (its days, hours, keep on and workday entity)."""
    entry = _entry(hass)
    if msg["start"] == msg["end"]:
        connection.send_error(msg["id"], "invalid", "Start and end can't be the same")
        return
    options = copy.deepcopy(dict(entry.options))
    options[CONF_DEFAULT_SCHEDULE] = {
        **(options.get(CONF_DEFAULT_SCHEDULE) or {}),
        **_schedule_from(msg),
    }
    if "workday_entity" in msg:
        ok, workday = _workday_from(hass, connection, msg)
        if not ok:
            return
        options[CONF_DEFAULT_SCHEDULE]["workday_entity"] = workday
    _save(hass, entry, options)
    connection.send_result(msg["id"])


@websocket_api.websocket_command(
    {
        vol.Required("type"): "ha_signage/set_enabled",
        vol.Required("screen_id"): str,
        vol.Required("enabled"): bool,
    }
)
@callback
def ws_set_enabled(hass, connection, msg):
    entry = _entry(hass)
    if msg["screen_id"] not in entry.options.get(CONF_SCREENS, {}):
        connection.send_error(msg["id"], "not_found", "No such screen")
        return
    async_set_enabled(hass, entry, msg["screen_id"], msg["enabled"])
    connection.send_result(msg["id"])
