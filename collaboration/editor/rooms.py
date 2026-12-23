"""Room rules: names, lifetime, document updates and forks.

Everything here is synchronous and database-backed, so both the HTTP views and
the WebSocket consumer share one implementation.
"""
import re

from django.db import IntegrityError, transaction
from django.utils import timezone
from pycrdt import Doc, Text

from .models import ROOM_ID_MAX_LENGTH, Room, default_expiration

# Keep in step with execution/runner/languages.py and frontend/src/languages.js.
LANGUAGES = {
    'java', 'python', 'cpp', 'c', 'javascript', 'typescript', 'go', 'rust', 'csharp',
}
MAX_CODE_LENGTH = 200_000
# Yjs keeps small records of deleted text, so the stored state can be larger
# than the visible code. This bounds that history.
MAX_STATE_BYTES = 5_000_000
TEXT_NAME = 'code'  # Must match the Y.Text name used by the frontend.

# People choose the first part. Each "/N" is added only by forking.
ROOM_ID_PATTERN = re.compile(r'[A-Za-z0-9_-]{1,64}(?:/[1-9][0-9]{0,3})*')
FORK_ATTEMPTS = 20


class RoomError(Exception):
    """A problem that can be shown to the user. `code` is for the client."""
    code = 'error'


class InvalidRoomName(RoomError):
    code = 'invalid_name'


class RoomExpired(RoomError):
    code = 'expired'


class ForkNotFound(RoomError):
    code = 'fork_not_found'


class UpdateRejected(RoomError):
    code = 'update_rejected'


class ForkFailed(RoomError):
    code = 'fork_failed'


def parent_id(room_id):
    """Return the room this one was forked from, or None for a custom URL."""
    return room_id.rpartition('/')[0] or None


def parents(room_id):
    """Yield every room above this one, closest first."""
    while room_id := parent_id(room_id):
        yield room_id


def is_valid_id(room_id):
    return len(room_id) <= ROOM_ID_MAX_LENGTH and bool(ROOM_ID_PATTERN.fullmatch(room_id))


def find_active(room_ids):
    """Return which of these rooms exist and have not expired."""
    return list(Room.objects.filter(
        room_id__in=filter(is_valid_id, room_ids), expires_at__gt=timezone.now(),
    ).values_list('room_id', flat=True))


def nearest_active_parent(room_id):
    """Return the closest room above this one that still exists, or None."""
    return max(find_active(parents(room_id)), key=len, default=None)


def open_room(room_id):
    """Open a room, creating or resetting a custom URL. Never creates forks.

    Returns `(room, created)`.
    """
    if not is_valid_id(room_id):
        raise InvalidRoomName('A room URL can have up to 64 letters, numbers, hyphens and underscores.')

    if parent_id(room_id):
        room = Room.objects.filter(room_id=room_id).first()
        if room is None or room.is_expired:
            raise ForkNotFound("This fork doesn't exist or has expired.")
        return room, False

    with transaction.atomic():
        room, created = Room.objects.select_for_update().get_or_create(room_id=room_id)
        if room.is_expired:
            room.language = Room._meta.get_field('language').default
            room.yjs_state = None
            room.created_at = timezone.now()
            room.expires_at = default_expiration()
            room.save()
            created = True
    return room, created


def _lock_active(room_id, generation):
    """Lock a room for editing. `generation` is the created_at the client joined."""
    room = Room.objects.select_for_update().filter(room_id=room_id).first()
    if room is None or room.is_expired or room.created_at != generation:
        raise RoomExpired('This room expired 24 hours after its last edit.')
    return room


def _extend_parents(room):
    """Keep the rooms above this one for as long as it lasts, so its link back always works."""
    # One at a time and upwards, so that simultaneous edits can't block each other.
    for room_id in parents(room.room_id):
        Room.objects.filter(
            room_id=room_id, expires_at__lt=room.expires_at,
        ).update(expires_at=room.expires_at)


def apply_update(room_id, generation, update):
    """Merge a Yjs update into the stored document and extend the room."""
    if len(update) > MAX_STATE_BYTES:
        raise UpdateRejected('That edit is too large.')
    with transaction.atomic():
        room = _lock_active(room_id, generation)
        doc = Doc()
        code = doc.get(TEXT_NAME, type=Text)
        if room.yjs_state:
            doc.apply_update(bytes(room.yjs_state))
        try:
            doc.apply_update(update)
        except Exception as error:
            raise UpdateRejected('That edit could not be read.') from error
        state = doc.get_update()
        if len(str(code)) > MAX_CODE_LENGTH or len(state) > MAX_STATE_BYTES:
            raise UpdateRejected(f'Rooms are limited to {MAX_CODE_LENGTH:,} characters.')
        room.yjs_state = state
        room.expires_at = default_expiration()
        room.save(update_fields=['yjs_state', 'expires_at'])
        _extend_parents(room)


def set_language(room_id, generation, language):
    with transaction.atomic():
        room = _lock_active(room_id, generation)
        room.language = language
        room.expires_at = default_expiration()
        room.save(update_fields=['language', 'expires_at'])
        _extend_parents(room)


def fork_room(room_id, generation):
    """Copy a room to the first free `<room_id>/N` and return the new room."""
    for _ in range(FORK_ATTEMPTS):
        try:
            with transaction.atomic():
                source = _lock_active(room_id, generation)
                # Includes expired forks. The hourly clean-up frees their numbers, because
                # deleting them here could block someone who is forking a fork.
                taken = set(Room.objects.filter(
                    room_id__startswith=f'{room_id}/').values_list('room_id', flat=True))
                number = 1
                while f'{room_id}/{number}' in taken:
                    number += 1
                fork_id = f'{room_id}/{number}'
                if not is_valid_id(fork_id):
                    raise ForkFailed('This room cannot be forked any further.')
                fork = Room.objects.create(
                    room_id=fork_id,
                    language=source.language,
                    yjs_state=source.yjs_state,
                )
                _extend_parents(fork)
                return fork
        except IntegrityError:
            continue
    raise ForkFailed('Could not create a fork. Please try again.')
