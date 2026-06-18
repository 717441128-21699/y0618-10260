import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { createUser, getUserById, getUserByUsername } from '../database';

const router = express.Router();

router.post('/login', (req, res) => {
  try {
    const { username } = req.body;
    if (!username || typeof username !== 'string') {
      return res.status(400).json({ error: '请输入用户名' });
    }

    const trimmedName = username.trim();
    if (trimmedName.length < 2 || trimmedName.length > 20) {
      return res.status(400).json({ error: '用户名长度需在2-20个字符之间' });
    }

    let user = getUserByUsername(trimmedName);
    if (!user) {
      user = createUser(uuidv4(), trimmedName);
    }

    res.json({
      id: user.id,
      username: user.username,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/:id', (req, res) => {
  try {
    const user = getUserById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: '用户不存在' });
    }
    res.json({
      id: user.id,
      username: user.username,
      createdAt: user.createdAt,
    });
  } catch (err) {
    console.error('Get user error:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

export default router;
