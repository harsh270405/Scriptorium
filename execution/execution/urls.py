from django.urls import path

from runner import views

urlpatterns = [
    path('execute/', views.submit_job),
    path('results/<str:task_id>/', views.get_status),
]
