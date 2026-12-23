from django.http import JsonResponse
from django.views.decorators.http import require_GET

from . import rooms

MAX_ROOMS = 50


@require_GET
def active_rooms(request):
    """Say which of the rooms in `?id=abc&id=abc/1` still exist."""
    return JsonResponse({'rooms': rooms.find_active(request.GET.getlist('id')[:MAX_ROOMS])})
