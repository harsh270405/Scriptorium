import re
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.http import require_GET
from .models import Room

ROOM_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

@require_GET
def room_details(request, room_id):
    """Create a room on first visit and return public room metadata."""
    if not ROOM_ID_PATTERN.fullmatch(room_id):
        return JsonResponse({"detail": "Room names may use letters, numbers, hyphens, and underscores."}, status=400)

    room, created = Room.objects.get_or_create(room_id=room_id)
    if room.is_expired:
        return JsonResponse({"detail": "This room expired and can no longer be joined."}, status=410)

    return JsonResponse({
        "room_id": room.room_id,
        "language": room.language,
        "created_at": room.created_at.isoformat(),
        "expires_at": room.expires_at.isoformat(),
        "created": created,
        "server_time": timezone.now().isoformat(),
    })
