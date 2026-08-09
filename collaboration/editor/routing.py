from django.urls import re_path
from . import consumers

websocket_urlpatterns = [
    re_path(r'ws/room/(?P<roomId>[\w-]{1,64})/$', consumers.EditorConsumer.as_asgi()),
]
