const ROOM_ID = /^[A-Za-z0-9_-]{1,64}(\/[1-9]\d{0,3})*$/;

// A link with or without "https://", or a path. The group is the path, without
// anything a chat app added after it, such as "?fbclid=...".
const LINK = /^(?:https?:\/\/[^/?#]*|[^/?#\s]*[.:][^/?#\s]*(?=\/)|(?=\/))([^?#]*)/i;

/** Turn what someone typed or pasted (a name or a whole link) into a room URL. */
export const toRoomId = (value) => {
  let text = value.trim();
  const link = text.match(LINK);
  if (link) {
    [, text] = link;
    try { text = decodeURIComponent(text); } catch { /* Not an encoded link. */ }
  }
  text = text.replace(/^\/+|\/+$/g, '');
  if (ROOM_ID.test(text)) return text;
  return text.replace(/[\s/]+/g, '-').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
};
