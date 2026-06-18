import initSqlJs, { Database } from 'sql.js';
import path from 'path';
import fs from 'fs';
import type { Problem, Submission, User, JudgeStatus, ProgrammingLanguage } from '../types';

let db: Database | null = null;
let dbPath: string = '';

export async function initDb(): Promise<Database> {
  if (!db) {
    const SQL = await initSqlJs();
    const dataDir = path.join(__dirname, '..', 'data');
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    dbPath = path.join(dataDir, 'oj.db');

    let fileBuffer: Buffer | undefined;
    if (fs.existsSync(dbPath)) {
      fileBuffer = fs.readFileSync(dbPath);
      db = new SQL.Database(fileBuffer);
    } else {
      db = new SQL.Database();
    }
    initTables(db);
    saveDb();
  }
  return db;
}

function saveDb(): void {
  if (db && dbPath) {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(dbPath, buffer);
  }
}

function initTables(database: Database) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS problems (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      time_limit INTEGER NOT NULL,
      memory_limit INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS test_cases (
      id TEXT PRIMARY KEY,
      problem_id TEXT NOT NULL,
      input TEXT NOT NULL,
      expected_output TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS submissions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      username TEXT NOT NULL,
      problem_id TEXT NOT NULL,
      language TEXT NOT NULL,
      code TEXT NOT NULL,
      status TEXT NOT NULL,
      total_time INTEGER NOT NULL DEFAULT 0,
      total_memory INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS test_case_results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id TEXT NOT NULL,
      test_case_id TEXT NOT NULL,
      status TEXT NOT NULL,
      time INTEGER NOT NULL DEFAULT 0,
      memory INTEGER NOT NULL DEFAULT 0,
      actual_output TEXT,
      error_message TEXT
    );
  `);
  saveDb();
}

function query(sql: string, params: any[] = []): any[] {
  if (!db) throw new Error('Database not initialized');
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const results: any[] = [];
  while (stmt.step()) {
    results.push(stmt.getAsObject());
  }
  stmt.free();
  return results;
}

function run(sql: string, params: any[] = []): void {
  if (!db) throw new Error('Database not initialized');
  const stmt = db.prepare(sql);
  stmt.bind(params);
  stmt.step();
  stmt.free();
  saveDb();
}

export function createUser(id: string, username: string): User {
  const now = Date.now();
  run('INSERT INTO users (id, username, created_at) VALUES (?, ?, ?)', [id, username, now]);
  return { id, username, createdAt: now };
}

export function getUserById(id: string): User | null {
  const rows = query('SELECT * FROM users WHERE id = ?', [id]);
  if (rows.length === 0) return null;
  const row = rows[0];
  return { id: row.id, username: row.username, createdAt: row.created_at };
}

export function getUserByUsername(username: string): User | null {
  const rows = query('SELECT * FROM users WHERE username = ?', [username]);
  if (rows.length === 0) return null;
  const row = rows[0];
  return { id: row.id, username: row.username, createdAt: row.created_at };
}

export function createProblem(problem: Problem): Problem {
  run('INSERT INTO problems (id, title, description, time_limit, memory_limit, created_at) VALUES (?, ?, ?, ?, ?, ?)', [
    problem.id,
    problem.title,
    problem.description,
    problem.timeLimit,
    problem.memoryLimit,
    problem.createdAt,
  ]);
  for (const tc of problem.testCases) {
    run('INSERT INTO test_cases (id, problem_id, input, expected_output) VALUES (?, ?, ?, ?)', [
      tc.id,
      problem.id,
      tc.input,
      tc.expectedOutput,
    ]);
  }
  return problem;
}

export function getProblemById(id: string): Problem | null {
  const rows = query('SELECT * FROM problems WHERE id = ?', [id]);
  if (rows.length === 0) return null;
  const row = rows[0];

  const testCases = query('SELECT * FROM test_cases WHERE problem_id = ?', [id]);

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    timeLimit: row.time_limit,
    memoryLimit: row.memory_limit,
    createdAt: row.created_at,
    testCases: testCases.map((tc: any) => ({
      id: tc.id,
      input: tc.input,
      expectedOutput: tc.expected_output,
    })),
  };
}

export function getAllProblems(): Problem[] {
  const rows = query('SELECT * FROM problems ORDER BY created_at DESC');
  return rows.map((row: any) => {
    const testCases = query('SELECT * FROM test_cases WHERE problem_id = ?', [row.id]);
    return {
      id: row.id,
      title: row.title,
      description: row.description,
      timeLimit: row.time_limit,
      memoryLimit: row.memory_limit,
      createdAt: row.created_at,
      testCases: testCases.map((tc: any) => ({
        id: tc.id,
        input: tc.input,
        expectedOutput: tc.expected_output,
      })),
    };
  });
}

export function createSubmission(submission: Submission): Submission {
  run(
    `INSERT INTO submissions (id, user_id, username, problem_id, language, code, status,
     total_time, total_memory, error_message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      submission.id,
      submission.userId,
      submission.username,
      submission.problemId,
      submission.language,
      submission.code,
      submission.status,
      submission.totalTime,
      submission.totalMemory,
      submission.errorMessage || null,
      submission.createdAt,
    ]
  );
  for (const result of submission.testCaseResults) {
    run(
      `INSERT INTO test_case_results (submission_id, test_case_id, status, time, memory, actual_output, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        submission.id,
        result.testCaseId,
        result.status,
        result.time,
        result.memory,
        result.actualOutput || null,
        result.errorMessage || null,
      ]
    );
  }
  return submission;
}

export function updateSubmissionResult(submissionId: string, finalResult: {
  status: JudgeStatus;
  totalTime: number;
  totalMemory: number;
  testCaseResults: { testCaseId: string; status: JudgeStatus; time: number; memory: number; actualOutput?: string; errorMessage?: string }[];
  errorMessage?: string;
}): void {
  run(
    'UPDATE submissions SET status = ?, total_time = ?, total_memory = ?, error_message = ? WHERE id = ?',
    [
      finalResult.status,
      finalResult.totalTime,
      finalResult.totalMemory,
      finalResult.errorMessage || null,
      submissionId,
    ]
  );
  run('DELETE FROM test_case_results WHERE submission_id = ?', [submissionId]);
  for (const result of finalResult.testCaseResults) {
    run(
      `INSERT INTO test_case_results (submission_id, test_case_id, status, time, memory, actual_output, error_message)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        submissionId,
        result.testCaseId,
        result.status,
        result.time,
        result.memory,
        result.actualOutput || null,
        result.errorMessage || null,
      ]
    );
  }
}

function mapSubmission(row: any): Submission {
  const results = query('SELECT * FROM test_case_results WHERE submission_id = ?', [row.id]);
  return {
    id: row.id,
    userId: row.user_id,
    username: row.username,
    problemId: row.problem_id,
    language: row.language as ProgrammingLanguage,
    code: row.code,
    status: row.status as JudgeStatus,
    totalTime: row.total_time,
    totalMemory: row.total_memory,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    testCaseResults: results.map((r: any) => ({
      testCaseId: r.test_case_id,
      status: r.status as JudgeStatus,
      time: r.time,
      memory: r.memory,
      actualOutput: r.actual_output,
      errorMessage: r.error_message,
    })),
  };
}

export function getSubmissionById(id: string): Submission | null {
  const rows = query('SELECT * FROM submissions WHERE id = ?', [id]);
  if (rows.length === 0) return null;
  return mapSubmission(rows[0]);
}

export function getSubmissionsByUser(userId: string): Submission[] {
  const rows = query('SELECT * FROM submissions WHERE user_id = ? ORDER BY created_at DESC', [userId]);
  return rows.map(mapSubmission);
}

export function getSubmissionsByProblem(problemId: string): Submission[] {
  const rows = query('SELECT * FROM submissions WHERE problem_id = ? ORDER BY created_at DESC', [problemId]);
  return rows.map(mapSubmission);
}

export interface LeaderboardEntry {
  userId: string;
  username: string;
  solvedCount: number;
  totalTime: number;
  totalMemory: number;
  submissions: { problemId: string; time: number; memory: number }[];
}

export function getLeaderboard(): LeaderboardEntry[] {
  const rows = query(
    `SELECT s.user_id, s.username, s.problem_id, s.total_time, s.total_memory
     FROM submissions s
     INNER JOIN (
       SELECT sub.user_id, sub.problem_id, MIN(sub.created_at) as earliest_time
       FROM submissions sub
       INNER JOIN (
         SELECT user_id, problem_id, MIN(total_time) as best_time
         FROM submissions
         WHERE status = 'accepted'
         GROUP BY user_id, problem_id
       ) best_times 
         ON sub.user_id = best_times.user_id 
        AND sub.problem_id = best_times.problem_id 
        AND sub.total_time = best_times.best_time
       WHERE sub.status = 'accepted'
       GROUP BY sub.user_id, sub.problem_id
     ) unique_best 
       ON s.user_id = unique_best.user_id 
      AND s.problem_id = unique_best.problem_id 
      AND s.created_at = unique_best.earliest_time
     WHERE s.status = 'accepted'
     ORDER BY s.user_id, s.problem_id`
  );

  const userMap = new Map<string, LeaderboardEntry>();
  for (const row of rows as any[]) {
    if (!userMap.has(row.user_id)) {
      userMap.set(row.user_id, {
        userId: row.user_id,
        username: row.username,
        solvedCount: 0,
        totalTime: 0,
        totalMemory: 0,
        submissions: [],
      });
    }
    const entry = userMap.get(row.user_id)!;
    entry.solvedCount++;
    entry.totalTime += row.total_time;
    entry.totalMemory += row.total_memory;
    entry.submissions.push({ problemId: row.problem_id, time: row.total_time, memory: row.total_memory });
  }

  return Array.from(userMap.values()).sort((a, b) => {
    if (b.solvedCount !== a.solvedCount) return b.solvedCount - a.solvedCount;
    return a.totalTime - b.totalTime;
  });
}

export function getDb(): Database {
  if (!db) {
    throw new Error('Database not initialized. Call initDb() first.');
  }
  return db;
}
