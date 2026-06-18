import express from 'express';
import { getAllProblems, getProblemById } from '../database';

const router = express.Router();

router.get('/', (_req, res) => {
  try {
    const problems = getAllProblems();
    const simplified = problems.map((p) => ({
      id: p.id,
      title: p.title,
      timeLimit: p.timeLimit,
      memoryLimit: p.memoryLimit,
      testCaseCount: p.testCases.length,
      createdAt: p.createdAt,
    }));
    res.json(simplified);
  } catch (err) {
    console.error('Get problems error:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/:id', (req, res) => {
  try {
    const problem = getProblemById(req.params.id);
    if (!problem) {
      return res.status(404).json({ error: '题目不存在' });
    }
    const { testCases, ...rest } = problem;
    const problemWithoutAnswers = {
      ...rest,
      testCaseCount: testCases.length,
    };
    res.json(problemWithoutAnswers);
  } catch (err) {
    console.error('Get problem error:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/:id/detail', (req, res) => {
  try {
    const problem = getProblemById(req.params.id);
    if (!problem) {
      return res.status(404).json({ error: '题目不存在' });
    }
    res.json(problem);
  } catch (err) {
    console.error('Get problem detail error:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

export default router;
