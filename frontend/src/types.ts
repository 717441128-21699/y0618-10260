export type ProgrammingLanguage = 'javascript' | 'python' | 'cpp' | 'java';

export type JudgeStatus =
  | 'pending'
  | 'judging'
  | 'accepted'
  | 'wrong_answer'
  | 'time_limit_exceeded'
  | 'memory_limit_exceeded'
  | 'runtime_error'
  | 'compile_error'
  | 'system_error';

export interface TestCaseResult {
  testCaseId: string;
  status: JudgeStatus;
  time: number;
  memory: number;
  actualOutput?: string;
  errorMessage?: string;
}

export interface Submission {
  id: string;
  userId: string;
  username: string;
  problemId: string;
  language: ProgrammingLanguage;
  code: string;
  status: JudgeStatus;
  totalTime: number;
  totalMemory: number;
  testCaseResults: TestCaseResult[];
  createdAt: number;
  errorMessage?: string;
}

export interface Problem {
  id: string;
  title: string;
  description: string;
  timeLimit: number;
  memoryLimit: number;
  testCaseCount: number;
  createdAt: number;
}

export interface User {
  id: string;
  username: string;
  createdAt?: number;
}

export interface LeaderboardEntry {
  userId: string;
  username: string;
  solvedCount: number;
  totalTime: number;
  totalMemory: number;
  submissions: { problemId: string; time: number; memory: number }[];
}

export interface JudgeProgressMessage {
  type: 'started' | 'test_case' | 'completed';
  submissionId: string;
  currentTestCase?: number;
  totalTestCases?: number;
  result?: TestCaseResult;
  finalResult?: {
    status: JudgeStatus;
    totalTime: number;
    totalMemory: number;
    testCaseResults: TestCaseResult[];
    errorMessage?: string;
  };
}

export interface SubmissionListItem {
  id: string;
  problemId: string;
  language: ProgrammingLanguage;
  status: JudgeStatus;
  totalTime: number;
  totalMemory: number;
  createdAt: number;
}

export const STATUS_TEXT: Record<JudgeStatus, string> = {
  pending: '等待评测',
  judging: '评测中',
  accepted: '通过',
  wrong_answer: '答案错误',
  time_limit_exceeded: '超时',
  memory_limit_exceeded: '内存超限',
  runtime_error: '运行错误',
  compile_error: '编译错误',
  system_error: '系统错误',
};

export const STATUS_COLOR: Record<JudgeStatus, string> = {
  pending: '#9ca3af',
  judging: '#3b82f6',
  accepted: '#22c55e',
  wrong_answer: '#ef4444',
  time_limit_exceeded: '#f59e0b',
  memory_limit_exceeded: '#f59e0b',
  runtime_error: '#ef4444',
  compile_error: '#a855f7',
  system_error: '#6b7280',
};

export const LANGUAGE_TEXT: Record<ProgrammingLanguage, string> = {
  javascript: 'JavaScript',
  python: 'Python',
  cpp: 'C++',
  java: 'Java',
};
