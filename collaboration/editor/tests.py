import json
from datetime import timedelta
from unittest.mock import patch

from asgiref.sync import async_to_sync
from channels.routing import URLRouter
from channels.testing import WebsocketCommunicator
from django.core.management import call_command
from django.db import IntegrityError
from django.test import TestCase, TransactionTestCase, override_settings
from django.utils import timezone
from pycrdt import Doc, Text

from . import rooms
from .models import Room
from .routing import websocket_urlpatterns


def make_update(text):
    doc = Doc()
    code = doc.get('code', type=Text)
    code += text
    return doc.get_update()


def read_code(room_id):
    doc = Doc()
    code = doc.get('code', type=Text)
    doc.apply_update(bytes(Room.objects.get(room_id=room_id).yjs_state))
    return str(code)


def expire(room_id):
    Room.objects.filter(room_id=room_id).update(expires_at=timezone.now() - timedelta(seconds=1))


class RoomTests(TestCase):
    def open(self, room_id='abc'):
        return rooms.open_room(room_id)[0]

    def nearly_expire(self, room_id='abc'):
        soon = timezone.now() + timedelta(minutes=5)
        Room.objects.filter(room_id=room_id).update(expires_at=soon)
        return soon

    def test_viewing_does_not_extend_but_editing_does(self):
        room = self.open()
        soon = self.nearly_expire()
        self.assertEqual(self.open().expires_at, soon)
        rooms.apply_update('abc', room.created_at, make_update('x'))
        self.assertGreater(self.open().expires_at, timezone.now() + timedelta(hours=23))
        self.nearly_expire()
        rooms.set_language('abc', room.created_at, 'cpp')
        self.assertGreater(self.open().expires_at, timezone.now() + timedelta(hours=23))

    def test_expired_url_is_reset(self):
        room = self.open()
        rooms.apply_update('abc', room.created_at, make_update('old'))
        rooms.set_language('abc', room.created_at, 'cpp')
        expire('abc')
        fresh, created = rooms.open_room('abc')
        self.assertTrue(created)
        self.assertIsNone(fresh.yjs_state)
        self.assertEqual(fresh.language, 'java')
        # A tab left open from the old room cannot write into the new one.
        with self.assertRaises(rooms.RoomExpired):
            rooms.apply_update('abc', room.created_at, make_update('old'))

    def test_names(self):
        for bad in ('a b', 'a.b', 'a(1)', 'x' * 65, 'a_(0)', 'a_(1)b', 'é', 'abc\n'):
            with self.subTest(bad), self.assertRaises(rooms.InvalidRoomName):
                rooms.open_room(bad)
        self.open('x' * 64)

    def test_concurrent_updates_both_survive(self):
        room = self.open()
        first, second = make_update('first'), make_update('second')
        rooms.apply_update('abc', room.created_at, first)
        rooms.apply_update('abc', room.created_at, second)
        self.assertIn('first', read_code('abc'))
        self.assertIn('second', read_code('abc'))

    def test_bad_and_oversized_updates_are_rejected(self):
        room = self.open()
        rooms.apply_update('abc', room.created_at, make_update('keep'))
        for bad in (b'', b'junk', make_update('x' * 200_001)):
            with self.assertRaises(rooms.UpdateRejected):
                rooms.apply_update('abc', room.created_at, bad)
        self.assertEqual(read_code('abc'), 'keep')

    def test_forks_and_forks_of_forks(self):
        room = self.open()
        rooms.apply_update('abc', room.created_at, make_update('code'))
        rooms.set_language('abc', room.created_at, 'python')
        first = rooms.fork_room('abc', room.created_at)
        second = rooms.fork_room('abc', room.created_at)
        nested = rooms.fork_room(first.room_id, first.created_at)
        self.assertEqual(
            [first.room_id, second.room_id, nested.room_id], ['abc_(1)', 'abc_(2)', 'abc_(1)_(1)'])
        self.assertEqual(nested.language, 'python')
        self.assertEqual(read_code('abc_(1)_(1)'), 'code')
        self.assertEqual(rooms.parent_info('abc_(1)_(1)'), {'room_id': 'abc_(1)', 'active': True})
        self.assertIsNone(rooms.parent_info('abc'))

        rooms.apply_update('abc_(1)', first.created_at, make_update('more'))
        self.assertEqual(read_code('abc'), 'code')

        expire('abc_(1)')
        self.assertFalse(rooms.parent_info('abc_(1)_(1)')['active'])
        self.assertEqual(rooms.fork_room('abc', room.created_at).room_id, 'abc_(1)')
        self.assertEqual(read_code('abc_(1)'), 'code')

    def test_missing_and_expired_forks_are_not_created(self):
        with self.assertRaises(rooms.ForkNotFound):
            rooms.open_room('abc_(1)')
        self.assertFalse(Room.objects.exists())
        fork = rooms.fork_room('abc', self.open().created_at)
        expire(fork.room_id)
        with self.assertRaises(rooms.ForkNotFound):
            rooms.open_room(fork.room_id)

    def test_fork_retries_after_a_collision(self):
        room = self.open()
        outcomes = [IntegrityError(), Room(room_id='abc_(2)')]
        with patch.object(Room.objects, 'create', side_effect=outcomes):
            self.assertEqual(rooms.fork_room('abc', room.created_at).room_id, 'abc_(2)')

    def test_fork_length_limit(self):
        room = self.open('x' * 64)
        with self.assertRaises(rooms.ForkFailed):
            for _ in range(40):
                room = rooms.fork_room(room.room_id, room.created_at)

    def test_details_view(self):
        self.assertEqual(self.client.get('/api/rooms/abc/').json()['parent'], None)
        response = self.client.get('/api/rooms/abc_(1)/')
        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()['parent'], 'abc')
        self.assertEqual(self.client.get('/api/rooms/a.b/').status_code, 400)

    def test_cleanup_only_removes_expired_rooms(self):
        self.open('old'), self.open('new')
        expire('old')
        call_command('cleanup_expired_rooms', verbosity=0)
        self.assertEqual(list(Room.objects.values_list('room_id', flat=True)), ['new'])


@override_settings(CHANNEL_LAYERS={'default': {'BACKEND': 'channels.layers.InMemoryChannelLayer'}})
class ConsumerTests(TransactionTestCase):
    async def join(self, room_id='abc'):
        socket = WebsocketCommunicator(URLRouter(websocket_urlpatterns), f'/ws/room/{room_id}/')
        await socket.connect()
        info = await socket.receive_json_from()
        state = None if info['type'] == 'error' else await socket.receive_from()
        return socket, info, state

    def test_updates_language_and_forks(self):
        async def run():
            one, info, state = await self.join()
            two, _, _ = await self.join()
            self.assertEqual((info['type'], info['parent'], state), ('room', None, b'\x00\x00'))

            update = make_update('hello')
            await one.send_to(bytes_data=update)
            self.assertEqual(await two.receive_from(), update)
            self.assertTrue(await one.receive_nothing())  # No echo to the sender.

            # Unknown languages are ignored, so the next message is a known one.
            await one.send_json_to({'type': 'set_language', 'language': 'cobol'})
            for language in sorted(rooms.LANGUAGES - {'javascript'}) + ['javascript']:
                await one.send_json_to({'type': 'set_language', 'language': language})
                for socket in (one, two):
                    self.assertEqual((await socket.receive_json_from())['language'], language)

            for expected in ('abc_(1)', 'abc_(2)'):
                await one.send_json_to({'type': 'fork'})
                self.assertEqual(await one.receive_json_from(), {'type': 'forked', 'room_id': expected})

            fork, info, state = await self.join('abc_(1)')
            self.assertEqual(info['parent'], {'room_id': 'abc', 'active': True})
            self.assertEqual(info['language'], 'javascript')
            self.assertGreater(len(state), 2)
            for socket in (one, two, fork):
                await socket.disconnect()
        async_to_sync(run)()

    def test_errors(self):
        async def run():
            socket, info, _ = await self.join('abc_(7)')
            self.assertEqual((info['code'], info['parent']), ('fork_not_found', 'abc'))
            socket, info, _ = await self.join('a.b')
            self.assertEqual(info['code'], 'invalid_name')
            socket, _, _ = await self.join()
            await socket.send_to(bytes_data=b'junk')
            self.assertEqual(json.loads(await socket.receive_from())['code'], 'update_rejected')
            self.assertEqual((await socket.receive_output())['code'], 4001)
        async_to_sync(run)()
