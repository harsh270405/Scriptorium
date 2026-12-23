import * as Y from 'yjs';
import { load, save } from './storage';

// Easy to tell apart from each other, from the amber of your own cursor and
// from the red of errors.
export const COLOURS = ['#6fb3d6', '#8fc27d', '#c29be6', '#e48fb5', '#5fc4b1', '#97a4f3', '#c9c56b'];
export const NAME_LENGTH = 24;
export const DEFAULT_NAME = 'Guest';

const cleanName = (name) => (
  (typeof name === 'string' && name.trim().slice(0, NAME_LENGTH)) || DEFAULT_NAME
);

/**
 * The name, colour and cursor of everyone in a room, starting with you.
 *
 * y-monaco draws the cursors. It expects Yjs's "awareness", so this has the same
 * methods, but none of its timers: the server keeps messages in order and says
 * when someone leaves.
 */
export class Presence {
  #listeners = new Set();
  #states = new Map();
  people = [];

  constructor(doc) {
    this.doc = doc;
    this.id = doc.clientID;
    this.#set(this.id, { name: cleanName(load('name')), colour: this.id % COLOURS.length });
  }

  #set(id, state) {
    if (state) this.#states.set(id, state);
    else this.#states.delete(id);
    const people = [...this.#states].map(([key, { name, colour }]) => ({ id: key, name, colour }));
    // Stays the same array while only cursors move, so the header isn't redrawn.
    if (JSON.stringify(people) !== JSON.stringify(this.people)) this.people = people;
    this.#listeners.forEach((listener) => listener(id));
  }

  // The four that y-monaco uses.
  getStates() { return this.#states; }
  setLocalStateField(field, value) { this.#set(this.id, { ...this.#states.get(this.id), [field]: value }); }
  on(_, listener) { this.#listeners.add(listener); }
  off(_, listener) { this.#listeners.delete(listener); }

  subscribe = (listener) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  rename(name) {
    save('name', cleanName(name));
    this.setLocalStateField('name', cleanName(name));
  }

  /** What the others are told about you. */
  describe() { return JSON.stringify(this.#states.get(this.id)); }

  /** A cursor is two places in the document. y-monaco fails on anything else. */
  #cleanSelection(selection) {
    try {
      const { anchor, head } = selection;
      [anchor, head].forEach((place) => Y.createAbsolutePositionFromRelativePosition(place, this.doc));
      return { anchor, head };
    } catch {
      return null;
    }
  }

  /** Takes in what another person's browser sent, which could be anything. */
  receive(id, description) {
    let state;
    try { state = JSON.parse(description); } catch { return; }
    const colour = Number.isInteger(state?.colour) && COLOURS[state.colour] ? state.colour : 0;
    this.#set(id, {
      name: cleanName(state?.name), colour, selection: this.#cleanSelection(state?.selection),
    });

    // If two people have the same colour, the one with the higher id changes.
    if (id < this.id && colour === this.#states.get(this.id).colour) {
      const free = COLOURS.findIndex((_, index) => this.people.every((person) => person.colour !== index));
      if (free >= 0) this.setLocalStateField('colour', free);
    }
  }

  remove(id) { this.#set(id, null); }

  removeOthers() {
    this.people.forEach(({ id }) => { if (id !== this.id) this.remove(id); });
  }
}
