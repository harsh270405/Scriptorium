import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const normalizeRoomId = (value) => value.trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);

export default function Home() {
  const navigate = useNavigate();
  const [roomName, setRoomName] = useState('');

  const openRoom = (id) => {
    const normalized = normalizeRoomId(id);
    if (normalized) navigate(`/${normalized}`);
  };

  const createRoom = () => {
    const randomPart = crypto.randomUUID?.().split('-')[0] || Math.random().toString(36).slice(2, 10);
    openRoom(`room-${randomPart}`);
  };

  return (
    <main className="landing-page">
      <nav className="brand-bar"><span className="brand-mark">&lt;/&gt;</span><span>Scriptorium</span><span className="nav-tag">live collaboration</span></nav>
      <section className="hero-panel">
        <p className="eyebrow">YOUR SHARED WORKSPACE</p>
        <h1>Write code together.<br /><span>Instantly.</span></h1>
        <p className="hero-copy">Create a private room, share its link, and build side by side with live editing and a sandboxed code runner.</p>
        <div className="hero-actions">
          <button className="button button-primary" onClick={createRoom}>Create a new room <span>→</span></button>
          <div className="room-join">
            <input value={roomName} onChange={(event) => setRoomName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && openRoom(roomName)} placeholder="Enter a room name" aria-label="Room name" />
            <button className="button button-secondary" onClick={() => openRoom(roomName)} disabled={!normalizeRoomId(roomName)}>Join room</button>
          </div>
        </div>
        <p className="room-note">No account required. Every room is available for 24 hours.</p>
      </section>
      <section className="feature-grid">
        <article><span className="feature-icon">↯</span><h2>Synced as you type</h2><p>Changes appear in every open room tab in real time.</p></article>
        <article><span className="feature-icon">▶</span><h2>Run code safely</h2><p>Test multiple languages with standard input in isolated containers.</p></article>
        <article><span className="feature-icon">◷</span><h2>Built to be temporary</h2><p>Rooms and their collaboration history expire after 24 hours.</p></article>
      </section>
    </main>
  );
}
