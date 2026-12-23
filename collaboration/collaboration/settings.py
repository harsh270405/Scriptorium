"""Django settings for the collaboration service: rooms, live editing and forks."""
import os

from django.core.management.utils import get_random_secret_key

# Nothing signed has to survive a restart, so the key is never stored.
SECRET_KEY = get_random_secret_key()

# Debug pages show settings and file paths to anyone who causes an error, and
# the app can be shared through a tunnel. So they are off unless asked for.
DEBUG = os.environ.get('DJANGO_DEBUG') == '1'

ALLOWED_HOSTS = ['localhost', '127.0.0.1']

INSTALLED_APPS = ['daphne', 'editor']

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.middleware.common.CommonMiddleware',
]

ROOT_URLCONF = 'collaboration.urls'
ASGI_APPLICATION = 'collaboration.asgi.application'
TIME_ZONE = 'UTC'

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': os.environ.get('POSTGRES_DB', 'collab_db'),
        'USER': os.environ.get('POSTGRES_USER', 'postgres'),
        'PASSWORD': os.environ.get('POSTGRES_PASSWORD', 'postgres'),
        'HOST': os.environ.get('POSTGRES_HOST', 'localhost'),
        'PORT': os.environ.get('POSTGRES_PORT', '5432'),
    }
}

# Redis passes messages between the people in a room.
CHANNEL_LAYERS = {
    'default': {
        'BACKEND': 'channels_redis.core.RedisChannelLayer',
        'CONFIG': {
            'hosts': [
                {
                    'host': os.environ.get('REDIS_HOST', '127.0.0.1'),
                    'port': 6379,
                    # Must exceed Channels' internal blocking receive timeout.
                    'socket_connect_timeout': 5,
                    'socket_timeout': 30,
                    'health_check_interval': 15,
                }
            ],
            'expiry': 60,
            'group_expiry': 86400,
        },
    },
}
