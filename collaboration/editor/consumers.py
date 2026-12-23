import hashlib
import json

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncWebsocketConsumer

from . import rooms

CLOSE_ROOM_UNAVAILABLE = 4000
CLOSE_UPDATE_REJECTED = 4001
# A name, a colour and a cursor take about 300 characters.
MAX_PRESENCE_LENGTH = 2000


class EditorConsumer(AsyncWebsocketConsumer):
    """One editor connected to one room.

    Binary frames are Yjs updates in both directions. Text frames are JSON.
    """
    group = None
    # This person's id in the browser's list of cursors. Set once they send one.
    presence_id = None

    async def connect(self):
        self.room_id = self.scope['url_route']['kwargs']['room_id']
        await self.accept()
        try:
            room, _ = await database_sync_to_async(rooms.open_room)(self.room_id)
            self.generation = room.created_at
            # Channels group names cannot contain the slashes in fork URLs.
            self.group = 'room_' + hashlib.sha256(self.room_id.encode()).hexdigest()
            await self.channel_layer.group_add(self.group, self.channel_name)
            # Read again now that broadcasts reach us, so no update is missed.
            room, _ = await database_sync_to_async(rooms.open_room)(self.room_id)
            self.generation = room.created_at
            parent = await database_sync_to_async(rooms.parent_info)(self.room_id)
        except rooms.RoomError as error:
            await self.fail(error)
            return

        await self.send_json({
            'type': 'room',
            'language': room.language,
            'generation': self.generation.isoformat(),
            'parent': parent,
        })
        await self.send(bytes_data=bytes(room.yjs_state or b'\x00\x00'))
        # The others answer with their names and cursors.
        await self.broadcast('broadcast_joined')

    async def disconnect(self, close_code):
        if self.group:
            await self.channel_layer.group_discard(self.group, self.channel_name)
            if self.presence_id is not None:
                await self.broadcast('broadcast_left', id=self.presence_id)

    async def receive(self, text_data=None, bytes_data=None):
        if not self.group:
            return
        try:
            if bytes_data is not None:
                await self.receive_update(bytes_data)
            else:
                await self.receive_message(text_data)
        except rooms.ForkFailed as error:
            # The room itself is fine, so keep the connection open.
            await self.send_json({'type': 'fork_failed', 'detail': str(error)})
        except rooms.RoomError as error:
            await self.fail(error)

    async def receive_update(self, update):
        await database_sync_to_async(rooms.apply_update)(self.room_id, self.generation, update)
        await self.broadcast('broadcast_update', update=update)

    async def receive_message(self, text_data):
        try:
            data = json.loads(text_data)
        except json.JSONDecodeError:
            return
        if not isinstance(data, dict):
            return

        kind = data.get('type')
        if kind == 'ping':
            await self.send_json({'type': 'pong'})
        elif kind == 'set_language':
            language = data.get('language')
            if not isinstance(language, str) or language not in rooms.LANGUAGES:
                return
            await database_sync_to_async(rooms.set_language)(self.room_id, self.generation, language)
            await self.broadcast('broadcast_language', language=language)
        elif kind == 'fork':
            fork = await database_sync_to_async(rooms.fork_room)(self.room_id, self.generation)
            await self.send_json({
                'type': 'forked', 'room_id': fork.room_id, 'generation': fork.created_at.isoformat(),
            })
        elif kind == 'presence':
            # Names and cursors are only passed along. They are never stored,
            # and they don't extend the room.
            presence_id, state = data.get('id'), data.get('state')
            if (isinstance(presence_id, int) and 0 <= presence_id < 2 ** 32
                    and isinstance(state, str) and len(state) <= MAX_PRESENCE_LENGTH):
                self.presence_id = presence_id
                await self.broadcast('broadcast_presence', id=presence_id, state=state)

    async def broadcast(self, kind, **payload):
        await self.channel_layer.group_send(self.group, {
            'type': kind,
            'sender': self.channel_name,
            'generation': self.generation.isoformat(),
            **payload,
        })

    async def is_current(self, event):
        """Leave if this URL expired and was reused while the tab stayed open."""
        if event['generation'] == self.generation.isoformat():
            return True
        await self.fail(rooms.RoomExpired('This room expired 24 hours after its last edit.'))
        return False

    async def broadcast_update(self, event):
        if event['sender'] != self.channel_name and await self.is_current(event):
            await self.send(bytes_data=event['update'])

    async def broadcast_language(self, event):
        if await self.is_current(event):
            await self.send_json({'type': 'language', 'language': event['language']})

    async def broadcast_joined(self, event):
        await self.pass_on(event, {'type': 'joined'})

    async def broadcast_presence(self, event):
        await self.pass_on(event, {'type': 'presence', 'id': event['id'], 'state': event['state']})

    async def broadcast_left(self, event):
        await self.pass_on(event, {'type': 'left', 'id': event['id']})

    async def pass_on(self, event, message):
        # Unlike edits, these also arrive from tabs whose room has expired, so
        # another generation says nothing about this one.
        if event['sender'] != self.channel_name and event['generation'] == self.generation.isoformat():
            await self.send_json(message)

    async def fail(self, error):
        await self.send_json({
            'type': 'error',
            'code': error.code,
            'detail': str(error),
            'parent': await database_sync_to_async(rooms.nearest_active_parent)(self.room_id),
        })
        rejected = isinstance(error, rooms.UpdateRejected)
        await self.close(code=CLOSE_UPDATE_REJECTED if rejected else CLOSE_ROOM_UNAVAILABLE)

    async def send_json(self, data):
        await self.send(text_data=json.dumps(data))
