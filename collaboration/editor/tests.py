import json
from datetime import timedelta
from unittest.mock import patch

from asgiref.sync import async_to_sync
from channels.db import database_sync_to_async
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
        for bad in ('', 'a b', 'a.b', 'a_(1)', 'x' * 65, 'a/0', 'a/01', 'a/b', 'a/1/', 'a//1', '/1', 'é', 'abc\n'):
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
            [first.room_id, second.room_id, nested.room_id], ['abc/1', 'abc/2', 'abc/1/1'])
        self.assertEqual(nested.language, 'python')
        self.assertEqual(read_code('abc/1/1'), 'code')

        rooms.apply_update('abc/1', first.created_at, make_update('more'))
        self.assertEqual(read_code('abc'), 'code')

        expire('abc/1/1'), expire('abc/1')
        self.assertEqual(rooms.fork_room('abc', room.created_at).room_id, 'abc/3')
        call_command('cleanup_expired_rooms', verbosity=0)
        self.assertEqual(rooms.fork_room('abc', room.created_at).room_id, 'abc/1')
        self.assertEqual(read_code('abc/1'), 'code')

    def test_a_room_lasts_as_long_as_its_forks(self):
        room = self.open()
        first = rooms.fork_room('abc', room.created_at)
        rooms.fork_room('abc', room.created_at)
        nested = rooms.fork_room('abc/1', first.created_at)

        def extended_by(edit, *arguments):
            soon = timezone.now() + timedelta(minutes=5)
            Room.objects.update(expires_at=soon)
            edit(*arguments)
            return sorted(Room.objects.filter(expires_at__gt=soon).values_list('room_id', flat=True))

        def left_after(**time):
            with patch('django.utils.timezone.now', return_value=timezone.now() + timedelta(**time)):
                call_command('cleanup_expired_rooms', verbosity=0)
            return sorted(Room.objects.values_list('room_id', flat=True))

        update, family = make_update('x'), ['abc', 'abc/1', 'abc/1/1']
        self.assertEqual(extended_by(rooms.apply_update, 'abc', room.created_at, update), ['abc'])
        self.assertEqual(extended_by(rooms.apply_update, 'abc/1/1', nested.created_at, update), family)
        self.assertEqual(extended_by(rooms.set_language, 'abc/1/1', nested.created_at, 'cpp'), family)
        family.append('abc/1/1/1')
        self.assertEqual(extended_by(rooms.fork_room, 'abc/1/1', nested.created_at), family)

        self.assertEqual(left_after(minutes=10), family)  # Without abc/2.
        self.assertEqual(left_after(hours=25), [])

    def test_missing_and_expired_forks_are_not_created(self):
        with self.assertRaises(rooms.ForkNotFound):
            rooms.open_room('abc/1')
        self.assertFalse(Room.objects.exists())
        fork = rooms.fork_room('abc', self.open().created_at)
        expire(fork.room_id)
        with self.assertRaises(rooms.ForkNotFound):
            rooms.open_room(fork.room_id)

    def test_fork_retries_after_a_collision(self):
        room = self.open()
        outcomes = [IntegrityError(), Room(room_id='abc/2')]
        with patch.object(Room.objects, 'create', side_effect=outcomes):
            self.assertEqual(rooms.fork_room('abc', room.created_at).room_id, 'abc/2')

    def test_fork_length_limit(self):
        room = self.open('x' * 64)
        with self.assertRaises(rooms.ForkFailed):
            for _ in range(40):
                room = rooms.fork_room(room.room_id, room.created_at)

    def test_active_rooms_view(self):
        rooms.fork_room('abc', self.open().created_at)
        self.open('old')
        expire('old')
        response = self.client.get('/api/rooms/active/', {'id': ['abc', 'abc/1', 'old', 'new', 'a.b', '\0']})
        self.assertEqual(sorted(response.json()['rooms']), ['abc', 'abc/1'])
        self.assertFalse(Room.objects.filter(room_id='new').exists())
        self.assertEqual(self.client.get('/api/rooms/active/').json(), {'rooms': []})
        self.assertEqual(self.client.post('/api/rooms/active/').status_code, 405)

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
            self.assertEqual((info['type'], state), ('room', b'\x00\x00'))
            self.assertEqual(await one.receive_json_from(), {'type': 'joined'})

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

            for expected in ('abc/1', 'abc/2'):
                await one.send_json_to({'type': 'fork'})
                forked = await one.receive_json_from()
                self.assertEqual((forked['type'], forked['room_id']), ('forked', expected))

            fork, info, state = await self.join(forked['room_id'])
            self.assertEqual(info['generation'], forked['generation'])
            self.assertEqual(info['language'], 'javascript')
            self.assertGreater(len(state), 2)
            for socket in (one, two, fork):
                await socket.disconnect()
        async_to_sync(run)()

    def test_errors(self):
        async def run():
            for bad in ('a.b', 'some/longer/path', 'abc%0A'):
                _, info, _ = await self.join(bad)
                self.assertEqual((info['code'], info['parent']), ('invalid_name', None))
            _, info, _ = await self.join('abc/7')
            self.assertEqual((info['code'], info['parent']), ('fork_not_found', None))

            socket, _, _ = await self.join()
            for missing in ('abc/7', 'abc/7/1'):  # Offers the closest room that exists.
                _, info, _ = await self.join(missing)
                self.assertEqual((info['code'], info['parent']), ('fork_not_found', 'abc'))
            await socket.send_to(bytes_data=b'junk')
            self.assertEqual(json.loads(await socket.receive_from())['code'], 'update_rejected')
            self.assertEqual((await socket.receive_output())['code'], 4001)
        async_to_sync(run)()

    def test_names_and_cursors_are_passed_along(self):
        async def run():
            one, _, _ = await self.join()
            two, _, _ = await self.join()
            other, _, _ = await self.join('other')
            before = await Room.objects.aget(room_id='abc')
            self.assertEqual(await one.receive_json_from(), {'type': 'joined'})

            # Anything malformed is ignored, so the next message is the good one.
            for bad in ({}, {'id': '1', 'state': 'x'}, {'id': 1, 'state': None}, {'id': 1, 'state': 'x' * 2001},
                        {'id': -1, 'state': 'x'}, {'id': 2 ** 70, 'state': 'x'}):
                await one.send_json_to({'type': 'presence', **bad})
            await one.send_json_to({'type': 'presence', 'id': 7, 'state': 'cursor'})
            self.assertEqual(await two.receive_json_from(), {'type': 'presence', 'id': 7, 'state': 'cursor'})
            self.assertTrue(await one.receive_nothing())  # No echo to the sender.

            await one.disconnect()
            self.assertEqual(await two.receive_json_from(), {'type': 'left', 'id': 7})
            await two.disconnect()  # Never sent a cursor, so there is nothing to remove.
            self.assertTrue(await other.receive_nothing())
            await other.disconnect()

            after = await Room.objects.aget(room_id='abc')
            self.assertEqual((after.expires_at, after.yjs_state), (before.expires_at, None))
        async_to_sync(run)()

    def test_expired_tabs_do_not_disturb_a_reused_url(self):
        async def run():
            old, _, _ = await self.join()
            await database_sync_to_async(expire)('abc')
            new, _, _ = await self.join()
            self.assertTrue(await old.receive_nothing())
            await old.send_json_to({'type': 'presence', 'id': 7, 'state': 'cursor'})
            await old.disconnect()
            self.assertTrue(await new.receive_nothing())
            await new.disconnect()
        async_to_sync(run)()
