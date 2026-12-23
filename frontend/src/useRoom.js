import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import * as Y from 'yjs';
import { collaborationSocket } from './config';
import { Presence } from './presence';

const REMOTE = Symbol('remote');
const BATCH_MS = 50;
const PRESENCE_MS = 100;
const HEARTBEAT_MS = 15000;
const ANSWER_MS = 10000;
const RECONNECT_MS = 900;
const RESYNC_MS = 5000;

/**
 * Keeps a Yjs document in sync with one room.
 *
 * Use it in a component keyed by `roomId`. Edits made while disconnected are
 * merged on reconnect, even if the page was left in the meantime.
 *
 * `onOpen(generation)` runs once the room is found. The generation tells this
 * room apart from an expired one at the same URL. `onForked(id, generation)`
 * runs when a fork you asked for is ready.
 */
export function useRoom(roomId, { onOpen, onForked }) {
  const [doc] = useState(() => new Y.Doc());
  const [presence] = useState(() => new Presence(doc));
  const [connection, setConnection] = useState('connecting');
  const [isReady, setIsReady] = useState(false);
  const [language, setLanguageState] = useState('java');
  const [parent, setParent] = useState(null);
  const [error, setError] = useState(null);
  const [forkState, setForkState] = useState({ pending: false, error: '' });
  const connectionRef = useRef(null);
  const handleOpen = useEffectEvent(onOpen);
  const handleForked = useEffectEvent(onForked);

  useEffect(() => {
    let socket;
    let synced = false; // This connection has exchanged its starting state.
    let syncedAt = 0;
    let hasLeft = false;
    let stopped = false;
    let generation = null;
    let batchTimer;
    let presenceTimer;
    let heartbeatTimer;
    let answerTimer;
    let reconnectTimer;

    // Edits wait in `unsent` for the next batch. The server answers in order,
    // so its answer to a ping also confirms every batch sent before that ping.
    let unsent = [];
    let sent = 0;
    let confirmed = 0;
    let pinged = null; // The value of `sent` when the unanswered ping went out.

    const isSaved = () => !unsent.length && confirmed === sent;
    const isOpen = () => socket.readyState === WebSocket.OPEN;

    const ping = () => {
      if (pinged !== null || !synced || !isOpen()) return;
      pinged = sent;
      socket.send(JSON.stringify({ type: 'ping' }));
      answerTimer = window.setTimeout(reconnect, ANSWER_MS);
    };

    const flush = () => {
      window.clearTimeout(batchTimer);
      batchTimer = undefined;
      if (!unsent.length || !synced || !isOpen()) return;
      socket.send(Y.mergeUpdates(unsent));
      unsent = [];
      sent += 1;
      ping();
    };

    const send = (message) => {
      if (!synced || !isOpen()) return false;
      flush(); // Keep edits ahead of whatever depends on them.
      socket.send(JSON.stringify(message));
      return true;
    };

    const sendPresence = () => {
      window.clearTimeout(presenceTimer);
      presenceTimer = undefined;
      send({ type: 'presence', id: presence.id, state: presence.describe() });
    };

    const onLocalUpdate = (update, origin) => {
      if (origin === REMOTE) return;
      unsent.push(update);
      batchTimer ??= window.setTimeout(flush, BATCH_MS);
    };

    const onPresenceChange = (id) => {
      // Nobody needs to hear about your cursor while you are alone.
      if (id !== presence.id || presence.people.length < 2) return;
      presenceTimer ??= window.setTimeout(sendPresence, PRESENCE_MS);
    };

    const fail = (problem) => {
      stopped = true;
      presence.removeOthers();
      setError(problem);
      setConnection('disconnected');
      setForkState({ pending: false, error: '' });
      stopIfLeft();
    };

    // The first binary message is the server's whole document. Merge it, then
    // send back anything it is missing, such as edits made while offline.
    const syncState = (state) => {
      window.clearTimeout(answerTimer);
      Y.applyUpdate(doc, state, REMOTE);
      const serverDoc = new Y.Doc();
      Y.applyUpdate(serverDoc, state);
      synced = true;
      syncedAt = Date.now();
      unsent = [];
      if (Y.equalSnapshots(Y.snapshot(serverDoc), Y.snapshot(doc))) {
        confirmed = sent;
      } else {
        socket.send(Y.encodeStateAsUpdate(doc, Y.encodeStateVector(serverDoc)));
        sent += 1;
        ping();
      }
      serverDoc.destroy();
      sendPresence();
      setIsReady(true);
      setConnection('live');
      stopIfLeft();
    };

    const onUpdate = (update) => {
      Y.applyUpdate(doc, update, REMOTE);
      // An edit that builds on one that never arrived has to wait for it.
      // Connecting again fetches everything.
      if (doc.store.pendingStructs && Date.now() - syncedAt > RESYNC_MS) reconnect();
    };

    const onMessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        const update = new Uint8Array(event.data);
        if (synced) onUpdate(update);
        else syncState(update);
        return;
      }
      const data = JSON.parse(event.data);
      if (data.type === 'pong') {
        window.clearTimeout(answerTimer);
        confirmed = pinged;
        pinged = null;
        if (confirmed < sent) ping();
        stopIfLeft();
      } else if (data.type === 'room') {
        if (generation && generation !== data.generation) {
          fail({ code: 'expired', detail: 'This room expired 24 hours after its last edit.' });
          socket.close();
          return;
        }
        const isFirst = !generation;
        generation = data.generation;
        setLanguageState(data.language);
        setParent(data.parent);
        if (isFirst) handleOpen(generation);
      } else if (data.type === 'language') {
        setLanguageState(data.language);
      } else if (data.type === 'presence') {
        presence.receive(data.id, data.state);
      } else if (data.type === 'joined') {
        sendPresence();
      } else if (data.type === 'left') {
        // Your own id means that a connection you lost earlier has now ended.
        if (data.id === presence.id) sendPresence();
        else presence.remove(data.id);
      } else if (data.type === 'forked') {
        setForkState({ pending: false, error: '' });
        if (!hasLeft) handleForked(data.room_id, data.generation);
      } else if (data.type === 'fork_failed') {
        setForkState({ pending: false, error: data.detail });
      } else if (data.type === 'error') {
        fail(data);
      }
    };

    const open = () => {
      const path = roomId.split('/').map(encodeURIComponent).join('/');
      socket = new WebSocket(`${collaborationSocket}/ws/room/${path}/`);
      socket.binaryType = 'arraybuffer';
      socket.onmessage = (event) => { if (!stopped) onMessage(event); };
      socket.onclose = reconnect;
      heartbeatTimer = window.setInterval(ping, HEARTBEAT_MS);
      answerTimer = window.setTimeout(reconnect, ANSWER_MS);
    };

    const disconnect = () => {
      window.clearInterval(heartbeatTimer);
      window.clearTimeout(answerTimer);
      window.clearTimeout(presenceTimer);
      presenceTimer = undefined;
      synced = false;
      pinged = null;
      socket.onclose = null;
      socket.onmessage = null;
      socket.close();
    };

    // The browser says that the connection closed, or the server stopped
    // answering, which browsers can take minutes to notice.
    function reconnect() {
      disconnect();
      if (stopped) return;
      presence.removeOthers();
      setConnection('reconnecting');
      setForkState({ pending: false, error: '' });
      reconnectTimer = window.setTimeout(open, RECONNECT_MS);
    }

    const warnIfUnsaved = (event) => {
      flush();
      if (!stopped && !isSaved()) event.preventDefault();
    };

    // After leaving, this stays connected until the last edits have arrived.
    function stopIfLeft() {
      if (!hasLeft || !(stopped || isSaved())) return;
      stopped = true;
      doc.off('update', onLocalUpdate);
      presence.off('change', onPresenceChange);
      window.removeEventListener('beforeunload', warnIfUnsaved);
      window.clearTimeout(reconnectTimer);
      disconnect();
    }

    doc.on('update', onLocalUpdate);
    presence.on('change', onPresenceChange);
    window.addEventListener('beforeunload', warnIfUnsaved);
    connectionRef.current = { send };
    open();

    return () => {
      connectionRef.current = null;
      flush();
      hasLeft = true;
      stopIfLeft();
    };
  }, [doc, presence, roomId]);

  const setLanguage = useCallback((next) => {
    if (connectionRef.current?.send({ type: 'set_language', language: next })) setLanguageState(next);
  }, []);

  const fork = useCallback(() => {
    if (connectionRef.current?.send({ type: 'fork' })) setForkState({ pending: true, error: '' });
  }, []);

  return { doc, presence, connection, isReady, language, setLanguage, parent, error, fork, forkState };
}
