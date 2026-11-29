from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Callable

from .config import Settings
from .http import Http, sleeper
from .media_host import MediaHost, make_host
from .state import State


@dataclass
class Ctx:
    settings: Settings
    http: Http
    state: State
    host: MediaHost | None
    live: bool
    sleep: Callable[[float], None] = sleeper
    now: Callable[[], datetime] = field(default=lambda: datetime.now(timezone.utc))
    notes: list[str] = field(default_factory=list)

    def note(self, msg: str) -> None:
        self.notes.append(msg)
        print(msg)


def build_ctx(settings: Settings, live: bool, session=None, sleep=None, now=None) -> Ctx:
    try:
        host = make_host(settings)
    except ValueError as e:
        print(f"WARNING: {e}")
        host = None
    ctx = Ctx(settings=settings, http=Http(live=live, session=session), state=State(settings.state_file, live),
              host=host, live=live)
    if sleep is not None:
        ctx.sleep = sleep
    elif not live:
        ctx.sleep = lambda s: None  # never wait in dry-run
    if now is not None:
        ctx.now = now
    return ctx
