import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { MonacoBinding } from 'y-monaco';
import monaco from './monaco';
import { shareLink } from './roomNames';
import { runCode } from './runCode';
import { useRoom } from './useRoom';

const LANGUAGES = {
  java: { label: 'Java 17', file: 'Main.java' },
  python: { label: 'Python 3.11', file: 'script.py' },
  cpp: { label: 'C++ (GCC 12)', file: 'main.cpp' },
  javascript: { label: 'JavaScript (Node 18)', file: 'main.js' },
};

export default function EditorRoom() {
  const { roomId } = useParams();
  // The key gives every room, including a fresh fork, its own state.
  return <Room key={roomId} roomId={roomId} />;
}

function Room({ roomId }) {
  const navigate = useNavigate();
  const openRoom = useCallback((id) => navigate(`/${id}`), [navigate]);
  const {
    doc, connection, isReady, language, setLanguage, parent, error, fork, forkState,
  } = useRoom(roomId, openRoom);
  const [stdin, setStdin] = useState('');
  const [output, setOutput] = useState('Run your code to see output here.');
  const [isRunning, setIsRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const runRef = useRef(null);
  const isLive = connection === 'live';

  useEffect(() => () => runRef.current?.abort(), []);

  const handleEditorMount = (editor) => {
    const model = editor.getModel();
    // The binding removes itself when the editor disposes of this model.
    new MonacoBinding(doc.getText('code'), model, new Set([editor]));
    // Yjs positions count characters, so every client needs the same line
    // endings. Monaco would otherwise use CRLF on Windows.
    model.setEOL(monaco.editor.EndOfLineSequence.LF);
  };

  const handleRun = async () => {
    const controller = new AbortController();
    runRef.current = controller;
    setIsRunning(true);
    setOutput('Running...');
    try {
      const code = doc.getText('code').toString();
      setOutput(await runCode({ language, code, stdin }, controller.signal));
    } catch (problem) {
      if (controller.signal.aborted) return;
      setOutput(problem.message);
    }
    setIsRunning(false);
  };

  const copyLink = async () => {
    const link = shareLink(roomId);
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt('Copy this link:', link);
    }
  };

  if (error && !isReady) {
    return (
      <main className="room-error">
        <h1>Room unavailable</h1>
        <p>{error.detail}</p>
        {error.parent && <Link to={`/${error.parent}`}>← Go to parent {error.parent}</Link>}
        <Link to="/">Back home</Link>
      </main>
    );
  }

  return (
    <main className="workspace">
      <header className="workspace-header">
        <Link to="/" className="workspace-brand">
          <span className="brand-mark">&lt;/&gt;</span> Scriptorium
        </Link>
        <div className="room-meta">
          <span className={`connection-dot ${connection}`} /> {isLive ? 'Live' : connection}
        </div>
        <div className="room-name">
          <span>ROOM</span><strong>{roomId}</strong>
        </div>
      </header>

      {error && (
        <p className="room-banner" role="alert">
          {error.detail} Changes here are no longer saved. Copy anything you need, then reload the page.
        </p>
      )}

      <section className="workspace-toolbar">
        <label className="language-select">
          Language
          <select value={language} disabled={!isLive} onChange={(event) => setLanguage(event.target.value)}>
            {Object.entries(LANGUAGES).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <button className="button button-run" onClick={handleRun} disabled={isRunning || !isReady}>
          {isRunning ? 'Running...' : isReady ? '▶ Run code' : 'Syncing...'}
        </button>
        <div className="toolbar-actions">
          {forkState.error && <span className="toolbar-error" role="alert">{forkState.error}</span>}
          {parent && (parent.active
            ? <Link className="toolbar-button" to={`/${parent.room_id}`} title={`Back to ${parent.room_id}`}>← Parent: {parent.room_id}</Link>
            : <span className="toolbar-button is-disabled" title={`${parent.room_id} has expired`}>Parent expired</span>)}
          <button className="toolbar-button" onClick={fork} disabled={!isLive || forkState.pending} title="Copy this code into a new room">
            {forkState.pending ? 'Forking...' : 'Fork'}
          </button>
          <button className="toolbar-button" onClick={copyLink}>{copied ? 'Copied' : 'Copy room link'}</button>
        </div>
      </section>

      <section className="editor-layout">
        <div className="editor-pane">
          <div className="pane-label">
            EDITOR <span>{isReady ? LANGUAGES[language].file : 'connecting...'}</span>
          </div>
          <Editor
            height="100%"
            theme="vs-dark"
            language={language}
            onMount={handleEditorMount}
            options={{
              minimap: { enabled: false },
              fontSize: 14,
              padding: { top: 16 },
              automaticLayout: true,
              placeholder: 'Write your code here',
              readOnly: !isReady,
            }}
          />
        </div>

        <aside className="io-pane">
          <section className="input-pane">
            <div className="pane-label">STANDARD INPUT <span>only you see this</span></div>
            <textarea
              value={stdin}
              onChange={(event) => setStdin(event.target.value)}
              placeholder="Type input for your program..."
              aria-label="Standard input"
              spellCheck="false"
            />
          </section>
          <section className="output-pane">
            <div className="pane-label">OUTPUT <span>only you see this</span></div>
            <pre>{output}</pre>
          </section>
        </aside>
      </section>
    </main>
  );
}
