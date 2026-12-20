import { io } from 'socket.io-client';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5001/api';
const socketOrigin = apiBaseUrl.replace(/\/api\/?$/, '');

const socket = io(socketOrigin, {
  autoConnect: false,
  reconnection: true,
});

export default socket;
