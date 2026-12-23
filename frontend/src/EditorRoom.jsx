import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Editor from '@monaco-editor/react';
import { bindEditor } from './bindEditor';
import { ArrowLeft, Check, Download, Fork, LinkIcon, Logo, Play } from './icons';
import { LANGUAGES } from './languages';
import './monaco';
import People from './People';
import { rememberRoom } from './recentRooms';
import { OutputPanel, TestPanel } from './TestPanel';
import { useRoom } from './useRoom';
import { useTests } from './useTests';

const STARTERS = import.meta.glob('./starters/*', { query: '?raw', import: 'default', eager: true });

const CONNECTION_LABELS = {
  connecting: 'Connecting',
  reconnecting: 'Reconnecting',
  disconnected: 'Disconnected',
};

// iPhones zoom in on anything smaller than 16px when you start typing.
const FONT_SIZE = matchMedia('(pointer: coarse)').matches ? 16 : 14;

export default function EditorRoom() {
  // Everything after the first slash, such as "two-sum/1".
  const roomId = useParams()['*'].replace(/\/+$/, '');
  // The key gives every room, including a fresh fork, its own state.
  return <Room key={roomId} roomId={roomId} />;
}

function Room({ roomId }) {
  const navigate = useNavigate();
  const { open, copyTo, run, ...tests } = useTests(roomId);
  const {
    doc, presence, connection, isReady, language, setLanguage, parent, error, fork, forkState,
  } = useRoom(roomId, {
    onOpen: (generation) => {
      rememberRoom(roomId);
      open(generation);
    },
    onForked: (forkId, generation) => {
      copyTo(forkId, generation);
      navigate(`/${forkId}`);
    },
  });
  const [copied, setCopied] = useState(false);
  const editorRef = useRef(null);
  const isLive = connection === 'live';
  const canRun = isReady && !tests.isRunning;
  const fileName = LANGUAGES[language].file;

  const isEmpty = useSyncExternalStore(
    useCallback((notify) => {
      const text = doc.getText('code');
      text.observe(notify);
      return () => text.unobserve(notify);
    }, [doc]),
    () => doc.getText('code').length === 0,
  );

  useEffect(() => {
    document.title = `${roomId} · Scriptorium`;
    return () => { document.title = 'Scriptorium'; };
  }, [roomId]);

  const handleRun = () => run({ language, code: doc.getText('code').toString() });

  const handleKeyDown = useEffectEvent((event) => {
    if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    event.stopPropagation();
    if (canRun) handleRun();
  });

  useEffect(() => {
    // Captured first, because the editor would add a line instead.
    const onKeyDown = (event) => handleKeyDown(event);
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  const handleEditorMount = (editor) => {
    editorRef.current = editor;
    bindEditor(editor, doc.getText('code'), presence);
  };

  const insertStarter = () => {
    const editor = editorRef.current;
    if (!editor) return;
    const range = editor.getModel().getFullModelRange();
    editor.executeEdits('starter', [{ range, text: STARTERS[`./starters/${fileName}`] }]);
    editor.focus();
  };

  const download = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([doc.getText('code').toString()], { type: 'text/plain' }));
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(link.href);
  };

  const copyLink = async () => {
    const link = `${window.location.origin}/${roomId}`;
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
          <People presence={presence} />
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
          <button type="button" className="button button-accent" onClick={handleRun} disabled={!canRun} title="Ctrl+Enter">
            <Play /> {tests.isRunning ? 'Running...' : 'Run code'}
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
          <div className="panel-title">
            <span className="file-name">{fileName}</span>
            {isReady && (isEmpty
              ? <button type="button" className="text-button" onClick={insertStarter}>Use starter code</button>
              : (
                <button type="button" className="icon-button" onClick={download} aria-label={`Download ${fileName}`} title={`Download ${fileName}`}>
                  <Download />
                </button>
              ))}
          </div>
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
                fontSize: FONT_SIZE,
                lineHeight: 1.57,
                padding: { top: 14, bottom: 14 },
                automaticLayout: true,
                scrollBeyondLastLine: false,
                placeholder: 'Write your code here',
                readOnly: !isReady,
              }}
            />
          </div>
        </section>
        <TestPanel {...tests} />
        <OutputPanel {...tests} />
      </div>
    </main>
  );
}
