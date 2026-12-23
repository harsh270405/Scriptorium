const FORK_ID = /^[A-Za-z0-9_-]{1,64}(_\([1-9]\d{0,3}\))+$/;

// Turn what someone typed or pasted (a name or a whole link) into a room URL.
export const toRoomId = (value) => {
  let text = value.trim();
  try { text = decodeURIComponent(text); } catch { /* Not an encoded link. */ }
  const id = text.split('/').filter(Boolean).pop() || '';
  if (FORK_ID.test(id)) return id;
  return id.replace(/\s+/g, '-').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
};

// Chat apps often drop a closing parenthesis from the end of a link.
export const shareLink = (roomId) => (
  `${window.location.origin}/${roomId.replaceAll('(', '%28').replaceAll(')', '%29')}`
);
