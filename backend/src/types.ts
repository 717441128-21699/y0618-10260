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

export interface TestCase {
  id: string;
  input: string;
  expectedOutput: string;
}

export interface Problem {
  id: string;
  title: string;
  description: string;
  timeLimit: number;
  memoryLimit: number;
  testCases: TestCase[];
  createdAt: number;
}

export interface User {
  id: string;
  username: string;
  createdAt: number;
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

export interface TestCaseResult {
  testCaseId: string;
  status: JudgeStatus;
  time: number;
  memory: number;
  actualOutput?: string;
  errorMessage?: string;
}

export interface JudgeTask {
  submissionId: string;
  userId: string;
  problemId: string;
  language: ProgrammingLanguage;
  code: string;
  timeLimit: number;
  memoryLimit: number;
  testCases: TestCase[];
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
