import { Server as HTTPServer } from 'http';
import { Server, Socket } from 'socket.io';
import type { JudgeProgressMessage } from '../types';
import { addProgressListener, removeProgressListener } from '../queue';

let io: Server | null = null;

export function initWebSocket(httpServer: HTTPServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST'],
    },
  });

  io.on('connection', (socket: Socket) => {
    console.log(`[WS] 客户端连接: ${socket.id}`);

    socket.on('subscribe', (submissionId: string) => {
      console.log(`[WS] 客户端订阅提交: ${submissionId}`);
      socket.join(`submission:${submissionId}`);

      const listener = (message: JudgeProgressMessage) => {
        socket.emit('judge_progress', message);
      };
      addProgressListener(submissionId, listener);

      (socket as any)._listeners = (socket as any)._listeners || new Map();
      (socket as any)._listeners.set(submissionId, listener);
    });

    socket.on('unsubscribe', (submissionId: string) => {
      console.log(`[WS] 客户端取消订阅: ${submissionId}`);
      socket.leave(`submission:${submissionId}`);

      const listener = (socket as any)._listeners?.get(submissionId);
      if (listener) {
        removeProgressListener(submissionId, listener);
        (socket as any)._listeners.delete(submissionId);
      }
    });

    socket.on('disconnect', () => {
      console.log(`[WS] 客户端断开: ${socket.id}`);
      const listeners = (socket as any)._listeners;
      if (listeners) {
        for (const [submissionId, listener] of listeners) {
          removeProgressListener(submissionId, listener);
        }
      }
    });
  });

  return io;
}

export function broadcastProgress(message: JudgeProgressMessage): void {
  if (io) {
    io.to(`submission:${message.submissionId}`).emit('judge_progress', message);
  }
}

export { io };
