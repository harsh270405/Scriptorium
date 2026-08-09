const hostname = window.location.hostname || 'localhost';
const pageProtocol = window.location.protocol === 'https:' ? 'https' : 'http';
const socketProtocol = pageProtocol === 'https' ? 'wss' : 'ws';

export const collaborationApi = import.meta.env.VITE_COLLABORATION_API
  || `${pageProtocol}://${hostname}:8000`;
export const collaborationSocket = import.meta.env.VITE_COLLABORATION_SOCKET
  || `${socketProtocol}://${hostname}:8000`;
export const executionApi = import.meta.env.VITE_EXECUTION_API
  || `${pageProtocol}://${hostname}:8001`;
