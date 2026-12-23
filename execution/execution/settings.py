"""Django settings for the execution service, which only runs code."""
import os

from django.core.management.utils import get_random_secret_key

# Nothing signed has to survive a restart, so the key is never stored.
SECRET_KEY = get_random_secret_key()

# Debug pages show settings and file paths to anyone who causes an error, and
# the app can be shared through a tunnel. So they are off unless asked for.
DEBUG = os.environ.get('DJANGO_DEBUG') == '1'

ALLOWED_HOSTS = ['localhost', '127.0.0.1']

INSTALLED_APPS = ['runner']

MIDDLEWARE = [
    'django.middleware.security.SecurityMiddleware',
    'django.middleware.common.CommonMiddleware',
]

ROOT_URLCONF = 'execution.urls'
TIME_ZONE = 'UTC'

# Room for the largest program and input that runner/views.py accepts.
DATA_UPLOAD_MAX_MEMORY_SIZE = 10 * 1024 * 1024

# Without this, Django only prints errors to the console in debug mode.
LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'handlers': {'console': {'class': 'logging.StreamHandler', 'level': 'WARNING'}},
    'loggers': {'django': {'handlers': ['console']}},
}

CELERY_BROKER_URL = os.environ.get('CELERY_BROKER_URL', 'redis://127.0.0.1:6379/0')
CELERY_RESULT_BACKEND = os.environ.get('CELERY_RESULT_BACKEND', 'redis://127.0.0.1:6379/1')
CELERY_RESULT_EXPIRES = 600
# Each program can use 512 MB of memory, so this bounds the total to 2 GB.
CELERY_WORKER_CONCURRENCY = 4
# Leave waiting runs in the queue, so that they expire if they wait too long.
CELERY_WORKER_DISABLE_PREFETCH = True
