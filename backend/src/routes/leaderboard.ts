import express from 'express';
import { getLeaderboard } from '../database';

const router = express.Router();

router.get('/', (_req, res) => {
  try {
    const leaderboard = getLeaderboard();
    res.json(leaderboard);
  } catch (err) {
    console.error('Get leaderboard error:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

export default router;
