# /// script
# requires-python = ">=3.11"
# dependencies = ["pylsl==1.20.1", "websockets==17.4", "numpy==2.5.5"]
# ///
"""The bridge: it takes a night streamed from Remulator, by the Studio's Live stream or by
`npm run stream`, and republishes it to Lab Streaming Layer at the device's own pace. It also
carries cues back: a program of your own asks for a sound, and the sleeper hears it.

    uv run tools/bridge/bridge.py

It listens on 127.0.0.1 only. A browser may connect only from the site's own address or from a
copy of the site on this computer, and only with the pairing code printed at the start. A program
asks for a cue with an HTTP POST to /cue on the command port, or with a JSON string pushed on an
LSL marker stream named Remulator-Cues. See docs/streaming.md.
"""

from __future__ import annotations

import argparse
import asyncio
import hmac
import json
import math
import secrets
import struct
import sys
import threading
from dataclasses import dataclass, field

import numpy as np
import pylsl
from websockets.asyncio.server import ServerConnection, serve
from websockets.exceptions import ConnectionClosed

VERSION = "remulator-bridge 1"
PROTOCOL = 1
SITE = "https://remulator.duetdreaming.com"
# A copy of the site on this computer: the development server and the preview of a build.
LOCAL_COPIES = [f"http://{host}:{port}" for host in ("localhost", "127.0.0.1") for port in (5200, 5201)]
BLOCK_HEADER = struct.Struct("<BBHId")
# How often the bridge looks at its clock, in seconds, and how much further on it asks each time at the least.
TICK = 0.01
STEP = 0.05
# Seconds the bridge waits for a page to say hello once it has connected.
HELLO_WITHIN = 60
# Wrong pairing codes before a new code is made.
TRIES = 5
# The names a program finds the streams by. OpenMuse's are given only when asked for.
CUES = "Remulator-Cues"
SIMULATED = "simulated"
# The forehead band's streams as OpenMuse 0.1.8 publishes the real band's: each by the kind of what
# it holds, as the part of its name after "Muse-", its LSL type, and the end of its source id.
OPENMUSE = {
    "head": ("EEG", "EEG", "eeg"),
    "motion": ("ACCGYRO", "ACCGYRO", "accgyro"),
    "optics": ("OPTICS", "PPG", "optics"),
    "battery": ("BATTERY", "Battery", "battery"),
}
# OpenMuse's names for the lights, by the wavelength in nanometres Remulator labels them with.
OPENMUSE_LIGHTS = {"730": "NIR", "850": "IR", "660": "RED", "amb": "AMB"}


def say(text: str) -> None:
    print(text, flush=True)


@dataclass
class Outlet:
    """One stream, as LSL publishes it, and the samples the page has sent that are not yet due."""

    name: str
    rate: float
    channels: int
    outlet: pylsl.StreamOutlet
    waiting: list[np.ndarray] = field(default_factory=list)
    received: int = 0
    pushed: int = 0

    def take(self, first: int, samples: np.ndarray) -> None:
        if first != self.received:
            raise ValueError(f"{self.name}: samples from {first} came where {self.received} was due.")
        self.waiting.append(samples)
        self.received += samples.shape[0]

    def push(self, due: int, start: float) -> None:
        """Pushes the samples due by now that have come, each stamped with its own time on the stream's clock."""
        due = min(due, self.received)
        if due <= self.pushed:
            return
        held = np.concatenate(self.waiting) if len(self.waiting) > 1 else self.waiting[0]
        count = due - self.pushed
        self.outlet.push_chunk(np.ascontiguousarray(held[:count]), timestamp=start + (due - 1) / self.rate)
        rest = held[count:]
        self.waiting = [rest] if rest.shape[0] else []
        self.pushed = due


def lsl_unit(unit: str) -> str:
    return {"uV": "microvolts", "mV": "millivolts", "uT": "microtesla"}.get(unit, unit)


def openmuse_label(kind: str, label: str) -> str:
    """A channel's label as OpenMuse gives the real band's: EEG_AF7, ACC_X, OPTICS_LI_IR, BATTERY_PERCENT."""
    if kind == "head":
        return f"EEG_{label}"
    if kind == "motion":
        return label.replace(" ", "_")
    if kind == "optics":
        place, _, light = label.partition(" ")
        return f"OPTICS_{place}_{OPENMUSE_LIGHTS.get(light, light.upper())}"
    return "BATTERY_PERCENT"


def outlets_for(hello: dict, names: str) -> tuple[list[Outlet], list[str]]:
    """Opens an outlet for each stream of the hello, named as asked. Returns them, and their names."""
    device = hello["device"]
    as_openmuse = names == "openmuse" and (device.get("layoutAs") or {}).get("product") == "Muse S Athena"
    if names == "openmuse" and not as_openmuse:
        say(f"Only the forehead band has OpenMuse's names. {device['name']} keeps Remulator's.")
    made: list[Outlet] = []
    for stream in hello["streams"]:
        labels = [channel["label"] for channel in stream["channels"]]
        if as_openmuse and stream.get("kind") in OPENMUSE:
            # As OpenMuse 0.1.8 names the real band's streams: no unit or type for each channel.
            short, kind, end = OPENMUSE[stream["kind"]]
            name, source = f"Muse-{short} ({SIMULATED})", f"{SIMULATED}_{end}"
            info = pylsl.StreamInfo(name, kind, len(labels), stream["rate"], "float32", source)
            info.desc().append_child_value("manufacturer", "Muse")
            info.desc().append_child_value("model", "MuseS")
            info.desc().append_child_value("device", SIMULATED)
            channels = info.desc().append_child("channels")
            for label in labels:
                channels.append_child("channel").append_child_value("label", openmuse_label(stream["kind"], label))
        else:
            key = stream["name"].lower().replace(" ", "-")
            name, source = f"Remulator-{stream['name']} ({device['id']})", f"remulator-{device['id']}-{key}"
            info = pylsl.StreamInfo(name, stream["type"], len(labels), stream["rate"], "float32", source)
            info.desc().append_child_value("manufacturer", "Remulator")
            info.desc().append_child_value("model", device["name"])
            channels = info.desc().append_child("channels")
            for channel in stream["channels"]:
                one = channels.append_child("channel")
                one.append_child_value("label", channel["label"])
                one.append_child_value("unit", lsl_unit(channel["unit"]))
                one.append_child_value("type", channel["type"])
        made.append(Outlet(name, float(stream["rate"]), len(labels), pylsl.StreamOutlet(info, 0, 360)))
    return made, [one.name for one in made]


def markers_for(device: dict) -> pylsl.StreamOutlet:
    info = pylsl.StreamInfo(f"Remulator-Markers ({device['id']})", "Markers", 1, pylsl.IRREGULAR_RATE, "string", f"remulator-{device['id']}-markers")
    return pylsl.StreamOutlet(info)


def valid_hello(hello: object) -> bool:
    if not isinstance(hello, dict) or hello.get("type") != "hello":
        return False
    streams, device = hello.get("streams"), hello.get("device")
    if not isinstance(device, dict) or not isinstance(device.get("id"), str) or not isinstance(device.get("name"), str):
        return False
    if not isinstance(streams, list) or not 0 < len(streams) <= 32:
        return False
    for stream in streams:
        if not isinstance(stream, dict) or not isinstance(stream.get("name"), str) or not isinstance(stream.get("type"), str):
            return False
        rate, channels = stream.get("rate"), stream.get("channels")
        if not isinstance(rate, (int, float)) or not 0 < rate <= 4096 or not isinstance(channels, list) or not 0 < len(channels) <= 256:
            return False
        if not all(isinstance(one, dict) and isinstance(one.get("label"), str) for one in channels):
            return False
    return isinstance(hello.get("start"), (int, float)) and isinstance(hello.get("clock"), str)


class Bridge:
    def __init__(self, options: argparse.Namespace) -> None:
        self.options = options
        self.code = options.code or self.new_code()
        self.tries = 0
        self.connection: ServerConnection | None = None
        self.answers: dict[str, asyncio.Future] = {}
        self.loop: asyncio.AbstractEventLoop | None = None

    @staticmethod
    def new_code() -> str:
        return f"{secrets.randbelow(10**6):06d}"

    async def refuse(self, connection: ServerConnection, message: str) -> None:
        await connection.send(json.dumps({"type": "refused", "message": message}))
        await connection.close()

    async def page(self, connection: ServerConnection) -> None:
        """One page, or one run of npm run stream: paired, then streamed until it ends or goes."""
        try:
            # The page makes its night before it says hello: a slow computer takes a while.
            first = await asyncio.wait_for(connection.recv(), timeout=HELLO_WITHIN)
        except (asyncio.TimeoutError, ConnectionClosed):
            return
        try:
            hello = json.loads(first) if isinstance(first, str) else None
        except json.JSONDecodeError:
            hello = None
        if not valid_hello(hello):
            await self.refuse(connection, "That was not a hello this bridge can read.")
            return
        if hello.get("protocol") != PROTOCOL:
            await self.refuse(
                connection,
                f"This bridge speaks version {PROTOCOL} of the stream's protocol, and the page version {hello.get('protocol')}. Get the bridge from the same place as the page.",
            )
            return
        if not hmac.compare_digest(str(hello.get("code", "")).encode(), self.code.encode()):
            self.tries += 1
            if self.tries >= TRIES:
                self.code, self.tries = self.new_code(), 0
                say(f"{TRIES} wrong pairing codes. The new pairing code: {self.code}")
            await self.refuse(connection, "That is not the pairing code the bridge printed.")
            return
        if self.connection is not None:
            await self.refuse(connection, "The bridge is streaming another night. Stop that one first.")
            return
        self.tries = 0
        self.connection = connection
        try:
            await self.stream(connection, hello)
        finally:
            self.connection = None
            for waiting in self.answers.values():
                if not waiting.done():
                    waiting.set_result(None)
            self.answers.clear()

    async def stream(self, connection: ServerConnection, hello: dict) -> None:
        outlets, names = outlets_for(hello, self.options.names)
        markers = markers_for(hello["device"])
        lead = self.options.lead
        # The stream's first sample is due one lead from now: the page has that long to answer the first pull.
        start = pylsl.local_clock() + lead
        await connection.send(json.dumps({"type": "welcome", "protocol": PROTOCOL, "bridge": VERSION, "lead": lead, "names": names}))
        say(f"Streaming {hello['device']['name']} from {hello['clock']} on the night's clock, as {', '.join(names)}.")
        asked = 0.0
        ended = False

        async def hear() -> None:
            nonlocal ended
            async for message in connection:
                if isinstance(message, bytes):
                    if len(message) < BLOCK_HEADER.size:
                        raise ValueError("A block shorter than its header.")
                    kind, index, channels, count, first = BLOCK_HEADER.unpack_from(message)
                    if kind != 1 or index >= len(outlets) or channels != outlets[index].channels:
                        raise ValueError("A block for no stream of this night.")
                    if len(message) != BLOCK_HEADER.size + 4 * channels * count:
                        raise ValueError("A block whose length is not that of its samples.")
                    samples = np.frombuffer(message, dtype="<f4", offset=BLOCK_HEADER.size).reshape(count, channels)
                    outlets[index].take(int(first), samples.astype(np.float32))
                    continue
                said = json.loads(message)
                if said.get("type") == "marker":
                    markers.push_sample([str(said["text"])], start + float(said["at"]))
                    self.answered(str(said["text"]), start + float(said["at"]))
                elif said.get("type") == "end":
                    say(str(said.get("reason", "The stream is over.")))
                    ended = True
                    return

        hearing = asyncio.create_task(hear())
        try:
            while True:
                elapsed = pylsl.local_clock() - start
                for outlet in outlets:
                    outlet.push(math.floor(elapsed * outlet.rate) + 1 if elapsed >= 0 else 0, start)
                if hearing.done():
                    hearing.result()
                    # What came before the end goes out at its own time, and then the stream is over.
                    if all(outlet.pushed >= outlet.received for outlet in outlets):
                        break
                elif not ended and elapsed + lead > asked + STEP:
                    asked = elapsed + lead
                    await connection.send(json.dumps({"type": "pull", "until": asked}))
                await asyncio.sleep(TICK)
        except ConnectionClosed:
            say("The page went.")
        except ValueError as error:
            say(f"The stream stopped: {error}")
            await connection.close()
        finally:
            hearing.cancel()

    def answered(self, text: str, at: float) -> None:
        try:
            told = json.loads(text)
        except json.JSONDecodeError:
            return
        waiting = self.answers.pop(str(told.get("id")), None)
        if waiting is not None and not waiting.done():
            waiting.set_result({**told, "lslTime": at})
        say(f"A sound of {told.get('loudnessDb')} dB ({told.get('id')}): {told.get('outcome')}.")

    async def cue(self, asked: dict) -> tuple[int, dict]:
        """Passes a cue to the page, and waits a little for what came of it."""
        loudness = asked.get("loudnessDb")
        if not isinstance(loudness, (int, float)) or isinstance(loudness, bool) or not 0 <= loudness <= 130:
            return 400, {"error": "A cue takes loudnessDb, from 0 to 130."}
        name = asked.get("id", secrets.token_hex(4))
        if not isinstance(name, str) or not 0 < len(name) <= 64:
            return 400, {"error": "A cue's id is a string of 1 to 64 characters."}
        if self.connection is None:
            return 409, {"error": "Nothing is streaming. Start the Studio's Live stream, or npm run stream."}
        waiting = asyncio.get_running_loop().create_future()
        self.answers[name] = waiting
        await self.connection.send(json.dumps({"type": "cue", "id": name, "loudnessDb": loudness}))
        try:
            told = await asyncio.wait_for(asyncio.shield(waiting), timeout=5)
        except asyncio.TimeoutError:
            return 202, {"id": name, "queued": True}
        return (200, told) if told is not None else (409, {"error": "The stream ended before the cue was played."})

    async def command(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        """The command port: POST /cue with JSON, from a program on this computer. A browser is refused."""
        status, body = 400, {"error": "Ask with POST /cue and a JSON body."}
        try:
            head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=5)
            lines = head.decode("latin-1").split("\r\n")
            method, path, *_ = lines[0].split(" ")
            headers = {key.strip().lower(): value.strip() for key, _, value in (line.partition(":") for line in lines[1:] if line)}
            length = int(headers.get("content-length", "0"))
            if "origin" in headers or "sec-fetch-site" in headers:
                status, body = 403, {"error": "A cue is asked for by a program on this computer, not by a web page."}
            elif path != "/cue":
                status, body = 404, {"error": "The only command is POST /cue."}
            elif method != "POST":
                status, body = 405, {"error": "Ask with POST."}
            elif not 0 < length <= 4096:
                status, body = 400, {"error": "A cue is a JSON object of at most 4 KB."}
            elif not headers.get("content-type", "").startswith("application/json"):
                status, body = 415, {"error": "Send the cue as application/json."}
            else:
                asked = json.loads(await asyncio.wait_for(reader.readexactly(length), timeout=5))
                status, body = await self.cue(asked) if isinstance(asked, dict) else (400, {"error": "A cue is a JSON object."})
        except (asyncio.TimeoutError, asyncio.IncompleteReadError, ValueError, UnicodeDecodeError):
            pass
        text = json.dumps(body).encode()
        reasons = {200: "OK", 202: "Accepted", 400: "Bad Request", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 409: "Conflict", 415: "Unsupported Media Type"}
        writer.write(
            f"HTTP/1.1 {status} {reasons[status]}\r\nContent-Type: application/json\r\nContent-Length: {len(text)}\r\nConnection: close\r\n\r\n".encode() + text
        )
        try:
            await writer.drain()
        finally:
            writer.close()

    def listen_for_cues(self) -> None:
        """Reads cues pushed as JSON strings on an LSL marker stream named Remulator-Cues, whenever there is one."""
        resolver = pylsl.ContinuousResolver(prop="name", value=CUES)
        while True:
            found = resolver.results()
            if not found:
                threading.Event().wait(1)
                continue
            inlet = pylsl.StreamInlet(found[0])
            say(f"Listening for cues on {CUES}.")
            while True:
                try:
                    sample, _ = inlet.pull_sample(timeout=1)
                except pylsl.LostError:
                    say(f"{CUES} went.")
                    break
                if sample and self.loop is not None:
                    asyncio.run_coroutine_threadsafe(self.cue_from_lsl(sample[0]), self.loop)

    async def cue_from_lsl(self, text: str) -> None:
        try:
            asked = json.loads(text)
        except json.JSONDecodeError:
            asked = None
        if not isinstance(asked, dict):
            say(f"A cue on {CUES} must be a JSON object, such as {{\"loudnessDb\": 60}}, not {text!r}.")
            return
        status, body = await self.cue(asked)
        if status >= 400:
            say(f"A cue on {CUES} was not played: {body['error']}")

    async def run(self) -> None:
        self.loop = asyncio.get_running_loop()
        origins = [SITE, *LOCAL_COPIES, *self.options.origin, None]
        async with serve(self.page, "127.0.0.1", self.options.port, origins=origins, max_size=2**23):
            async with await asyncio.start_server(self.command, "127.0.0.1", self.options.command_port):
                threading.Thread(target=self.listen_for_cues, daemon=True).start()
                say(f"Remulator's bridge, on ws://127.0.0.1:{self.options.port}.")
                say(f"The pairing code: {self.code}")
                say(f"Cues: POST http://127.0.0.1:{self.options.command_port}/cue with {{\"loudnessDb\": 60}}, or JSON on an LSL stream named {CUES}.")
                say("Ctrl-C stops it.")
                await asyncio.Future()


def options(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Republishes a night streamed from Remulator to Lab Streaming Layer, and carries cues back.")
    parser.add_argument("--port", type=int, default=5290, help="where the page connects, on 127.0.0.1 (5290)")
    parser.add_argument("--command-port", type=int, default=5291, help="where a program asks for a cue, on 127.0.0.1 (5291)")
    parser.add_argument("--names", choices=["remulator", "openmuse"], default="remulator", help="the forehead band's streams named as OpenMuse 0.1.8 names the real band's, for code that looks them up by name")
    parser.add_argument("--lead", type=float, default=0.25, help="how far ahead of its clock the bridge asks, in seconds: how long after it is asked for a cue is heard (0.25)")
    parser.add_argument("--origin", action="append", default=[], help="another address a page may connect from, such as a copy of the site elsewhere")
    parser.add_argument("--code", help="a pairing code of your own, for a script; otherwise one is made each time")
    read = parser.parse_args(argv)
    if not 0.05 <= read.lead <= 5:
        parser.error("--lead takes 0.05 to 5 seconds.")
    return read


if __name__ == "__main__":
    try:
        asyncio.run(Bridge(options(sys.argv[1:])).run())
    except KeyboardInterrupt:
        say("Stopped.")
    except OSError as error:
        say(f"The bridge could not listen: {error}. Is another bridge running? --port and --command-port choose others.")
        sys.exit(1)
