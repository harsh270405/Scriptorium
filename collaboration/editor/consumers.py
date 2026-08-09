import json

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer
from django.db import transaction

from .models import Room


class EditorConsumer(AsyncWebsocketConsumer):
    @database_sync_to_async
    def get_or_create_room(self, room_id):
        room, _ = Room.objects.get_or_create(room_id=room_id)
        return (None, True) if room.is_expired else (room, False)

    @database_sync_to_async
    def replace_document(self, content):
        # Row locking makes the service the single sequencer for every room.
        # The returned revision is therefore a globally ordered document state.
        with transaction.atomic():
            room = Room.objects.select_for_update().get(room_id=self.room_id)
            room.code_content = content
            room.revision += 1
            room.save(update_fields=['code_content', 'revision'])
            return room.revision

    @database_sync_to_async
    def set_language(self, language):
        Room.objects.filter(room_id=self.room_id).update(language=language)

    async def connect(self):
        self.room_id = self.scope['url_route']['kwargs']['roomId']
        self.room_group_name = f'room_{self.room_id}'
        room, expired = await self.get_or_create_room(self.room_id)
        await self.accept()
        if expired:
            await self.send(text_data=json.dumps({'error': 'This room has expired.'}))
            await self.close(code=4000)
            return

        await self.channel_layer.group_add(self.room_group_name, self.channel_name)
        await self.send(text_data=json.dumps({
            'type': 'room',
            'language': room.language,
            'expires_at': room.expires_at.isoformat(),
        }))
        await self.send(text_data=json.dumps({
            'type': 'state',
            'code': room.code_content,
            'revision': room.revision,
        }))

    async def disconnect(self, close_code):
        await self.channel_layer.group_discard(self.room_group_name, self.channel_name)

    async def receive(self, text_data):
        try:
            data = json.loads(text_data)
        except json.JSONDecodeError:
            return
        if data.get("type") == "ping":
            await self.send(text_data=json.dumps({"type": "pong"}))
            return
        room, expired = await self.get_or_create_room(self.room_id)
        if expired or not room:
            await self.send(text_data=json.dumps({'error': 'This room has expired.'}))
            await self.close(code=4000)
            return

        if data.get('type') == 'replace':
            code = data.get('code')
            if not isinstance(code, str) or len(code) > 200_000:
                return
            revision = await self.replace_document(code)
            await self.channel_layer.group_send(self.room_group_name, {
                'type': 'broadcast_state',
                'code': code,
                'revision': revision,
            })
        elif data.get('type') == 'set_language':
            language = data.get('language')
            if language not in {'python', 'java'}:
                return
            await self.set_language(language)
            await self.channel_layer.group_send(self.room_group_name, {
                'type': 'broadcast_language',
                'language': language,
            })

    async def broadcast_state(self, event):
        await self.send(text_data=json.dumps({
            'type': 'state',
            'code': event['code'],
            'revision': event['revision'],
        }))

    async def broadcast_language(self, event):
        await self.send(text_data=json.dumps({'type': 'language', 'language': event['language']}))
