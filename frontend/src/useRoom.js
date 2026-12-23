import { useCallback, useEffect, useRef, useState } from 'react';
import * as Y from 'yjs';
import { collaborationSocket } from './config';

const REMOTE = Symbol('remote');
const BATCH_MS = 50;
const HEARTBEAT_MS = 15000;
const RECONNECT_MS = 900;

/**
 * Keeps a Yjs document in sync with one room.
 *
 * Use it in a component keyed by `roomId`: the document lives as long as the
 * component does, so edits made while disconnected are merged on reconnect.
 */
export function useRoom(roomId, onForked) {
  const [doc] = useState(() => new Y.Doc());
  const [connection, setConnection] = useState('connecting');
  const [isReady, setIsReady] = useState(false);
  const [language, setLanguageState] = useState('java');
  const [parent, setParent] = useState(null);
  const [error, setError] = useState(null);
  const [forkState, setForkState] = useState({ pending: false, error: '' });
  const connectionRef = useRef(null);
  const onForkedRef = useRef(onForked);

  useEffect(() => { onForkedRef.current = onForked; }, [onForked]);

  useEffect(() => {
    let socket;
    let synced = false; // This connection has exchanged its starting state.
    let stopped = false;
    let generation = null;
    let unsent = [];
    let batchTimer;
    let heartbeatTimer;
    let reconnectTimer;

    const flush = () => {
      window.clearTimeout(batchTimer);
      batchTimer = undefined;
      if (!unsent.length || !synced || socket.readyState !== WebSocket.OPEN) return;
      socket.send(Y.mergeUpdates(unsent));
      unsent = [];
    };

    const onLocalUpdate = (update, origin) => {
      if (origin === REMOTE) return;
      unsent.push(update);
      batchTimer ??= window.setTimeout(flush, BATCH_MS);
    };

    const fail = (problem) => {
      stopped = true;
      setError(problem);
      setConnection('disconnected');
      setForkState({ pending: false, error: '' });
    };

    // The first binary message is the server's whole document. Merge it, then
    // send back anything it is missing, such as edits made while offline.
    const syncState = (state) => {
      Y.applyUpdate(doc, state, REMOTE);
      const serverDoc = new Y.Doc();
      Y.applyUpdate(serverDoc, state);
      unsent = [];
      if (!Y.equalSnapshots(Y.snapshot(serverDoc), Y.snapshot(doc))) {
        socket.send(Y.encodeStateAsUpdate(doc, Y.encodeStateVector(serverDoc)));
      }
      serverDoc.destroy();
      synced = true;
      setIsReady(true);
      setConnection('live');
    };

    const onMessage = (event) => {
      if (event.data instanceof ArrayBuffer) {
        const update = new Uint8Array(event.data);
        if (synced) Y.applyUpdate(doc, update, REMOTE);
        else syncState(update);
        return;
      }
      const data = JSON.parse(event.data);
      if (data.type === 'room') {
        if (generation && generation !== data.generation) {
          fail({ code: 'expired', detail: 'This room expired 24 hours after its last edit.' });
          socket.close();
          return;
        }
        generation = data.generation;
        setLanguageState(data.language);
        setParent(data.parent);
      } else if (data.type === 'language') {
        setLanguageState(data.language);
      } else if (data.type === 'forked') {
        setForkState({ pending: false, error: '' });
        onForkedRef.current(data.room_id);
      } else if (data.type === 'fork_failed') {
        setForkState({ pending: false, error: data.detail });
      } else if (data.type === 'error') {
        fail(data);
      }
    };

    const open = () => {
      synced = false;
      const current = new WebSocket(`${collaborationSocket}/ws/room/${encodeURIComponent(roomId)}/`);
      socket = current;
      current.binaryType = 'arraybuffer';
      current.onopen = () => {
        heartbeatTimer = window.setInterval(() => {
          if (current.readyState === WebSocket.OPEN) current.send(JSON.stringify({ type: 'ping' }));
        }, HEARTBEAT_MS);
      };
      current.onmessage = (event) => { if (!stopped) onMessage(event); };
      current.onclose = () => {
        window.clearInterval(heartbeatTimer);
        if (stopped) return;
        synced = false;
        setConnection('reconnecting');
        setForkState({ pending: false, error: '' });
        reconnectTimer = window.setTimeout(open, RECONNECT_MS);
      };
    };

    const send = (message) => {
      if (!synced || socket.readyState !== WebSocket.OPEN) return false;
      flush(); // Keep edits ahead of whatever depends on them.
      socket.send(JSON.stringify(message));
      return true;
    };

    doc.on('update', onLocalUpdate);
    connectionRef.current = { send };
    open();

    return () => {
      flush();
      stopped = true;
      doc.off('update', onLocalUpdate);
      connectionRef.current = null;
      window.clearTimeout(batchTimer);
      window.clearTimeout(reconnectTimer);
      window.clearInterval(heartbeatTimer);
      socket.close();
    };
  }, [doc, roomId]);

  const setLanguage = useCallback((next) => {
    if (connectionRef.current?.send({ type: 'set_language', language: next })) setLanguageState(next);
  }, []);

  const fork = useCallback(() => {
    if (connectionRef.current?.send({ type: 'fork' })) setForkState({ pending: true, error: '' });
  }, []);

  return { doc, connection, isReady, language, setLanguage, parent, error, fork, forkState };
}
