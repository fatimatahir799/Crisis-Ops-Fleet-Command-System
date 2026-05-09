import { io } from 'socket.io-client'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3001'

const socket = io(BACKEND_URL, {
  autoConnect: true,
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionAttempts: Infinity,
  transports: ['websocket', 'polling'],
})

socket.on('connect', () => console.log('[Socket] connected:', socket.id))
socket.on('disconnect', (reason) => console.log('[Socket] disconnected:', reason))
socket.on('connect_error', (err) => console.error('[Socket] error:', err.message))

export default socket