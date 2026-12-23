from django.urls import path

from editor.views import active_rooms

urlpatterns = [
    path('api/rooms/active/', active_rooms),
]
