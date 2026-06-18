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

const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');
const BLACKLIST_ROOTS = (() => {
  const roots: string[] = [];
  roots.push(path.normalize(PROJECT_ROOT).toLowerCase());
  roots.push(path.normalize(process.cwd()).toLowerCase());
  if (isWindows) {
    const userProfile = process.env.USERPROFILE;
    if (userProfile) roots.push(path.normalize(userProfile).toLowerCase());
  } else {
    roots.push('/etc');
    roots.push('/root');
    roots.push('/home');
    roots.push('/var');
    roots.push('/boot');
    roots.push('/proc');
    roots.push('/sys');
    roots.push('/dev');
    roots.push('/srv');
    roots.push('/opt');
  }
  return Array.from(new Set(roots));
})();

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
  }
}

function getAllDescendants(pid: number): number[] {
  const result: number[] = [];
  try {
    if (isWindows) {
      const out = execSync(
        `wmic process where (ParentProcessId=${pid}) get ProcessId /value`,
        { timeout: 1000, encoding: 'utf8' }
      );
      const regex = /ProcessId=(\d+)/g;
      let m;
      while ((m = regex.exec(out)) !== null) {
        const child = parseInt(m[1], 10);
        result.push(child);
        result.push(...getAllDescendants(child));
      }
    } else {
      const out = execSync(`ps -o pid= --ppid ${pid}`, {
        timeout: 1000,
        encoding: 'utf8',
      });
      for (const line of out.split('\n')) {
        const trimmed = line.trim();
        if (trimmed) {
          const child = parseInt(trimmed, 10);
          if (!isNaN(child)) {
            result.push(child);
            result.push(...getAllDescendants(child));
          }
        }
      }
    }
  } catch {
  }
  return result;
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

function getTotalTreeMemoryKB(rootPid: number): number {
  let total = getProcessMemoryKB(rootPid);
  for (const child of getAllDescendants(rootPid)) {
    total += getProcessMemoryKB(child);
  }
  return total;
}

function killEntireTree(rootPid: number): void {
  for (const child of getAllDescendants(rootPid)) {
    killProcessTree(child);
  }
  killProcessTree(rootPid);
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
        killEntireTree(child.pid);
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

      memoryMonitorId = setInterval(() => {
        if (childPid) {
          const memKB = getTotalTreeMemoryKB(childPid);
          if (memKB > peakMemoryKB) {
            peakMemoryKB = memKB;
          }

          const descendants = getAllDescendants(childPid);
          if (descendants.length > 2) {
            finish({
              status: 'runtime_error',
              time: Date.now() - startTime,
              memory: Math.round(peakMemoryKB / 1024),
              stdout: stdout.slice(0, 1000),
              stderr: stderr.slice(0, 1000),
              errorMessage: `Security: too many child processes (${descendants.length})`,
            });
            return;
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
        }
        try {
          child.stdin.end();
        } catch {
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
    const escapeCode = (s: string) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$/g, '\\$');

    const runnerCode = `
const vm = require('vm');
const fs = require('fs');

let inputData = '';
try {
  inputData = fs.readFileSync(0, 'utf-8');
} catch(e) {}
const lines = inputData.split(/\\r?\\n/);
let lineIdx = 0;

function readline() { return lines[lineIdx++] || ''; }
function print(...args) { process.stdout.write(args.join(' ') + '\\n'); }
function puts(s) { process.stdout.write(String(s)); }

function copyMethods(source) {
  const result = {};
  const names = Object.getOwnPropertyNames(source);
  for (const name of names) {
    try {
      const desc = Object.getOwnPropertyDescriptor(source, name);
      if (desc && (desc.value !== undefined || desc.get || desc.set)) {
        Object.defineProperty(result, name, desc);
      }
    } catch(e) {}
  }
  return result;
}

const SafeMath = copyMethods(Math);
Object.freeze(SafeMath);

const SafeJSON = { parse: JSON.parse.bind(JSON), stringify: JSON.stringify.bind(JSON) };
Object.freeze(SafeJSON);

const SafeDate = Date;
const SafeArray = Array;
const SafeObject = Object;
const SafeRegExp = RegExp;
const SafeNumber = Number;
const SafeString = String;
const SafeBoolean = Boolean;
const SafeMap = Map;
const SafeSet = Set;
const SafeWeakMap = WeakMap;
const SafeWeakSet = WeakSet;
const SafePromise = Promise;
const SafeSymbol = Symbol;
const SafeError = Error;
const SafeTypeError = TypeError;
const SafeRangeError = RangeError;
const SafeSyntaxError = SyntaxError;
const SafeReferenceError = ReferenceError;
const SafeInt8Array = Int8Array;
const SafeUint8Array = Uint8Array;
const SafeUint8ClampedArray = Uint8ClampedArray;
const SafeInt16Array = Int16Array;
const SafeUint16Array = Uint16Array;
const SafeInt32Array = Int32Array;
const SafeUint32Array = Uint32Array;
const SafeFloat32Array = Float32Array;
const SafeFloat64Array = Float64Array;
const SafeDataView = DataView;
const SafeArrayBuffer = ArrayBuffer;
const SafeBigInt = BigInt;
const SafeBigInt64Array = BigInt64Array;
const SafeBigUint64Array = BigUint64Array;
const SafeparseInt = parseInt;
const SafeparseFloat = parseFloat;
const SafeisNaN = isNaN;
const SafeisFinite = isFinite;
const SafedecodeURI = decodeURI;
const SafedecodeURIComponent = decodeURIComponent;
const SafeencodeURI = encodeURI;
const SafeencodeURIComponent = encodeURIComponent;
const SafeInfinity = Infinity;
const SafeNaN = NaN;
const Safeundefined = undefined;
const SafeReflect = copyMethods(Reflect);
Object.freeze(SafeReflect);

const sandbox = Object.create(null);
sandbox.Math = SafeMath;
sandbox.Date = SafeDate;
sandbox.JSON = SafeJSON;
sandbox.parseInt = SafeparseInt;
sandbox.parseFloat = SafeparseFloat;
sandbox.isNaN = SafeisNaN;
sandbox.isFinite = SafeisFinite;
sandbox.decodeURI = SafedecodeURI;
sandbox.decodeURIComponent = SafedecodeURIComponent;
sandbox.encodeURI = SafeencodeURI;
sandbox.encodeURIComponent = SafeencodeURIComponent;
sandbox.Number = SafeNumber;
sandbox.String = SafeString;
sandbox.Boolean = SafeBoolean;
sandbox.Array = SafeArray;
sandbox.Object = SafeObject;
sandbox.RegExp = SafeRegExp;
sandbox.Error = SafeError;
sandbox.TypeError = SafeTypeError;
sandbox.RangeError = SafeRangeError;
sandbox.SyntaxError = SafeSyntaxError;
sandbox.ReferenceError = SafeReferenceError;
sandbox.Map = SafeMap;
sandbox.Set = SafeSet;
sandbox.WeakMap = SafeWeakMap;
sandbox.WeakSet = SafeWeakSet;
sandbox.Promise = SafePromise;
sandbox.Symbol = SafeSymbol;
sandbox.Int8Array = SafeInt8Array;
sandbox.Uint8Array = SafeUint8Array;
sandbox.Uint8ClampedArray = SafeUint8ClampedArray;
sandbox.Int16Array = SafeInt16Array;
sandbox.Uint16Array = SafeUint16Array;
sandbox.Int32Array = SafeInt32Array;
sandbox.Uint32Array = SafeUint32Array;
sandbox.Float32Array = SafeFloat32Array;
sandbox.Float64Array = SafeFloat64Array;
sandbox.DataView = SafeDataView;
sandbox.ArrayBuffer = SafeArrayBuffer;
sandbox.BigInt = SafeBigInt;
sandbox.BigInt64Array = SafeBigInt64Array;
sandbox.BigUint64Array = SafeBigUint64Array;
sandbox.Infinity = SafeInfinity;
sandbox.NaN = SafeNaN;
sandbox.undefined = Safeundefined;
sandbox.readline = readline;
sandbox.print = print;
sandbox.puts = puts;
sandbox.console = Object.freeze({
  log: function(...a) { try { process.stderr.write(a.map(String).join(' ') + '\\n'); } catch(e){} },
  error: function(...a) { try { process.stderr.write(a.map(String).join(' ') + '\\n'); } catch(e){} },
  warn: function(...a) { try { process.stderr.write(a.map(String).join(' ') + '\\n'); } catch(e){} },
  info: function(...a) { try { process.stderr.write(a.map(String).join(' ') + '\\n'); } catch(e){} },
  debug: function(...a) { try { process.stderr.write(a.map(String).join(' ') + '\\n'); } catch(e){} },
});

const SECURITY_ERR = 'SecurityError: access denied';

try {
  const originalCode = \`
"use strict";
(function() {
  "use strict";
  ${escapeCode(code)}
}).call(Object.create(null));
\`;

  const script = new vm.Script(originalCode, {
    filename: 'solution.js',
    displayErrors: true,
  });

  const ctx = vm.createContext(sandbox, {
    codeGeneration: {
      strings: false,
      wasm: false,
    },
  });

  script.runInContext(ctx, {
    timeout: Math.min(${options.timeLimit} + 500, 30000),
    displayErrors: true,
  });
} catch(e) {
  process.stderr.write((e && e.message ? e.message : String(e)) + '\\n');
  process.exit(1);
}
`;
    fs.writeFileSync(codeFile, runnerCode, 'utf-8');

    const nodeArgs = [
      '--frozen-intrinsics',
      '--no-deprecation',
      '--no-warnings',
      '--disallow-code-generation-from-strings',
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
import builtins
import io

_SANDBOX_DIR = os.path.abspath(os.getcwd())

_original_stdin = sys.stdin
_original_stdout = sys.stdout
_original_stderr = sys.stderr

for _mod in list(sys.modules.keys()):
    if _mod in ('site', 'sitecustomize', 'usercustomize'):
        try:
            del sys.modules[_mod]
        except:
            pass

_original_builtin_open = builtins.open
_original_fdopen = io.open if hasattr(io, 'open') else None
_original_io_open = io.open
_original_import = builtins.__import__

def _safe_path(filepath):
    try:
        abs_path = os.path.abspath(str(filepath))
        if not abs_path.startswith(_SANDBOX_DIR):
            return False
        real = os.path.realpath(abs_path)
        if not real.startswith(_SANDBOX_DIR):
            return False
        return True
    except:
        return False

def _safe_open(file, mode='r', *args, **kwargs):
    if isinstance(file, str):
        if not _safe_path(file):
            raise PermissionError("Security: Access denied outside sandbox: " + str(file))
    elif isinstance(file, int):
        if file not in (0, 1, 2):
            raise PermissionError("Security: Invalid file descriptor: " + str(file))
    else:
        raise PermissionError("Security: Invalid file argument")
    if 'w' in str(mode) or 'a' in str(mode) or 'x' in str(mode) or '+' in str(mode):
        if isinstance(file, str) and not _safe_path(file):
            raise PermissionError("Security: Write access denied: " + str(file))
    return _original_builtin_open(file, mode, *args, **kwargs)

def _safe_io_open(file, mode='r', *args, **kwargs):
    if isinstance(file, str):
        if not _safe_path(file):
            raise PermissionError("Security: io.open access denied outside sandbox: " + str(file))
    elif isinstance(file, int):
        if file not in (0, 1, 2):
            raise PermissionError("Security: io.open invalid file descriptor")
    return _original_io_open(file, mode, *args, **kwargs)

io.open = _safe_io_open

_BANNED_MODULES = frozenset([
    'subprocess', 'multiprocessing', 'concurrent',
    'ctypes', 'cffi', 'cython',
    'socket', 'socketserver', 'ssl',
    'http', 'urllib', 'urllib2', 'urllib3', 'requests', 'httplib',
    'ftplib', 'telnetlib', 'smtplib', 'poplib', 'imaplib', 'nntplib',
    'xmlrpc', 'xmlrpclib',
    'shutil', 'fileinput', 'glob',
    'importlib', 'pkgutil', 'pkg_resources', 'zipimport',
    'marshal', 'shelve', 'dbm', 'sqlite3',
    'gc', 'syslog', 'posix', 'posixpath', 'nt', 'ntpath',
    'signal', 'threading', 'thread', 'multithreading',
    'asyncio', 'trio', 'curio',
    'traceback', 'linecache', 'inspect', 'dis',
    'pickle', 'cPickle', 'marshal', 'shelve',
    'faulthandler', 'pdb', 'bdb', 'profile', 'cProfile', 'pstats', 'hotshot',
    'test', 'tests',
    'distutils', 'setuptools', 'pip', 'ensurepip',
    'venv', 'virtualenv',
    'winreg', '_winreg', 'win32api', 'win32con', 'win32security',
    'win32process', 'win32job', 'win32file', 'win32pipe',
    'os2', 'riscos', 'riscos_environ',
    'pwd', 'spwd', 'grp',
    'resource', 'fcntl', 'pty', 'termios', 'tty', 'ptyprocess',
    'aifc', 'sunau', 'wave', 'audioop',
    'curses', 'readline', 'rlcompleter',
    'pyexpat', 'xml.parsers.expat',
    'py_compile', 'compileall',
])

_DANGEROUS_OS_ATTRS = frozenset([
    'system', 'popen', 'spawnl', 'spawnle', 'spawnlp', 'spawnlpe',
    'spawnv', 'spawnve', 'spawnvp', 'spawnvpe',
    'execv', 'execve', 'execvp', 'execvpe', 'execl', 'execle', 'execlp', 'execlpe',
    'startfile',
    'remove', 'rmdir', 'unlink', 'unsetenv',
    'mkdir', 'makedirs', 'renames', 'replace',
    'chmod', 'chown', 'chroot', 'chdir', 'fchdir',
    'setuid', 'setgid', 'seteuid', 'setegid', 'setgroups',
    'kill', 'killpg', 'abort', 'raise', 'signal',
    'open', 'fdopen', 'popen2', 'popen3', 'popen4', 'closerange', 'dup', 'dup2',
    'pipe', 'pipe2',
    'fork', 'forkpty', 'posix_spawn', 'posix_spawnp',
    'wait', 'waitpid', 'wait3', 'wait4', 'waitid',
    'mount', 'umount', 'swapon', 'swapoff', 'mknod', 'makedev',
    'symlink', 'link', 'readlink',
    'putenv', 'setenv', 'unsetenv',
    'getcwd', 'getenv',
    'getpid', 'getppid', 'getuid', 'geteuid', 'getgid', 'getegid', 'getgroups',
    'getlogin', 'getloadavg', 'getpriority', 'setpriority',
    'cpu_count', 'times', 'uname',
    'pathconf', 'pathconf_names',
    'urandom', 'sched_getaffinity', 'sched_setaffinity',
    'WCOREDUMP', 'WEXITSTATUS', 'WIFCONTINUED', 'WIFSTOPPED', 'WIFSIGNALED',
    'WIFEXITED', 'WSTOPSIG', 'WTERMSIG',
    'O_APPEND', 'O_BINARY', 'O_CREAT', 'O_EXCL', 'O_NOINHERIT', 'O_RANDOM',
    'O_RDONLY', 'O_RDWR', 'O_SEQUENTIAL', 'O_SHORT_LIVED', 'O_TEMPORARY',
    'O_TEXT', 'O_TRUNC', 'O_WRONLY',
    'sep', 'pathsep', 'linesep', 'altsep', 'defpath', 'devnull',
    'curdir', 'pardir', 'extsep',
    'access', 'stat', 'lstat', 'fstat',
    'listdir', 'scandir', 'walk',
    'rename', 'truncate', 'ftruncate',
    'umask',
])

_DANGEROUS_SYS_ATTRS = frozenset([
    'exit', 'quit', 'abort',
    'modules', 'path_hooks', 'path_importer_cache',
    'meta_path', 'implementation',
    'setrecursionlimit', 'setprofile', 'settrace',
    '__stdout__', '__stdin__', '__stderr__',
    '_getframe', '_current_frames',
    'excepthook', 'unraisablehook', 'audit', 'addaudithook',
    'breakpointhook',
    'getrefcount', 'getsizeof', 'intern',
])

_DANGEROUS_BUILTINS = frozenset([
    'eval', 'exec', 'compile',
    'open', '__import__',
    'breakpoint',
    'memoryview',
])

def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
    base_name = name.split('.')[0]
    full_name = name
    if level > 0:
        raise ImportError("Security: relative imports are not allowed")
    if base_name in _BANNED_MODULES:
        raise ImportError("Security: module '" + name + "' is not allowed")
    for part in full_name.split('.'):
        if part in _BANNED_MODULES:
            raise ImportError("Security: module '" + name + "' is not allowed")
    mod = _original_import(name, globals, locals, fromlist, level)
    if base_name == 'os':
        for attr in list(_DANGEROUS_OS_ATTRS):
            try:
                delattr(mod, attr)
            except:
                try:
                    setattr(mod, attr, None)
                except:
                    pass
    if base_name == 'sys':
        for attr in list(_DANGEROUS_SYS_ATTRS):
            try:
                delattr(mod, attr)
            except:
                try:
                    setattr(mod, attr, None)
                except:
                    pass
    return mod

for _name in list(_DANGEROUS_BUILTINS):
    try:
        delattr(builtins, _name)
    except:
        try:
            setattr(builtins, _name, None)
        except:
            pass

builtins.open = _safe_open
builtins.__import__ = _safe_import

try:
    del builtins.breakpoint
except:
    pass

${code}
`;
    fs.writeFileSync(codeFile, safeWrapper, 'utf-8');

    const pythonCmd = isWindows ? 'python' : 'python3';
    const pyArgs = [
      '-B',
      '-E',
      '-s',
      '-I',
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
    const forbiddenPatterns = [
      /system\s*\(/,
      /popen\s*\(/,
      /execl\s*\(/,
      /execlp\s*\(/,
      /execv\s*\(/,
      /execvp\s*\(/,
      /execve\s*\(/,
      /execvpe\s*\(/,
      /fork\s*\(/,
      /vfork\s*\(/,
      /clone\s*\(/,
      /CreateProcess\s*\(/,
      /ShellExecute\s*\(/,
      /WinExec\s*\(/,
      /\bloadlibrary\s*\(/i,
      /GetModuleHandle\s*\(/,
      /GetProcAddress\s*\(/,
    ];

    for (const pattern of forbiddenPatterns) {
      if (pattern.test(code)) {
        return {
          status: 'runtime_error',
          time: 0,
          memory: 0,
          stdout: '',
          stderr: 'Security: forbidden function call detected',
          errorMessage: 'Security: Forbidden function call detected in source code. system/popen/exec/fork/CreateProcess etc. are not allowed.',
        };
      }
    }

    const absolutePathPatterns = [
      /[A-Za-z]:[\\\\\/][^'"\\n]*/i,
      /\/(?:etc|root|home|var|usr|opt|tmp|proc|sys|dev|boot|srv)\//i,
    ];
    for (const pattern of absolutePathPatterns) {
      if (pattern.test(code)) {
        return {
          status: 'runtime_error',
          time: 0,
          memory: 0,
          stdout: '',
          stderr: 'Security: absolute path access detected',
          errorMessage: 'Security: Absolute path access detected in source code. Only relative paths within sandbox are allowed.',
        };
      }
    }

    fs.writeFileSync(sourceFile, code, 'utf-8');

    let compileStderr = '';
    try {
      execSync(
        `g++ -O2 -std=c++17 -fno-exceptions -fno-rtti -Wall -Wextra -Werror=implicit-function-declaration -o "${outputFile}" "${sourceFile}"`,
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

    if (isWindows) {
      try {
        execSync(`icacls "${dir}" /deny "Everyone:(OI)(CI)W" /inheritance:r /grant:r "Everyone:(OI)(CI)RX" "${process.env.USERNAME || 'Everyone'}:(OI)(CI)F"`, {
          timeout: 3000,
          stdio: 'ignore',
        });
      } catch {
      }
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

    const policyFile = path.join(dir, 'java.policy');
    const policyContent = `
grant {
  permission java.lang.RuntimePermission "setIO";
  permission java.lang.RuntimePermission "modifyThread";
  permission java.lang.RuntimePermission "modifyThreadGroup";
  permission java.lang.RuntimePermission "getProtectionDomain";
  permission java.lang.RuntimePermission "accessDeclaredMembers";
  permission java.lang.RuntimePermission "createClassLoader";
  permission java.util.PropertyPermission "*", "read";
  permission java.io.FilePermission "${dir.replace(/\\/g, '/')}/-", "read,write,delete";
  permission java.io.FilePermission "<<ALL FILES>>", "read";
  permission java.net.SocketPermission "*", "accept,connect,listen,resolve";
  permission java.io.SerializablePermission "*";
  permission java.lang.reflect.ReflectPermission "*";
};
`;
    fs.writeFileSync(policyFile, policyContent, 'utf-8');

    const maxMem = Math.max(32, Math.min(options.memoryLimit, 512));
    const javaArgs = [
      `-Xmx${maxMem}m`,
      `-Xms16m`,
      '-XX:+DisableAttachMechanism',
      `-Djava.security.policy==${policyFile}`,
      `-Djava.security.manager`,
      '-Duser.home=' + dir,
      '-cp',
      dir,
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
