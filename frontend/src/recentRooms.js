import { roomsApi } from './config';
import { load, save, savedKeys } from './storage';

const MAX_ROOMS = 50; // As in collaboration/editor/views.py.

export const savedRooms = () => load('recent') ?? [];

export const rememberRoom = (roomId) => (
  save('recent', [roomId, ...savedRooms().filter((id) => id !== roomId)].slice(0, MAX_ROOMS))
);

export const forgetRooms = () => save('recent', null);

/** The rooms you opened that still exist, newest first. Forgets expired ones and their tests. */
export async function findActiveRooms() {
  const recent = savedRooms();
  const tested = savedKeys('tests:');
  const ids = [...new Set([...recent, ...tested])].slice(0, MAX_ROOMS);
  if (!ids.length) return [];

  const query = new URLSearchParams(ids.map((id) => ['id', id]));
  const { rooms } = await (await fetch(`${roomsApi}/active/?${query}`)).json();
  const expired = ids.filter((id) => !rooms.includes(id));
  expired.filter((id) => tested.includes(id)).forEach((id) => save(`tests:${id}`, null));
  const active = recent.filter((id) => !expired.includes(id));
  save('recent', active.length ? active : null);
  return active;
}
