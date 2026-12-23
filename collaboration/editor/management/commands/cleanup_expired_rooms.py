from django.core.management.base import BaseCommand
from django.utils import timezone
from editor.models import Room

class Command(BaseCommand):
    help = "Delete expired rooms"

    def handle(self, *args, **options):
        deleted_count, _ = Room.objects.filter(expires_at__lte=timezone.now()).delete()
        self.stdout.write(self.style.SUCCESS(f"Successfully deleted {deleted_count} expired rooms."))
