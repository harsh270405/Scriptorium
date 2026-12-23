// Everything is served from the page's own address, and Vite passes it on to the
// two services (see vite.config.js).
const { origin } = window.location;

export const collaborationSocket = origin.replace(/^http/, 'ws');
export const roomsApi = `${origin}/api/rooms`;
export const executionApi = `${origin}/api/execution`;
