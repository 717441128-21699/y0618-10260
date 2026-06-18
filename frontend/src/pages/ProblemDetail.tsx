import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { problemApi, submissionApi } from '../services/api';
import { subscribeSubmission } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import type {
  Problem,
  ProgrammingLanguage,
  JudgeStatus,
  TestCaseResult,
  JudgeProgressMessage,
} from '../types';
import { STATUS_TEXT, STATUS_COLOR, LANGUAGE_TEXT } from '../types';
import JudgeStatusBadge from '../components/JudgeStatusBadge';

const CODE_TEMPLATES: Record<ProgrammingLanguage, string> = {
  javascript: `// JavaScript 示例 - A + B 问题
// 可用 readline() 读取一行输入, print(...) 输出
const [a, b] = readline().split(' ').map(Number);
print(a + b);
`,
  python: `# Python 示例 - A + B 问题
a, b = map(int, input().split())
print(a + b)
`,
  cpp: `// C++ 示例 - A + B 问题
#include <iostream>
using namespace std;

int main() {
    int a, b;
    cin >> a >> b;
    cout << a + b << endl;
    return 0;
}
`,
  java: `// Java 示例 - A + B 问题
import java.util.Scanner;

public class Main {
    public static void main(String[] args) {
        Scanner sc = new Scanner(System.in);
        int a = sc.nextInt();
        int b = sc.nextInt();
        System.out.println(a + b);
    }
}
`,
};

export default function ProblemDetail() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [problem, setProblem] = useState<Problem | null>(null);
  const [language, setLanguage] = useState<ProgrammingLanguage>('javascript');
  const [code, setCode] = useState(CODE_TEMPLATES['javascript']);
  const [submitting, setSubmitting] = useState(false);
  const [currentSubmissionId, setCurrentSubmissionId] = useState<string | null>(null);
  const [judging, setJudging] = useState(false);
  const [testCaseResults, setTestCaseResults] = useState<TestCaseResult[]>([]);
  const [currentTestCase, setCurrentTestCase] = useState(0);
  const [finalStatus, setFinalStatus] = useState<JudgeStatus | null>(null);
  const [totalTime, setTotalTime] = useState(0);
  const [totalMemory, setTotalMemory] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const handleProgress = useCallback((message: JudgeProgressMessage) => {
    if (message.type === 'started') {
      setJudging(true);
      setCurrentTestCase(0);
      setTestCaseResults(
        Array.from({ length: message.totalTestCases || 0 }, () => ({
          testCaseId: '',
          status: 'pending' as JudgeStatus,
          time: 0,
          memory: 0,
        }))
      );
    } else if (message.type === 'test_case' && message.result) {
      setCurrentTestCase((message.currentTestCase || 0) + 1);
      setTestCaseResults((prev) => {
        const next = [...prev];
        if (message.currentTestCase !== undefined && message.currentTestCase < next.length) {
          next[message.currentTestCase] = message.result!;
        }
        return next;
      });
    } else if (message.type === 'completed' && message.finalResult) {
      setJudging(false);
      setTestCaseResults(message.finalResult.testCaseResults);
      setFinalStatus(message.finalResult.status);
      setTotalTime(message.finalResult.totalTime);
      setTotalMemory(message.finalResult.totalMemory);
      setErrorMessage(message.finalResult.errorMessage);
      setCurrentTestCase(message.finalResult.testCaseResults.length);
    }
  }, []);

  useEffect(() => {
    if (!id) return;
    loadProblem();
  }, [id]);

  useEffect(() => {
    if (!currentSubmissionId) return;
    const unsubscribe = subscribeSubmission(currentSubmissionId, handleProgress);

    const checkSubmission = async () => {
      try {
        const sub = await submissionApi.getById(currentSubmissionId);
        if (sub.status !== 'pending' && sub.status !== 'judging') {
          setJudging(false);
          setTestCaseResults(sub.testCaseResults);
          setFinalStatus(sub.status);
          setTotalTime(sub.totalTime);
          setTotalMemory(sub.totalMemory);
          setErrorMessage(sub.errorMessage);
          setCurrentTestCase(sub.testCaseResults.length);
        } else {
          setJudging(true);
          if (sub.testCaseResults && sub.testCaseResults.length > 0) {
            setTestCaseResults(sub.testCaseResults);
            setCurrentTestCase(sub.testCaseResults.length);
          }
        }
      } catch (e) {
        console.error('Check submission error:', e);
      }
    };

    checkSubmission();
    const timer = setInterval(checkSubmission, 2000);

    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, [currentSubmissionId, handleProgress]);

  const loadProblem = async () => {
    if (!id) return;
    try {
      const data = await problemApi.getById(id);
      setProblem(data);
    } catch {
      // error handled
    }
  };

  const handleLanguageChange = (lang: ProgrammingLanguage) => {
    setLanguage(lang);
    setCode(CODE_TEMPLATES[lang]);
  };

  const handleSubmit = async () => {
    if (!user || !problem) return;
    if (!code.trim()) {
      return;
    }

    try {
      setSubmitting(true);
      setFinalStatus(null);
      setCurrentSubmissionId(null);
      setTestCaseResults([]);
      setCurrentTestCase(0);
      setTotalTime(0);
      setTotalMemory(0);
      setErrorMessage(undefined);

      const result = await submissionApi.create({
        userId: user.id,
        problemId: problem.id,
        language,
        code,
      });

      setCurrentSubmissionId(result.id);
      setJudging(true);
    } catch (err: any) {
      alert(err?.response?.data?.error || '提交失败');
    } finally {
      setSubmitting(false);
    }
  };

  if (!problem) {
    return <div className="page-title">加载中...</div>;
  }

  const passedCount = testCaseResults.filter((r) => r.status === 'accepted').length;

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <Link to="/problems" style={{ color: '#64748b', fontSize: 14 }}>
          ← 返回题目列表
        </Link>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
        <div>
          <h1 className="page-title" style={{ marginBottom: 12 }}>
            {problem.title}
          </h1>
          <div style={{ display: 'flex', gap: 12, marginBottom: 20 }}>
            <span className="badge" style={{ background: '#1e3a5f', color: '#60a5fa' }}>
              时间: {problem.timeLimit}ms
            </span>
            <span className="badge" style={{ background: '#1e3a5f', color: '#60a5fa' }}>
              内存: {problem.memoryLimit}MB
            </span>
            <span className="badge" style={{ background: '#14532d', color: '#4ade80' }}>
              {problem.testCaseCount} 组测试
            </span>
          </div>

          <div
            className="card"
            style={{
              whiteSpace: 'pre-wrap',
              lineHeight: 1.8,
              fontSize: 14,
              maxHeight: 600,
              overflowY: 'auto',
            }}
          >
            {problem.description}
          </div>
        </div>

        <div>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <label style={{ fontSize: 14, color: '#94a3b8' }}>语言:</label>
                <select
                  className="form-select"
                  value={language}
                  onChange={(e) => handleLanguageChange(e.target.value as ProgrammingLanguage)}
                  style={{ width: 140, padding: '6px 10px' }}
                  disabled={submitting || judging}
                >
                  {Object.entries(LANGUAGE_TEXT).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <button
                className="btn btn-primary"
                onClick={handleSubmit}
                disabled={submitting || judging || !code.trim()}
              >
                {submitting ? '提交中...' : judging ? '评测中...' : '提交代码'}
              </button>
            </div>

            <textarea
              ref={textareaRef}
              className="form-input"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              style={{
                width: '100%',
                minHeight: 360,
                fontFamily: 'Consolas, Monaco, monospace',
                fontSize: 13,
                lineHeight: 1.6,
                resize: 'vertical',
              }}
              spellCheck={false}
              disabled={submitting || judging}
            />
          </div>

          {(judging || testCaseResults.length > 0) && (
            <div className="card" style={{ marginTop: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h3 className="section-title" style={{ marginBottom: 0 }}>
                  评测结果
                </h3>
                {finalStatus && (
                  <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
                    <span style={{ fontSize: 13, color: '#94a3b8' }}>
                      总耗时: <strong style={{ color: '#e2e8f0' }}>{totalTime}ms</strong>
                    </span>
                    <span style={{ fontSize: 13, color: '#94a3b8' }}>
                      峰值内存: <strong style={{ color: '#e2e8f0' }}>{totalMemory}MB</strong>
                    </span>
                    <JudgeStatusBadge status={finalStatus} />
                  </div>
                )}
              </div>

              {judging && (
                <div style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, color: '#94a3b8', marginBottom: 8 }}>
                    <span>评测进度</span>
                    <span>
                      {currentTestCase} / {testCaseResults.length}
                    </span>
                  </div>
                  <div style={{ height: 6, background: '#334155', borderRadius: 3, overflow: 'hidden' }}>
                    <div
                      style={{
                        height: '100%',
                        background: '#3b82f6',
                        width: `${testCaseResults.length ? (currentTestCase / testCaseResults.length) * 100 : 0}%`,
                        transition: 'width 0.3s',
                      }}
                    />
                  </div>
                </div>
              )}

              {errorMessage && finalStatus === 'compile_error' && (
                <div style={styles.errorBox}>
                  <div style={{ fontWeight: 600, marginBottom: 8 }}>编译错误:</div>
                  <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, fontFamily: 'Consolas, monospace' }}>
                    {errorMessage}
                  </pre>
                </div>
              )}

              {testCaseResults.length > 0 && (
                <div style={styles.resultGrid}>
                  {testCaseResults.map((result, idx) => (
                    <div
                      key={idx}
                      style={{
                        ...styles.testCaseItem,
                        borderColor: STATUS_COLOR[result.status],
                        background: result.status === 'accepted' ? 'rgba(34, 197, 94, 0.1)' :
                                   result.status === 'pending' || result.status === 'judging' ? 'rgba(148, 163, 184, 0.1)' :
                                   'rgba(239, 68, 68, 0.1)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <span style={{ fontWeight: 600, fontSize: 13 }}>#{idx + 1}</span>
                        <span className="badge" style={{ background: STATUS_COLOR[result.status] + '22', color: STATUS_COLOR[result.status] }}>
                          {STATUS_TEXT[result.status]}
                        </span>
                      </div>
                      {result.status !== 'pending' && result.status !== 'judging' && (
                        <div style={{ fontSize: 11, color: '#64748b' }}>
                          {result.time}ms / {result.memory}MB
                        </div>
                      )}
                      {result.status === 'wrong_answer' && result.actualOutput !== undefined && (
                        <div style={{ fontSize: 11, color: '#f87171', marginTop: 4, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={result.actualOutput}>
                          输出: {result.actualOutput}
                        </div>
                      )}
                      {result.errorMessage && result.status !== 'compile_error' && (
                        <div style={{ fontSize: 11, color: '#f87171', marginTop: 4, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={result.errorMessage}>
                          {result.errorMessage}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {currentSubmissionId && finalStatus && (
                <div style={{ marginTop: 16, textAlign: 'right' }}>
                  <button
                    className="btn btn-secondary"
                    onClick={() => navigate(`/submissions/${currentSubmissionId}`)}
                  >
                    查看详细结果
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  errorBox: {
    background: '#450a0a',
    border: '1px solid #7f1d1d',
    borderRadius: 6,
    padding: 12,
    marginBottom: 16,
    color: '#fecaca',
  },
  resultGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
    gap: 10,
  },
  testCaseItem: {
    border: '1px solid',
    borderRadius: 6,
    padding: 10,
  },
};
