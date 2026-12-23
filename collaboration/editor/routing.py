from django.urls import re_path
from . import consumers

# The consumer validates the name so that it can explain what is wrong with it.
websocket_urlpatterns = [
    re_path(r'^ws/room/(?P<room_id>[^/]+)/$', consumers.EditorConsumer.as_asgi()),
]
