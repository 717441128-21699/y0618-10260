import { spawn, execSync, ChildProcess } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import type { ProgrammingLanguage, TestCase, TestCaseResult, JudgeStatus } from '../types';

export interface ExecuteOptions {
  timeLimit: number;
  memoryLimit: number;
}

export interface ExecuteResult {
  status: JudgeStatus;
  time: number;
  memory: number;
  stdout: string;
  stderr: string;
  errorMessage?: string;
}

const TEMP_DIR = path.join(os.tmpdir(), 'oj-sandbox');

if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

function makeTempDir(): string {
  const dir = path.join(TEMP_DIR, `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanupDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
}

function checkOutput(actual: string, expected: string): boolean {
  const normalize = (s: string) =>
    s
      .replace(/\r\n/g, '\n')
      .trimEnd()
      .split('\n')
      .map((l) => l.trimEnd())
      .join('\n')
      .trim();
  return normalize(actual) === normalize(expected);
}

async function executeWithLimit(
  command: string,
  args: string[],
  stdin: string,
  options: ExecuteOptions,
  cwd: string
): Promise<ExecuteResult> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let finished = false;
    let timeoutId: NodeJS.Timeout | null = null;
    const startTime = Date.now();

    try {
      const child: ChildProcess = spawn(command, args, {
        cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME || process.env.USERPROFILE,
          TEMP: process.env.TEMP,
          TMP: process.env.TMP,
        } as any,
      });

      timeoutId = setTimeout(() => {
        if (!finished) {
          finished = true;
          try {
            child.kill('SIGKILL');
          } catch {
            try {
              if (child.pid) process.kill(child.pid, 'SIGKILL');
            } catch {
              // ignore
            }
          }
          resolve({
            status: 'time_limit_exceeded',
            time: options.timeLimit,
            memory: 0,
            stdout: stdout.slice(0, 1000),
            stderr: stderr.slice(0, 1000),
            errorMessage: 'Time Limit Exceeded',
          });
        }
      }, options.timeLimit + 100);

      if (child.stdout) {
        child.stdout.on('data', (data: Buffer) => {
          stdout += data.toString();
          if (stdout.length > 100000) {
            stdout = stdout.slice(0, 100000);
          }
        });
      }

      if (child.stderr) {
        child.stderr.on('data', (data: Buffer) => {
          stderr += data.toString();
          if (stderr.length > 100000) {
            stderr = stderr.slice(0, 100000);
          }
        });
      }

      child.on('error', (err: Error) => {
        if (!finished) {
          finished = true;
          if (timeoutId) clearTimeout(timeoutId);
          resolve({
            status: 'system_error',
            time: Date.now() - startTime,
            memory: 0,
            stdout: stdout.slice(0, 1000),
            stderr: stderr.slice(0, 1000),
            errorMessage: err.message,
          });
        }
      });

      child.on('close', (code: number | null) => {
        if (!finished) {
          finished = true;
          if (timeoutId) clearTimeout(timeoutId);
          const elapsed = Date.now() - startTime;

          let status: JudgeStatus = 'accepted';
          let errorMessage: string | undefined;

          if (code !== null && code !== 0) {
            status = 'runtime_error';
            errorMessage = stderr.slice(0, 500) || `Exit code: ${code}`;
          }

          if (elapsed > options.timeLimit) {
            status = 'time_limit_exceeded';
            errorMessage = 'Time Limit Exceeded';
          }

          resolve({
            status,
            time: elapsed,
            memory: 0,
            stdout: stdout.slice(0, 10000),
            stderr: stderr.slice(0, 5000),
            errorMessage,
          });
        }
      });

      if (child.stdin) {
        child.stdin.write(stdin);
        child.stdin.end();
      }
    } catch (err: any) {
      if (timeoutId) clearTimeout(timeoutId);
      resolve({
        status: 'system_error',
        time: 0,
        memory: 0,
        stdout: '',
        stderr: '',
        errorMessage: err?.message || 'Failed to start process',
      });
    }
  });
}

async function runJavaScript(code: string, input: string, options: ExecuteOptions): Promise<ExecuteResult> {
  const dir = makeTempDir();
  const codeFile = path.join(dir, 'solution.js');
  try {
    const wrappedCode = `
const fs = require('fs');
let _input = '';
try { _input = fs.readFileSync(0, 'utf-8'); } catch(e) {}
const _lines = _input.split(/\\r?\\n/);
let _lineIdx = 0;
function readline() { return _lines[_lineIdx++] || ''; }
function print(...args) { process.stdout.write(args.join(' ') + '\\n'); }
${code}
`;
    fs.writeFileSync(codeFile, wrappedCode, 'utf-8');
    return await executeWithLimit('node', [codeFile], input, options, dir);
  } finally {
    cleanupDir(dir);
  }
}

async function runPython(code: string, input: string, options: ExecuteOptions): Promise<ExecuteResult> {
  const dir = makeTempDir();
  const codeFile = path.join(dir, 'solution.py');
  try {
    fs.writeFileSync(codeFile, code, 'utf-8');
    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    return await executeWithLimit(pythonCmd, [codeFile], input, options, dir);
  } finally {
    cleanupDir(dir);
  }
}

async function runCpp(code: string, input: string, options: ExecuteOptions): Promise<ExecuteResult> {
  const dir = makeTempDir();
  const sourceFile = path.join(dir, 'solution.cpp');
  const outputFile = path.join(dir, process.platform === 'win32' ? 'solution.exe' : 'solution');
  try {
    fs.writeFileSync(sourceFile, code, 'utf-8');

    const compileResult = await new Promise<{ success: boolean; stderr: string }>((resolve) => {
      try {
        execSync(`g++ -O2 -o "${outputFile}" "${sourceFile}" 2>&1`, {
          timeout: 10000,
          encoding: 'utf-8',
        });
        resolve({ success: true, stderr: '' });
      } catch (err: any) {
        resolve({ success: false, stderr: err?.stdout?.toString() || err?.stderr?.toString() || err?.message || 'Compilation failed' });
      }
    });

    if (!compileResult.success) {
      return {
        status: 'compile_error',
        time: 0,
        memory: 0,
        stdout: '',
        stderr: compileResult.stderr,
        errorMessage: compileResult.stderr.slice(0, 1000),
      };
    }

    return await executeWithLimit(outputFile, [], input, options, dir);
  } finally {
    cleanupDir(dir);
  }
}

async function runJava(code: string, input: string, options: ExecuteOptions): Promise<ExecuteResult> {
  const dir = makeTempDir();
  const className = 'Main';
  const sourceFile = path.join(dir, `${className}.java`);
  try {
    const modifiedCode = code.replace(/public\s+class\s+\w+/, `public class ${className}`);
    fs.writeFileSync(sourceFile, modifiedCode, 'utf-8');

    const compileResult = await new Promise<{ success: boolean; stderr: string }>((resolve) => {
      try {
        execSync(`javac "${sourceFile}" 2>&1`, {
          timeout: 10000,
          encoding: 'utf-8',
        });
        resolve({ success: true, stderr: '' });
      } catch (err: any) {
        resolve({ success: false, stderr: err?.stdout?.toString() || err?.stderr?.toString() || err?.message || 'Compilation failed' });
      }
    });

    if (!compileResult.success) {
      return {
        status: 'compile_error',
        time: 0,
        memory: 0,
        stdout: '',
        stderr: compileResult.stderr,
        errorMessage: compileResult.stderr.slice(0, 1000),
      };
    }

    return await executeWithLimit('java', [className], input, options, dir);
  } finally {
    cleanupDir(dir);
  }
}

export async function runCode(
  language: ProgrammingLanguage,
  code: string,
  input: string,
  options: ExecuteOptions
): Promise<ExecuteResult> {
  switch (language) {
    case 'javascript':
      return await runJavaScript(code, input, options);
    case 'python':
      return await runPython(code, input, options);
    case 'cpp':
      return await runCpp(code, input, options);
    case 'java':
      return await runJava(code, input, options);
    default:
      return {
        status: 'system_error',
        time: 0,
        memory: 0,
        stdout: '',
        stderr: '',
        errorMessage: `Unsupported language: ${language}`,
      };
  }
}

export async function judgeTestCases(
  language: ProgrammingLanguage,
  code: string,
  testCases: TestCase[],
  options: ExecuteOptions,
  onProgress?: (index: number, result: TestCaseResult) => void
): Promise<{
  testCaseResults: TestCaseResult[];
  finalStatus: JudgeStatus;
  totalTime: number;
  totalMemory: number;
  errorMessage?: string;
}> {
  const results: TestCaseResult[] = [];
  let finalStatus: JudgeStatus = 'accepted';
  let totalTime = 0;
  let totalMemory = 0;
  let compileError: string | undefined;

  for (let i = 0; i < testCases.length; i++) {
    const tc = testCases[i];
    let result: TestCaseResult;

    if (compileError) {
      result = {
        testCaseId: tc.id,
        status: 'compile_error',
        time: 0,
        memory: 0,
        errorMessage: compileError,
      };
    } else {
      const execResult = await runCode(language, code, tc.input, options);

      let status: JudgeStatus = execResult.status;
      if (status === 'accepted' && !checkOutput(execResult.stdout, tc.expectedOutput)) {
        status = 'wrong_answer';
      }

      result = {
        testCaseId: tc.id,
        status,
        time: execResult.time,
        memory: execResult.memory,
        actualOutput: status === 'wrong_answer' ? execResult.stdout.slice(0, 500) : undefined,
        errorMessage: execResult.errorMessage,
      };

      if (status === 'compile_error') {
        compileError = execResult.errorMessage;
      }
    }

    totalTime += result.time;
    totalMemory = Math.max(totalMemory, result.memory);

    if (finalStatus === 'accepted' && result.status !== 'accepted') {
      finalStatus = result.status;
    }

    results.push(result);

    if (onProgress) {
      onProgress(i, result);
    }

    if (finalStatus === 'compile_error') {
      for (let j = i + 1; j < testCases.length; j++) {
        const skippedTc = testCases[j];
        const skippedResult: TestCaseResult = {
          testCaseId: skippedTc.id,
          status: 'compile_error',
          time: 0,
          memory: 0,
          errorMessage: compileError,
        };
        results.push(skippedResult);
        if (onProgress) {
          onProgress(j, skippedResult);
        }
      }
      break;
    }
  }

  return {
    testCaseResults: results,
    finalStatus,
    totalTime,
    totalMemory,
    errorMessage: compileError,
  };
}
