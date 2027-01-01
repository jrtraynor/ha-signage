"""A PC screen: a PC that plays the playlist itself (the signage agent).

Home Assistant publishes the playlist to MQTT, retained, at
ha_signage/<screen>/playlist: the file names, a version of each file
(size and time) and a signed download link. The agent downloads what it is
missing and plays the list. It reports what is on screen at .../status and
online/offline at .../availability, and takes play, pause, next and previous
at .../command. The links expire, so the playlist is published again every
PC_REPUBLISH_HOURS.
"""

from __future__ import annotations

from datetime import timedelta
import json
import logging
import time
from urllib.parse import quote

from homeassistant.components.http.auth import async_sign_path
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import async_track_time_interval

from .const import (
    CONF_FILES,
    CONF_PICTURE_SECONDS,
    CONF_PLAYLIST,
    CONF_SHUFFLE,
    DEFAULT_PICTURE_SECONDS,
    MQTT_PREFIX,
    PC_REPUBLISH_HOURS,
    PC_URL_DAYS,
    RTSP_PROXY_URL,
    THUMB_URL,
    is_rtsp_url,
    playlist_items,
    rtsp_label,
    rtsp_stream_id,
    signal_screen_update,
)
from .media import MediaLibrary

_LOGGER = logging.getLogger(__name__)
HTTP_OFFLINE_SECONDS = 180  # HTTP-only displays marked offline after 3 min without polling


class PcScreen:
    """Keeps a PC's playlist up to date and follows what it shows."""

    def __init__(
        self,
        hass: HomeAssistant,
        library: MediaLibrary,
        screen_id: str,
        screen: dict,
        playlist: dict | None,
    ) -> None:
        self.hass = hass
        self.library = library
        self.screen_id = screen_id
        self.screen = screen
        self.playlist = playlist
        self.topic = f"{MQTT_PREFIX}/{screen_id}"
        self.online = False
        self.status: dict = {}
        self.status_received: float | None = None
        self.last_seen: float | None = None
        self._via_http = False
        self._unsubs: list = []
        self._thumbs: dict[str, tuple[str, float]] = {}  # file: (signed url, when)
        self._pending_commands: list[str] = []
        self._mqtt_ready = False

    @property
    def is_online(self) -> bool:
        """True if display is online (and for HTTP displays, checked in recently)."""
        if not self.online:
            return False
        if self._via_http and self.last_seen is not None:
            return (time.time() - self.last_seen) <= HTTP_OFFLINE_SECONDS
        return True

    async def async_start(self) -> None:
        from homeassistant.components import mqtt

        if not await mqtt.async_wait_for_mqtt_client(self.hass):
            _LOGGER.info(
                "MQTT is not set up: display %s will be available over HTTP only",
                self.screen_id,
            )
            return
        self._mqtt_ready = True
        self._unsubs.append(
            await mqtt.async_subscribe(
                self.hass, f"{self.topic}/status", self._status_message
            )
        )
        self._unsubs.append(
            await mqtt.async_subscribe(
                self.hass, f"{self.topic}/availability", self._availability_message
            )
        )
        self._unsubs.append(
            async_track_time_interval(
                self.hass,
                self._async_republish,
                timedelta(hours=PC_REPUBLISH_HOURS),
            )
        )
        await self.async_publish_playlist()

    def stop(self) -> None:
        self._mqtt_ready = False
        while self._unsubs:
            self._unsubs.pop()()

    async def _async_republish(self, _now) -> None:
        await self.async_publish_playlist()

    def picture_seconds(self) -> int:
        return int(
            self.screen.get(CONF_PICTURE_SECONDS)
            or (self.playlist or {}).get(CONF_PICTURE_SECONDS)
            or DEFAULT_PICTURE_SECONDS
        )

    async def async_build_playlist_payload(self) -> dict:
        """Build the playlist payload shared by MQTT and HTTP display clients."""
        files = []
        for item in playlist_items(self.playlist):
            rel = item["file"]
            if is_rtsp_url(rel):
                sid = rtsp_stream_id(rel)
                proxy = async_sign_path(
                    self.hass,
                    RTSP_PROXY_URL.format(stream_id=sid),
                    timedelta(days=PC_URL_DAYS),
                    use_content_user=True,
                )
                entry: dict = {
                    "name": rel,
                    "title": item.get("title") or rtsp_label(rel),
                    "version": sid,
                    "url": rel,
                    "proxy_url": proxy,
                    "kind": "rtsp",
                }
                if item["duration"] is not None:
                    entry["duration"] = item["duration"]
                files.append(entry)
                continue
            info = await self.library.async_info(rel)  # also makes the thumbnail
            if info is None:
                continue
            path = f"/media/local/{rel}"
            signed = async_sign_path(
                self.hass, path, timedelta(days=PC_URL_DAYS), use_content_user=True
            )
            query = signed.split("?", 1)[1]
            entry = {
                "name": rel,
                "version": info["sig"],
                "url": f"{quote(path)}?{query}",
                "kind": info["kind"],
            }
            if item["duration"] is not None:
                entry["duration"] = item["duration"]
            files.append(entry)
        return {
            "playlist": self.screen.get(CONF_PLAYLIST),
            "picture_seconds": self.picture_seconds(),
            "shuffle": (self.playlist or {}).get(CONF_SHUFFLE, True),
            "files": files,
            "published": int(time.time()),
        }

    async def async_publish_playlist(self) -> None:
        if not self._mqtt_ready:
            return
        from homeassistant.components import mqtt

        payload = await self.async_build_playlist_payload()
        await mqtt.async_publish(
            self.hass, f"{self.topic}/playlist", json.dumps(payload), qos=1, retain=True
        )

    async def async_command(self, command: str) -> None:
        self._pending_commands.append(command)
        if len(self._pending_commands) > 10:
            self._pending_commands = self._pending_commands[-10:]
        if not self._mqtt_ready:
            return
        from homeassistant.components import mqtt

        await mqtt.async_publish(self.hass, f"{self.topic}/command", command, qos=1)

    def pop_commands(self) -> list[str]:
        """Return and clear queued commands for HTTP-polling display clients."""
        cmds = list(self._pending_commands)
        self._pending_commands.clear()
        return cmds

    def mark_http_seen(self) -> None:
        """Mark display as online when it polls over HTTP."""
        was_online = self.is_online
        self._via_http = True
        self.last_seen = time.time()
        self.online = True
        if not was_online:
            async_dispatcher_send(self.hass, signal_screen_update(self.screen_id))

    @callback
    def receive_status(self, data: dict, *, via_http: bool = False) -> None:
        """Update display status (used by both MQTT and HTTP clients)."""
        if via_http:
            self._via_http = True
        now = time.time()
        self.online = True
        self.last_seen = now
        self.status = data
        self.status_received = now
        async_dispatcher_send(self.hass, signal_screen_update(self.screen_id))
        rel = self.status.get("file")
        if rel and not is_rtsp_url(rel) and rel not in self._thumbs:
            self.hass.async_create_task(self._async_thumb(rel))

    @callback
    def _status_message(self, msg) -> None:
        try:
            data = json.loads(msg.payload)
        except ValueError:
            _LOGGER.warning("Bad status from %s: %s", self.screen_id, msg.payload)
            return
        if isinstance(data, dict):
            self._via_http = False
            self.receive_status(data, via_http=False)

    @callback
    def _availability_message(self, msg) -> None:
        self._via_http = False
        self.online = msg.payload == "online"
        if self.online:
            self.last_seen = time.time()
        async_dispatcher_send(self.hass, signal_screen_update(self.screen_id))

    async def _async_thumb(self, rel: str) -> None:
        info = await self.library.async_info(rel)
        if info and info.get("thumb"):
            url = async_sign_path(
                self.hass,
                THUMB_URL.format(key=f"{info['thumb']}.jpg"),
                timedelta(days=2),
                use_content_user=True,
            )
            self._thumbs[rel] = (url, time.time())
            async_dispatcher_send(self.hass, signal_screen_update(self.screen_id))

    def thumb(self, rel: str | None) -> str | None:
        """Signed thumbnail URL of a file (signed again after a day)."""
        if not rel or rel not in self._thumbs:
            return None
        url, signed_at = self._thumbs[rel]
        if time.time() - signed_at > 86400:
            del self._thumbs[rel]
            self.hass.async_create_task(self._async_thumb(rel))
        return url
