import { useState, useSyncExternalStore } from 'react';
import { COLOURS, DEFAULT_NAME, NAME_LENGTH } from './presence';

const MAX_SHOWN = 4; // Not counting you. More would leave no space for the room's name.

const initials = (name) => {
  const words = name.split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  // A name can also be nothing but emoji.
  return words.slice(0, 2).map((word) => [...word][0]).join('').toUpperCase() || [...name][0];
};

/** Everyone's initials, and the colours of their cursors. Shown once you are not alone. */
export default function People({ presence }) {
  const people = useSyncExternalStore(presence.subscribe, () => presence.people);
  const [isRenaming, setIsRenaming] = useState(false);
  if (people.length < 2) return null;

  const [you, ...others] = people;
  const rename = (event) => {
    presence.rename(event.target.value);
    setIsRenaming(false);
  };
  const onKeyDown = (event) => {
    if (event.key === 'Escape') event.target.value = you.name;
    if (event.key === 'Escape' || event.key === 'Enter') event.target.blur();
  };

  return (
    <>
      <ul className="people" aria-label="People in this room">
        <li>
          {isRenaming ? (
            <input
              aria-label="Your name"
              placeholder="Your name"
              defaultValue={you.name === DEFAULT_NAME ? '' : you.name}
              maxLength={NAME_LENGTH}
              autoComplete="off"
              spellCheck="false"
              autoFocus
              onFocus={(event) => event.target.select()}
              onBlur={rename}
              onKeyDown={onKeyDown}
            />
          ) : (
            <button
              type="button"
              className="person"
              style={{ '--person': COLOURS[you.colour] }}
              onClick={() => setIsRenaming(true)}
              aria-label={`${you.name} (you). Change your name`}
              title={`${you.name} (you). Click to change your name.`}
            >
              {initials(you.name)}
            </button>
          )}
        </li>
        {others.slice(0, MAX_SHOWN).map(({ id, name, colour }) => (
          <li key={id} className="person" style={{ '--person': COLOURS[colour] }} title={name}>
            <span aria-hidden="true">{initials(name)}</span>
            <span className="visually-hidden">{name}</span>
          </li>
        ))}
        {others.length > MAX_SHOWN && <li>+{others.length - MAX_SHOWN}</li>}
      </ul>
      {/* y-monaco gives each cursor a class with its id. Quoted like this, a name is always one CSS string. */}
      <style>
        {others.map(({ id, name, colour }) => `
          .yRemoteSelection-${id}, .yRemoteSelectionHead-${id} { --person: ${COLOURS[colour]}; --name: ${JSON.stringify(name)}; }
        `).join('')}
      </style>
    </>
  );
}
