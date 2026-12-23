import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import heroDesk from './assets/hero-desk.webp';
import HeroDemo from './HeroDemo';
import LampDust from './LampDust';
import { ArrowRight, Logo } from './icons';
import { LANGUAGES } from './languages';
import { toRoomId } from './roomNames';

export default function Home() {
  const navigate = useNavigate();
  const [customUrl, setCustomUrl] = useState('');
  const customId = toRoomId(customUrl);

  const createRoom = () => {
    const randomPart = crypto.randomUUID?.().split('-')[0] || Math.random().toString(36).slice(2, 10);
    navigate(`/room-${randomPart}`);
  };

  const openCustomUrl = (event) => {
    event.preventDefault();
    if (customId) navigate(`/${customId}`);
  };

  return (
    <main className="landing">
      <section className="hero">
        <div className="hero-photo" aria-hidden="true">
          <img src={heroDesk} alt="" width="2200" height="1361" fetchPriority="high" />
          <div className="hero-glow" />
          <LampDust />
        </div>
        <div className="hero-shade" aria-hidden="true" />
        <header className="hero-nav"><Logo /></header>
        <div className="hero-middle">
          <p className="hero-intro">
            Open a room, send the link, and work the problem out together. Everyone types in the same file, and anyone can run it.
          </p>
          <HeroDemo />
        </div>
        <h1>Code side by side</h1>
      </section>

      <section className="start" aria-label="Open a room">
        <div className="panel start-new">
          <div>
            <h2>Start a new room</h2>
            <p>You get a link to share. No account needed.</p>
          </div>
          <button type="button" className="button button-accent" onClick={createRoom}>Create a room <ArrowRight /></button>
        </div>
        <form className="panel start-custom" onSubmit={openCustomUrl}>
          <label htmlFor="custom-url">Or choose the URL</label>
          <div className="url-field">
            <span aria-hidden="true">{window.location.host}/</span>
            <input
              id="custom-url"
              value={customUrl}
              onChange={(event) => setCustomUrl(event.target.value)}
              placeholder="friday-contest"
              aria-describedby="custom-url-help"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck="false"
            />
            <button type="submit" className="button" disabled={!customId}>Open</button>
          </div>
          <p id="custom-url-help">
            {customId && customId !== customUrl.trim()
              ? <>Opens <strong>/{customId}</strong></>
              : 'If that room already exists, you join it.'}
          </p>
        </form>
      </section>

      <section className="details">
        <div className="details-languages">
          <h2>Write it, feed it input, run it</h2>
          <p>Programs run in a sandbox, and the result appears right next to the code. Only you see your input and output.</p>
          <ul>
            {Object.entries(LANGUAGES).map(([id, { name, version }]) => (
              <li key={id}>{name} <small>{version}</small></li>
            ))}
          </ul>
        </div>
        <div className="details-forks">
          <h2>Fork it to try another idea</h2>
          <p>A fork is a copy at its own URL, with a link back to the room it came from. You can fork a fork too.</p>
          <ul className="fork-tree" aria-label="Example of fork URLs">
            <li>
              /two-sum
              <ul>
                <li>
                  /two-sum_(1)
                  <ul><li>/two-sum_(1)_(1)</li></ul>
                </li>
                <li>/two-sum_(2)</li>
              </ul>
            </li>
          </ul>
        </div>
      </section>

      <footer className="landing-footer">
        Rooms are deleted 24 hours after their last edit, so copy anything you want to keep.
      </footer>
    </main>
  );
}
