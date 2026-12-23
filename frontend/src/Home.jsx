import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toRoomId } from './roomNames';

export default function Home() {
  const navigate = useNavigate();
  const [roomName, setRoomName] = useState('');

  const openRoom = (id) => {
    const target = toRoomId(id);
    if (target) navigate(`/${target}`);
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
        <p className="hero-copy">Create a room, share its link, and solve problems side by side with live editing and a sandboxed code runner.</p>
        <div className="hero-actions">
          <button className="button button-primary" onClick={createRoom}>Create a new room <span>→</span></button>
          <div className="room-join">
            <input value={roomName} onChange={(event) => setRoomName(event.target.value)} onKeyDown={(event) => event.key === 'Enter' && openRoom(roomName)} placeholder="your-custom-url" aria-label="Custom room URL" />
            <button className="button button-secondary" onClick={() => openRoom(roomName)} disabled={!toRoomId(roomName)}>Create or join</button>
          </div>
        </div>
        <p className="room-note">No account required. Rooms last until 24 hours after the last edit.</p>
      </section>
      <section className="feature-grid">
        <article><span className="feature-icon">↯</span><h2>Synced as you type</h2><p>Changes appear in every open room tab in real time.</p></article>
        <article><span className="feature-icon">▶</span><h2>Run code safely</h2><p>Test multiple languages with standard input in isolated containers.</p></article>
        <article><span className="feature-icon">◷</span><h2>Built to be temporary</h2><p>Rooms disappear 24 hours after the last edit. Fork one to try another approach.</p></article>
      </section>
    </main>
  );
}
