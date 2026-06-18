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

const isWindows = process.platform === 'win32';
const TEMP_DIR = path.join(os.tmpdir(), 'oj-sandbox');

if (!fs.existsSync(TEMP_DIR)) {
  fs.mkdirSync(TEMP_DIR, { recursive: true });
}

function makeTempDir(): string {
  const dir = path.join(
    TEMP_DIR,
    `run-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
  );
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function cleanupDir(dir: string): void {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
  } catch (e) {
    // ignore cleanup errors
  }
}

function killProcessTree(pid: number): void {
  try {
    if (isWindows) {
      execSync(`taskkill /F /T /PID ${pid}`, { timeout: 5000, stdio: 'ignore' });
    } else {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        process.kill(pid, 'SIGKILL');
      }
    }
  } catch {
    // ignore kill errors
  }
}

function getProcessMemoryKB(pid: number): number {
  try {
    if (isWindows) {
      const out = execSync(
        `wmic process where ProcessId=${pid} get WorkingSetSize /value`,
        { timeout: 1000, encoding: 'utf8' }
      );
      const match = out.match(/WorkingSetSize=(\d+)/);
      if (match) {
        return Math.round(parseInt(match[1], 10) / 1024);
      }
      const taskOut = execSync(
        `tasklist /FI "PID eq ${pid}" /FO CSV /NH`,
        { timeout: 1000, encoding: 'utf8' }
      );
      const fields = taskOut.split(',');
      if (fields.length >= 5) {
        const memStr = fields[4].replace(/"/g, '').replace(/,/g, '').replace(/\s/g, '');
        const memKB = parseInt(memStr, 10);
        if (!isNaN(memKB)) return memKB;
      }
      return 0;
    } else {
      const out = execSync(`ps -o rss= -p ${pid}`, {
        timeout: 1000,
        encoding: 'utf8',
      });
      const memKB = parseInt(out.trim(), 10);
      return isNaN(memKB) ? 0 : memKB;
    }
  } catch {
    return 0;
  }
}

function getSandboxedEnv(workDir: string): NodeJS.ProcessEnv {
  const safeEnv: NodeJS.ProcessEnv = {};

  if (isWindows) {
    safeEnv.SystemRoot = process.env.SystemRoot || 'C:\\Windows';
    safeEnv.ComSpec = process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe';
    safeEnv.TEMP = workDir;
    safeEnv.TMP = workDir;
    safeEnv.Path = [
      process.env.SystemRoot ? path.join(process.env.SystemRoot, 'System32') : 'C:\\Windows\\System32',
      process.env.SystemRoot ? path.join(process.env.SystemRoot) : 'C:\\Windows',
      process.env.SystemRoot ? path.join(process.env.SystemRoot, 'System32', 'Wbem') : 'C:\\Windows\\System32\\Wbem',
      process.env.SystemRoot ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0') : 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0',
    ].join(path.delimiter);
  } else {
    safeEnv.HOME = workDir;
    safeEnv.PATH = '/usr/local/bin:/usr/bin:/bin';
    safeEnv.TMPDIR = workDir;
    safeEnv.TMP = workDir;
  }

  safeEnv.LANG = 'en_US.UTF-8';
  safeEnv.LC_ALL = 'en_US.UTF-8';

  return safeEnv;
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
    let memoryMonitorId: NodeJS.Timeout | null = null;
    let peakMemoryKB = 0;
    const startTime = Date.now();
    let child: ChildProcess | null = null;

    const finish = (result: ExecuteResult) => {
      if (finished) return;
      finished = true;

      if (timeoutId) clearTimeout(timeoutId);
      if (memoryMonitorId) clearInterval(memoryMonitorId);

      if (child && child.pid) {
        killProcessTree(child.pid);
      }

      setTimeout(() => resolve(result), 50);
    };

    try {
      child = spawn(command, args, {
        cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        env: getSandboxedEnv(cwd),
        detached: !isWindows,
        windowsHide: true,
      } as any);

      const childPid = child.pid;

      if (!isWindows && childPid) {
        try {
          process.setgid
            ? process.setgid
            : null;
        } catch {
          // ignore
        }
      }

      memoryMonitorId = setInterval(() => {
        if (childPid) {
          const memKB = getProcessMemoryKB(childPid);
          if (memKB > peakMemoryKB) {
            peakMemoryKB = memKB;
          }
          const memLimitKB = options.memoryLimit * 1024;
          if (memKB > memLimitKB && memLimitKB > 0) {
            finish({
              status: 'memory_limit_exceeded',
              time: Date.now() - startTime,
              memory: Math.round(peakMemoryKB / 1024),
              stdout: stdout.slice(0, 1000),
              stderr: stderr.slice(0, 1000),
              errorMessage: `Memory Limit Exceeded (${Math.round(peakMemoryKB / 1024)}MB / ${options.memoryLimit}MB)`,
            });
          }
        }
      }, 50);

      timeoutId = setTimeout(() => {
        finish({
          status: 'time_limit_exceeded',
          time: options.timeLimit,
          memory: Math.round(peakMemoryKB / 1024),
          stdout: stdout.slice(0, 1000),
          stderr: stderr.slice(0, 1000),
          errorMessage: `Time Limit Exceeded (${options.timeLimit}ms)`,
        });
      }, options.timeLimit + 200);

      if (child.stdout) {
        child.stdout.on('data', (data: Buffer) => {
          stdout += data.toString();
          if (stdout.length > 100000) stdout = stdout.slice(0, 100000);
        });
      }

      if (child.stderr) {
        child.stderr.on('data', (data: Buffer) => {
          stderr += data.toString();
          if (stderr.length > 100000) stderr = stderr.slice(0, 100000);
        });
      }

      child.on('error', (err: Error) => {
        finish({
          status: 'system_error',
          time: Date.now() - startTime,
          memory: Math.round(peakMemoryKB / 1024),
          stdout: stdout.slice(0, 1000),
          stderr: stderr.slice(0, 1000),
          errorMessage: err.message,
        });
      });

      child.on('close', (code: number | null) => {
        const elapsed = Date.now() - startTime;
        const finalMemMB = Math.round(peakMemoryKB / 1024);

        let status: JudgeStatus = 'accepted';
        let errorMessage: string | undefined;

        if (code !== null && code !== 0) {
          status = 'runtime_error';
          errorMessage = stderr.slice(0, 500) || `Exit code: ${code}`;
        }

        if (elapsed > options.timeLimit) {
          status = 'time_limit_exceeded';
          errorMessage = `Time Limit Exceeded (${elapsed}ms / ${options.timeLimit}ms)`;
        }

        finish({
          status,
          time: elapsed,
          memory: finalMemMB,
          stdout: stdout.slice(0, 10000),
          stderr: stderr.slice(0, 5000),
          errorMessage,
        });
      });

      if (child.stdin) {
        try {
          child.stdin.write(stdin);
        } catch {
          // ignore
        }
        try {
          child.stdin.end();
        } catch {
          // ignore
        }
      }
    } catch (err: any) {
      finish({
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
'use strict';
const __fs = require('fs');
const __path = require('path');
const __workDir = process.cwd();

let __input = '';
try { __input = __fs.readFileSync(0, 'utf-8'); } catch(e) {}
const __lines = __input.split(/\\r?\\n/);
let __lineIdx = 0;

function readline() { return __lines[__lineIdx++] || ''; }
function print(...args) { process.stdout.write(args.join(' ') + '\\n'); }

(function() {
  'use strict';
  ${code}
})();
`;
    fs.writeFileSync(codeFile, wrappedCode, 'utf-8');

    const nodeArgs = [
      '--frozen-intrinsics',
      '--no-deprecation',
      '--no-warnings',
      codeFile,
    ];

    return await executeWithLimit(process.execPath, nodeArgs, input, options, dir);
  } finally {
    cleanupDir(dir);
  }
}

async function runPython(code: string, input: string, options: ExecuteOptions): Promise<ExecuteResult> {
  const dir = makeTempDir();
  const codeFile = path.join(dir, 'solution.py');
  try {
    const safeWrapper = `
import sys
import os
import re

sys.stdin = open(0, 'r')
sys.stdout = sys.__stdout__
sys.stderr = sys.__stderr__

_BANNED_PATHS = [
    '/etc', '/root', '/home', '/opt', '/usr', '/var',
    'C:\\\\Windows', 'C:\\\\Program Files', 'C:\\\\ProgramData',
    os.path.dirname(os.path.dirname(os.getcwd())),
]

def _safe_path(p):
    p = os.path.abspath(p)
    sandbox = os.path.abspath(os.getcwd())
    if not p.startswith(sandbox):
        return False
    return True

_original_open = open
def _safe_open(file, mode='r', *args, **kwargs):
    if isinstance(file, str) and not _safe_path(file):
        raise PermissionError(f"Access denied: {file}")
    return _original_open(file, mode, *args, **kwargs)

import builtins
builtins.open = _safe_open
__builtins__['open'] = _safe_open
globals()['__builtins__'] = builtins

${code}
`;
    fs.writeFileSync(codeFile, safeWrapper, 'utf-8');

    const pythonCmd = isWindows ? 'python' : 'python3';
    const pyArgs = [
      '-B',
      '-E',
      '-S',
      '-s',
      codeFile,
    ];

    return await executeWithLimit(pythonCmd, pyArgs, input, options, dir);
  } finally {
    cleanupDir(dir);
  }
}

async function runCpp(code: string, input: string, options: ExecuteOptions): Promise<ExecuteResult> {
  const dir = makeTempDir();
  const sourceFile = path.join(dir, 'solution.cpp');
  const outputFile = path.join(dir, isWindows ? 'solution.exe' : 'solution');
  try {
    fs.writeFileSync(sourceFile, code, 'utf-8');

    let compileStderr = '';
    try {
      execSync(
        `g++ -O2 -std=c++17 -o "${outputFile}" "${sourceFile}"`,
        {
          timeout: 15000,
          encoding: 'utf-8',
          stdio: ['ignore', 'ignore', 'pipe'],
          cwd: dir,
          env: getSandboxedEnv(dir),
        }
      );
    } catch (err: any) {
      compileStderr = err?.stderr?.toString() || err?.stdout?.toString() || err?.message || 'Compilation failed';
      return {
        status: 'compile_error',
        time: 0,
        memory: 0,
        stdout: '',
        stderr: compileStderr,
        errorMessage: compileStderr.slice(0, 1500),
      };
    }

    if (!fs.existsSync(outputFile)) {
      return {
        status: 'compile_error',
        time: 0,
        memory: 0,
        stdout: '',
        stderr: 'No output binary produced',
        errorMessage: 'No output binary produced',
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
    const modifiedCode = code.replace(/public\s+class\s+\w+/m, `public class ${className}`);
    fs.writeFileSync(sourceFile, modifiedCode, 'utf-8');

    let compileStderr = '';
    try {
      execSync(`javac -J-Xmx256m "${sourceFile}"`, {
        timeout: 15000,
        encoding: 'utf-8',
        stdio: ['ignore', 'ignore', 'pipe'],
        cwd: dir,
        env: getSandboxedEnv(dir),
      });
    } catch (err: any) {
      compileStderr = err?.stderr?.toString() || err?.stdout?.toString() || err?.message || 'Compilation failed';
      return {
        status: 'compile_error',
        time: 0,
        memory: 0,
        stdout: '',
        stderr: compileStderr,
        errorMessage: compileStderr.slice(0, 1500),
      };
    }

    const classFile = path.join(dir, `${className}.class`);
    if (!fs.existsSync(classFile)) {
      return {
        status: 'compile_error',
        time: 0,
        memory: 0,
        stdout: '',
        stderr: 'No class file produced',
        errorMessage: 'No class file produced',
      };
    }

    const maxMem = Math.max(32, Math.min(options.memoryLimit, 512));
    const javaArgs = [
      `-Xmx${maxMem}m`,
      `-Xms16m`,
      '-XX:+DisableAttachMechanism',
      '-Djava.security.manager',
      className,
    ];

    return await executeWithLimit('java', javaArgs, input, options, dir);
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
  let peakMemory = 0;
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

      totalTime += result.time;
      if (result.memory > peakMemory) peakMemory = result.memory;
    }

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
    totalMemory: peakMemory,
    errorMessage: compileError,
  };
}
