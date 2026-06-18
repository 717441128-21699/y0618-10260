import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import {
  createSubmission,
  getSubmissionById,
  getSubmissionsByUser,
  getProblemById,
  getUserById,
} from '../database';
import { enqueueJudgeTask } from '../queue';
import type {
  Submission,
  JudgeStatus,
  ProgrammingLanguage,
  TestCaseResult,
  JudgeTask,
} from '../types';

const router = express.Router();

const SUPPORTED_LANGUAGES: ProgrammingLanguage[] = ['javascript', 'python', 'cpp', 'java'];

router.post('/', async (req, res) => {
  try {
    const { userId, problemId, language, code } = req.body;

    if (!userId || !problemId || !language || !code) {
      return res.status(400).json({ error: '缺少必要参数' });
    }

    if (!SUPPORTED_LANGUAGES.includes(language as ProgrammingLanguage)) {
      return res.status(400).json({ error: '不支持的编程语言' });
    }

    const user = getUserById(userId);
    if (!user) {
      return res.status(404).json({ error: '用户不存在' });
    }

    const problem = getProblemById(problemId);
    if (!problem) {
      return res.status(404).json({ error: '题目不存在' });
    }

    if (typeof code !== 'string' || code.trim().length === 0) {
      return res.status(400).json({ error: '代码不能为空' });
    }

    if (code.length > 50000) {
      return res.status(400).json({ error: '代码过长' });
    }

    const initialTestCases: TestCaseResult[] = problem.testCases.map((tc) => ({
      testCaseId: tc.id,
      status: 'pending' as JudgeStatus,
      time: 0,
      memory: 0,
    }));

    const submissionId = uuidv4();
    const submission: Submission = {
      id: submissionId,
      userId,
      username: user.username,
      problemId,
      language: language as ProgrammingLanguage,
      code,
      status: 'pending',
      totalTime: 0,
      totalMemory: 0,
      testCaseResults: initialTestCases,
      createdAt: Date.now(),
    };

    createSubmission(submission);

    const judgeTask: JudgeTask = {
      submissionId,
      userId,
      problemId,
      language: language as ProgrammingLanguage,
      code,
      timeLimit: problem.timeLimit,
      memoryLimit: problem.memoryLimit,
      testCases: problem.testCases,
    };

    await enqueueJudgeTask(judgeTask);

    res.status(201).json({
      id: submissionId,
      status: 'pending',
      createdAt: submission.createdAt,
    });
  } catch (err) {
    console.error('Create submission error:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/:id', (req, res) => {
  try {
    const submission = getSubmissionById(req.params.id);
    if (!submission) {
      return res.status(404).json({ error: '提交不存在' });
    }
    res.json(submission);
  } catch (err) {
    console.error('Get submission error:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

router.get('/user/:userId', (req, res) => {
  try {
    const submissions = getSubmissionsByUser(req.params.userId);
    const simplified = submissions.map((s) => ({
      id: s.id,
      problemId: s.problemId,
      language: s.language,
      status: s.status,
      totalTime: s.totalTime,
      totalMemory: s.totalMemory,
      createdAt: s.createdAt,
    }));
    res.json(simplified);
  } catch (err) {
    console.error('Get user submissions error:', err);
    res.status(500).json({ error: '服务器内部错误' });
  }
});

export default router;
