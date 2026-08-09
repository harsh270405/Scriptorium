import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { collaborationApi, collaborationSocket, executionApi } from './config';

const DEFAULT_CODE = 
`// Write your code here`;

const formatRemaining = (expiresAt) => {
  if (!expiresAt) return '24:00:00';
  const seconds = Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000));
  if (!seconds) return 'expired';
  return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60]
    .map((value) => String(value).padStart(2, '0')).join(':');
};

// Map a cursor offset through a whole-document replacement. This keeps a
// collaborator's cursor steady when another user's canonical update arrives.
const mapOffset = (previous, next, offset) => {
  let prefix = 0;
  while (prefix < previous.length && prefix < next.length && previous[prefix] === next[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < previous.length - prefix && suffix < next.length - prefix
    && previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]) suffix += 1;
  const replacedEnd = previous.length - suffix;
  if (offset <= prefix) return offset;
  if (offset >= replacedEnd) return offset + (next.length - previous.length);
  return prefix + (next.length - prefix - suffix);
};

export default function EditorRoom() {
  const { roomId } = useParams();
  const [language, setLanguage] = useState('java');
  const [stdin, setStdin] = useState('');
  const [output, setOutput] = useState('Run your code to see output here.');
  const [isRunning, setIsRunning] = useState(false);
  const [connection, setConnection] = useState('connecting');
  const [isReady, setIsReady] = useState(false);
  const [expiresAt, setExpiresAt] = useState(null);
  const [timeLeft, setTimeLeft] = useState('24:00:00');
  const [roomError, setRoomError] = useState('');
  const editorRef = useRef(null);
  const wsRef = useRef(null);
  const codeRef = useRef('');
  const revisionRef = useRef(-1);
  const applyingRemoteRef = useRef(false);
  const publishTimerRef = useRef(null);
  const pollingRef = useRef(null);
  const readyRef = useRef(false);
  const seededRef = useRef(false);
  const heartbeatTimerRef = useRef(null);
  const pendingCodeRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`${collaborationApi}/api/rooms/${encodeURIComponent(roomId)}/`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.detail || 'Unable to open this room.');
        return data;
      })
      .then((room) => { if (!cancelled) { setExpiresAt(room.expires_at); setLanguage(room.language); } })
      .catch(() => !cancelled && setRoomError('Unable to reach the collaboration service.'));
    return () => { cancelled = true; };
  }, [roomId]);

  useEffect(() => {
    const timer = window.setInterval(() => setTimeLeft(formatRemaining(expiresAt)), 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);

  useEffect(() => {
    let active = true;
    let reconnectTimer;
    readyRef.current = false;
    seededRef.current = false;
    revisionRef.current = -1;
    codeRef.current = '';

    const applyCanonicalState = (code, revision) => {
      if (revision < revisionRef.current) return;
      revisionRef.current = revision;
      codeRef.current = code;
      const editor = editorRef.current;
      if (editor && editor.getValue() !== code) {
        const model = editor.getModel();
        const selection = editor.getSelection();
        const previous = editor.getValue();
        const startOffset = selection && model ? model.getOffsetAt(selection.getStartPosition()) : 0;
        const endOffset = selection && model ? model.getOffsetAt(selection.getEndPosition()) : startOffset;
        applyingRemoteRef.current = true;
        editor.setValue(code);
        const updatedModel = editor.getModel();
        if (selection && updatedModel) {
          const start = updatedModel.getPositionAt(Math.max(0, Math.min(code.length, mapOffset(previous, code, startOffset))));
          const end = updatedModel.getPositionAt(Math.max(0, Math.min(code.length, mapOffset(previous, code, endOffset))));
          editor.setSelection({
            startLineNumber: start.lineNumber,
            startColumn: start.column,
            endLineNumber: end.lineNumber,
            endColumn: end.column,
          });
          editor.revealPositionInCenterIfOutsideViewport(end);
        }
        applyingRemoteRef.current = false;
      }
      readyRef.current = true;
      setIsReady(true);
    };

    const openSocket = () => {
      if (!active) return;
      setConnection('connecting');
      const ws = new WebSocket(`${collaborationSocket}/ws/room/${encodeURIComponent(roomId)}/`);
      wsRef.current = ws;
      ws.onopen = () => {
        if (!active || wsRef.current !== ws) return;

        setConnection('live');

        window.clearInterval(heartbeatTimerRef.current);
        heartbeatTimerRef.current = window.setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
            }
        }, 15000);

        if (pendingCodeRef.current !== null) {
            ws.send(JSON.stringify({
            type: 'replace',
            code: pendingCodeRef.current,
            }));
        }
      };
      ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.error) return setRoomError(data.error);
        if (data.type === 'room') {
          setExpiresAt(data.expires_at);
          setLanguage(data.language);
        } else if (data.type === 'language') {
          setLanguage(data.language);
        } else if (data.type === 'state') {
          if (data.revision === 0 && !data.code && !seededRef.current) {
            seededRef.current = true;
            codeRef.current = DEFAULT_CODE;
            applyingRemoteRef.current = true;
            editorRef.current?.setValue(DEFAULT_CODE);
            applyingRemoteRef.current = false;
            ws.send(JSON.stringify({ type: 'replace', code: DEFAULT_CODE }));
          } else {
            if (pendingCodeRef.current !== null) {
                if (data.code === pendingCodeRef.current) {
                    pendingCodeRef.current = null; // Server acknowledged this local version.
                } else {
                    return; // Do not overwrite unsent local text during a reconnect.
                }
                }
            applyCanonicalState(data.code, data.revision);
          }
        }
      };
      ws.onclose = () => {
        window.clearInterval(heartbeatTimerRef.current);
        if (!active || wsRef.current !== ws) return;
        setConnection('reconnecting');
        reconnectTimer = window.setTimeout(openSocket, 900);
      };
    };
    openSocket();
    return () => {
      active = false;
      window.clearTimeout(reconnectTimer);
      window.clearTimeout(publishTimerRef.current);
      window.clearInterval(heartbeatTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [roomId]);

  useEffect(() => () => window.clearInterval(pollingRef.current), []);

  const publish = (code) => {
    window.clearTimeout(publishTimerRef.current);
    publishTimerRef.current = window.setTimeout(() => {
      const ws = wsRef.current;
      if (readyRef.current && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'replace', code }));
    }, 60);
  };

  const handleEditorMount = (editor) => {
    editorRef.current = editor;
    if (codeRef.current) editor.setValue(codeRef.current);
  };

  const handleEditorChange = (value = '') => {
    if (applyingRemoteRef.current) return;
    codeRef.current = value;
    pendingCodeRef.current = value;
    if (readyRef.current) publish(value);
  };

  const changeLanguage = (nextLanguage) => {
    setLanguage(nextLanguage);
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'set_language', language: nextLanguage }));
  };

  const runCode = async () => {
    if (!editorRef.current || isRunning) return;
    setIsRunning(true); setOutput('Queuing isolated execution...');
    try {
      const response = await fetch(`${executionApi}/execute/`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language, code: codeRef.current, stdin }) });
      const submitted = await response.json();
      if (!response.ok) throw new Error(submitted.detail || 'Could not queue this run.');
      pollingRef.current = window.setInterval(async () => {
        const status = await (await fetch(`${executionApi}/results/${submitted.task_id}/`)).json();
        if (status.status !== 'processing') { window.clearInterval(pollingRef.current); setOutput(status.result?.output ?? 'Execution finished without output.'); setIsRunning(false); }
      }, 700);
    } catch (error) { setOutput(error.message || 'Failed to connect to the execution service.'); setIsRunning(false); }
  };

  if (roomError) return <main className="room-error"><Link to="/">← Back home</Link><h1>Room unavailable</h1><p>{roomError}</p></main>;
  const fileNames = {
    java: 'Main.java',
    python: 'script.py',
    cpp: 'main.cpp',
    javascript: 'main.js',
    go: 'main.go'
  };
  return <main className="workspace">
   <header className="workspace-header">
    <Link to="/" className="workspace-brand">
        <span className="brand-mark">&lt;/&gt;</span> Scriptorium
    </Link>
    <div className="room-meta">
        <span className={`connection-dot ${connection}`} /> {connection === 'live' ? 'Live' : connection}
    </div>
    <div className="room-name">
        <span>ROOM</span><strong>{roomId}</strong>
    </div>
    <div className="expiry">
        <span>EXPIRES IN</span><strong>{timeLeft}</strong>
    </div>
    </header>

    <section className="workspace-toolbar">
    <label className="language-select">
        Language 
        <select value={language} onChange={(event) => changeLanguage(event.target.value)}>
        <option value="java">Java 17</option>
        <option value="python">Python 3.11</option>
        <option value="cpp">C++ (GCC 12)</option>
        <option value="javascript">JavaScript (Node 18)</option>
        </select>
    </label>
    <button 
        className="button button-run" 
        onClick={runCode} 
        disabled={isRunning || connection !== 'live' || !isReady}
    >
        {isRunning ? 'Running...' : isReady ? '▶ Run code' : 'Syncing...'}
    </button>
    <button 
        className="share-button" 
        onClick={() => navigator.clipboard?.writeText(window.location.href)}
    >
        Copy room link
    </button>
    </section>

    <section className="editor-layout">
    <div className="editor-pane">
        <div className="pane-label">
        EDITOR <span>{isReady ? fileNames[language] : 'synchronizing canonical document...'}</span>
        </div>
        <Editor 
        key={roomId} 
        height="100%" 
        theme="vs-dark" 
        language={language} 
        onMount={handleEditorMount} 
        onChange={handleEditorChange} 
        options={{ 
            minimap: { enabled: false }, 
            fontSize: 14, 
            padding: { top: 16 }, 
            automaticLayout: true, 
            readOnly: !isReady 
        }} 
        />
    </div>
    
    <aside className="io-pane">
        <section className="input-pane">
        <div className="pane-label">STANDARD INPUT</div>
        <textarea 
            value={stdin} 
            onChange={(event) => setStdin(event.target.value)} 
            placeholder="Type input for your program..." 
            spellCheck="false" 
        />
        </section>
        <section className="output-pane">
        <div className="pane-label">OUTPUT</div>
        <pre>{output}</pre>
        </section>
    </aside>
    </section>
</main>;
}