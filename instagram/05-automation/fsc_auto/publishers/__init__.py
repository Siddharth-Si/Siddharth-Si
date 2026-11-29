from .bluesky import BlueskyPublisher
from .facebook import FacebookPublisher
from .instagram import InstagramPublisher
from .telegram import TelegramPublisher
from .threads import ThreadsPublisher

PUBLISHERS = {
    "ig": InstagramPublisher,
    "fb": FacebookPublisher,
    "threads": ThreadsPublisher,
    "bsky": BlueskyPublisher,
    "tg": TelegramPublisher,
}
