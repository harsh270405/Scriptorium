import uuid
from datetime import timedelta
from django.db import models
from django.utils import timezone

def default_expiration():
    return timezone.now() + timedelta(hours=24)

class Room(models.Model):
    room_id = models.CharField(max_length=64, unique=True, primary_key=True)
    language = models.CharField(max_length=32, default="java")
    code_content = models.TextField(blank=True, default="")
    # A canonical Yjs document update. Every collaborator must start from this
    # same CRDT state before creating edits, otherwise equal-looking starter
    # text has different internal item IDs and concurrent edits diverge.
    yjs_state = models.BinaryField(blank=True, null=True)
    revision = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(default=default_expiration)

    @property
    def is_expired(self):
        return timezone.now() >= self.expires_at

    def __str__(self):
        return f"Room {self.room_id} ({'Expired' if self.is_expired else 'Active'})"
