"""
ASGI config for collaboration project.

It exposes the ASGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/6.1/howto/deployment/asgi/
"""

import os
import django
from django.core.asgi import get_asgi_application

# 1. Set environment and forcefully initialize Django's app registry
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'collaboration.settings')
django.setup() 

# 2. NOW it is 100% safe to import Channels and your local apps
from channels.routing import ProtocolTypeRouter, URLRouter
from channels.auth import AuthMiddlewareStack
from editor.routing import websocket_urlpatterns

application = ProtocolTypeRouter({
    "http": get_asgi_application(),
    "websocket": AuthMiddlewareStack(
        URLRouter(
            websocket_urlpatterns
        )
    ),
})