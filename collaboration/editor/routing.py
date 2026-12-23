from django.urls import re_path
from . import consumers

# Accepts anything, so that the consumer can explain what is wrong with a name.
websocket_urlpatterns = [
    re_path(r'^ws/room/(?P<room_id>(?s:.+))/$', consumers.EditorConsumer.as_asgi()),
]
