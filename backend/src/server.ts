import express from 'express';
import http from 'http';
import cors from 'cors';
import { initDb } from './database';
import { initWebSocket } from './websocket';
import usersRouter from './routes/users';
import problemsRouter from './routes/problems';
import submissionsRouter from './routes/submissions';
import leaderboardRouter from './routes/leaderboard';

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3001;

app.use(cors({ origin: '*' }));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.use('/api/users', usersRouter);
app.use('/api/problems', problemsRouter);
app.use('/api/submissions', submissionsRouter);
app.use('/api/leaderboard', leaderboardRouter);

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: Date.now() });
});

async function start() {
  await initDb();
  initWebSocket(server);

  server.listen(PORT, () => {
    console.log(`🚀 在线评测平台后端服务已启动`);
    console.log(`   端口: ${PORT}`);
    console.log(`   API: http://localhost:${PORT}/api`);
    console.log(`   WebSocket: ws://localhost:${PORT}`);
  });
}

start().catch(console.error);

export default app;
