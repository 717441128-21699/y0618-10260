import { io, Socket } from 'socket.io-client';
import type { JudgeProgressMessage } from '../types';

let socket: Socket | null = null;

export function getSocket(): Socket {
  if (!socket) {
    socket = io({
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 5,
      reconnectionDelay: 1000,
    });
    socket.on('connect', () => {
      console.log('[WS] 已连接');
    });
    socket.on('disconnect', () => {
      console.log('[WS] 已断开');
    });
  }
  return socket;
}

export function subscribeSubmission(
  submissionId: string,
  onProgress: (message: JudgeProgressMessage) => void
): () => void {
  const ws = getSocket();
  ws.emit('subscribe', submissionId);

  const handler = (message: JudgeProgressMessage) => {
    if (message.submissionId === submissionId) {
      onProgress(message);
    }
  };
  ws.on('judge_progress', handler);

  return () => {
    ws.off('judge_progress', handler);
    ws.emit('unsubscribe', submissionId);
  };
}

export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
