// By default everything is served from the page's own address, and Vite proxies
// it to the two services (see vite.config.js).
const { origin } = window.location;

export const collaborationSocket = import.meta.env.VITE_COLLABORATION_SOCKET
  || origin.replace(/^http/, 'ws');
export const executionApi = import.meta.env.VITE_EXECUTION_API
  || `${origin}/api/execution`;
