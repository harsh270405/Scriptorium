import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { MonacoBinding } from 'y-monaco';
import { ArrowLeft, Check, Fork, LinkIcon, Logo, Play } from './icons';
import { LANGUAGES } from './languages';
import monaco from './monaco';
import { shareLink } from './roomNames';
import { runCode } from './runCode';
import { useRoom } from './useRoom';

const IDLE_OUTPUT = 'Run the code to see its output here.';
const CONNECTION_LABELS = {
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  disconnected: 'Disconnected',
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
  const [output, setOutput] = useState(IDLE_OUTPUT);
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
      <main className="room-message">
        <h1>Room unavailable</h1>
        <p>{error.detail}</p>
        <nav>
          {error.parent && (
            <Link className="button button-accent" to={`/${error.parent}`}><ArrowLeft /><span>Go to {error.parent}</span></Link>
          )}
          <Link className="button" to="/">Home page</Link>
        </nav>
      </main>
    );
  }

  return (
    <main className="room">
      <header className="room-bar">
        <div className="room-identity">
          <Link to="/" aria-label="Scriptorium home"><Logo /></Link>
          <h1 title={roomId}>{roomId}</h1>
          <span role="status">
            {!isLive && <span className={`connection ${connection}`}>{CONNECTION_LABELS[connection]}</span>}
          </span>
        </div>
        <div className="room-run">
          <select
            className="language-select"
            aria-label="Language"
            value={language}
            disabled={!isLive}
            onChange={(event) => setLanguage(event.target.value)}
          >
            {Object.entries(LANGUAGES).map(([id, { name, version }]) => (
              <option key={id} value={id}>{name} ({version})</option>
            ))}
          </select>
          <button type="button" className="button button-accent" onClick={handleRun} disabled={isRunning || !isReady}>
            <Play /> {isRunning ? 'Running...' : 'Run code'}
          </button>
        </div>
        <div className="room-actions">
          {forkState.error && <span className="actions-error" role="alert">{forkState.error}</span>}
          {parent && (parent.active
            ? (
              <Link className="button parent-link" to={`/${parent.room_id}`} title={`Back to parent: ${parent.room_id}`}>
                <ArrowLeft /><span>{parent.room_id}</span>
              </Link>
            )
            : <span className="parent-expired" title={`${parent.room_id} has expired`}>Parent expired</span>)}
          <button type="button" className="button" onClick={fork} disabled={!isLive || forkState.pending} title="Copy this code into a new room">
            <Fork /> {forkState.pending ? 'Forking...' : 'Fork'}
          </button>
          <button type="button" className="button" onClick={copyLink}>
            {copied ? <><Check /> Copied</> : <><LinkIcon /> Copy link</>}
          </button>
        </div>
      </header>

      {error && (
        <p className="room-banner" role="alert">
          {error.detail} Changes here are no longer saved. Copy anything you need, then reload the page.
        </p>
      )}

      <div className="room-panels">
        <section className="room-panel editor-panel" aria-label="Code">
          <div className="panel-title"><span className="file-name">{LANGUAGES[language].file}</span></div>
          <div className="editor-body">
            <Editor
              height="100%"
              theme="scriptorium"
              language={language}
              onMount={handleEditorMount}
              loading="Loading editor..."
              options={{
                minimap: { enabled: false },
                fontFamily: "'JetBrains Mono', Consolas, monospace",
                fontLigatures: false,
                fontSize: 14,
                lineHeight: 22,
                padding: { top: 14, bottom: 14 },
                automaticLayout: true,
                scrollBeyondLastLine: false,
                placeholder: 'Write your code here',
                readOnly: !isReady,
              }}
            />
          </div>
        </section>
        <section className="room-panel">
          <label className="panel-title" htmlFor="stdin">Input <small>Only you see this</small></label>
          <textarea
            id="stdin"
            value={stdin}
            onChange={(event) => setStdin(event.target.value)}
            placeholder="Type or paste the test input"
            spellCheck="false"
          />
        </section>
        <section className="room-panel" aria-label="Output">
          <div className="panel-title">Output <small>Only you see this</small></div>
          <pre className={output === IDLE_OUTPUT || isRunning ? 'is-idle' : undefined} aria-live="polite">{output}</pre>
        </section>
      </div>
    </main>
  );
}
