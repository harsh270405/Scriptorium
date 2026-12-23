from django.http import JsonResponse
from django.views.decorators.http import require_GET

from . import rooms

ERROR_STATUS = {'invalid_name': 400, 'fork_not_found': 404}


@require_GET
def room_details(request, room_id):
    """Open a room, creating a custom URL on first visit, and describe it."""
    try:
        room, created = rooms.open_room(room_id)
    except rooms.RoomError as error:
        return JsonResponse(
            {"detail": str(error), "code": error.code, "parent": rooms.parent_id(room_id)},
            status=ERROR_STATUS.get(error.code, 400),
        )

    return JsonResponse({
        "room_id": room.room_id,
        "language": room.language,
        "parent": rooms.parent_info(room.room_id),
        "created_at": room.created_at.isoformat(),
        "expires_at": room.expires_at.isoformat(),
        "created": created,
    })
