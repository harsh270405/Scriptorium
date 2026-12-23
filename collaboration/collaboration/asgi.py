import os

from channels.routing import ProtocolTypeRouter, URLRouter
from django.core.asgi import get_asgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'collaboration.settings')
# This also loads Django, so it has to come before importing the editor app.
http_application = get_asgi_application()

from editor.routing import websocket_urlpatterns  # noqa: E402

application = ProtocolTypeRouter({
    'http': http_application,
    'websocket': URLRouter(websocket_urlpatterns),
})
