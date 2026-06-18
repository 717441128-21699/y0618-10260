import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { submissionApi, problemApi } from '../services/api';
import type { Submission, Problem } from '../types';
import { STATUS_TEXT, STATUS_COLOR, LANGUAGE_TEXT } from '../types';
import JudgeStatusBadge from '../components/JudgeStatusBadge';

function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export default function SubmissionDetail() {
  const { id } = useParams<{ id: string }>();
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, [id]);

  const loadData = async () => {
    if (!id) return;
    try {
      setLoading(true);
      const sub = await submissionApi.getById(id);
      setSubmission(sub);
      const prob = await problemApi.getById(sub.problemId);
      setProblem(prob);
    } catch (err) {
      console.error('Load submission error:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="page-title">加载中...</div>;
  }

  if (!submission) {
    return <div className="page-title">提交不存在</div>;
  }

  const passedCount = submission.testCaseResults.filter((r) => r.status === 'accepted').length;

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <Link to="/submissions" style={{ color: '#64748b', fontSize: 14 }}>
          ← 返回提交记录
        </Link>
      </div>

      <h1 className="page-title" style={{ marginBottom: 8 }}>
        提交详情
      </h1>

      <div className="card" style={{ marginBottom: 20 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 20 }}>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>题目</div>
            <Link to={`/problems/${submission.problemId}`} style={{ fontWeight: 500 }}>
              {problem?.title || submission.problemId}
            </Link>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>用户</div>
            <div style={{ fontWeight: 500 }}>{submission.username}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>语言</div>
            <div style={{ fontWeight: 500 }}>{LANGUAGE_TEXT[submission.language]}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>状态</div>
            <JudgeStatusBadge status={submission.status} />
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>总耗时</div>
            <div style={{ fontWeight: 500 }}>{submission.totalTime} ms</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>峰值内存</div>
            <div style={{ fontWeight: 500 }}>{submission.totalMemory} MB</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>提交时间</div>
            <div style={{ fontWeight: 500, fontSize: 14 }}>{formatDate(submission.createdAt)}</div>
          </div>
          <div>
            <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>通过情况</div>
            <div style={{ fontWeight: 500 }}>
              {passedCount} / {submission.testCaseResults.length}
            </div>
          </div>
        </div>
      </div>

      {(submission.status === 'compile_error' || submission.errorMessage) && (
        <div className="card" style={{ marginBottom: 20, background: '#450a0a', borderColor: '#7f1d1d' }}>
          <h3 className="section-title" style={{ color: '#fecaca' }}>错误信息</h3>
          <pre style={{
            whiteSpace: 'pre-wrap',
            fontSize: 13,
            fontFamily: 'Consolas, Monaco, monospace',
            color: '#fecaca',
            background: '#1e0505',
            padding: 12,
            borderRadius: 6,
            maxHeight: 300,
            overflow: 'auto',
          }}>
            {submission.errorMessage}
          </pre>
        </div>
      )}

      <div className="card" style={{ marginBottom: 20 }}>
        <h3 className="section-title">测试用例结果</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
          {submission.testCaseResults.map((result, idx) => (
            <div
              key={idx}
              style={{
                border: `1px solid ${STATUS_COLOR[result.status]}`,
                borderRadius: 8,
                padding: 14,
                background: result.status === 'accepted' ? 'rgba(34, 197, 94, 0.08)' :
                           result.status === 'wrong_answer' || result.status === 'runtime_error' || result.status === 'time_limit_exceeded' || result.status === 'memory_limit_exceeded' ? 'rgba(239, 68, 68, 0.08)' :
                           result.status === 'compile_error' ? 'rgba(168, 85, 247, 0.08)' : 'rgba(148, 163, 184, 0.08)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <span style={{ fontWeight: 600 }}>测试用例 #{idx + 1}</span>
                <span
                  className="badge"
                  style={{
                    background: STATUS_COLOR[result.status] + '33',
                    color: STATUS_COLOR[result.status],
                  }}
                >
                  {STATUS_TEXT[result.status]}
                </span>
              </div>
              <div style={{ fontSize: 12, color: '#94a3b8', marginBottom: 4 }}>
                耗时: <strong style={{ color: '#e2e8f0' }}>{result.time}ms</strong>
                &nbsp;|&nbsp;
                内存: <strong style={{ color: '#e2e8f0' }}>{result.memory}MB</strong>
              </div>
              {result.status === 'wrong_answer' && result.actualOutput !== undefined && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 11, color: '#f87171', marginBottom: 4 }}>实际输出:</div>
                  <pre style={{
                    background: '#1e0505',
                    padding: 8,
                    borderRadius: 4,
                    fontSize: 11,
                    whiteSpace: 'pre-wrap',
                    fontFamily: 'Consolas, monospace',
                    color: '#fecaca',
                    maxHeight: 80,
                    overflow: 'auto',
                  }}>
                    {result.actualOutput || '(空)'}
                  </pre>
                </div>
              )}
              {result.errorMessage && result.status !== 'compile_error' && (
                <div style={{ marginTop: 8 }}>
                  <div style={{ fontSize: 11, color: '#f87171' }}>{result.errorMessage}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3 className="section-title">提交代码</h3>
        <pre style={{
          background: '#0f172a',
          padding: 16,
          borderRadius: 6,
          fontSize: 13,
          fontFamily: 'Consolas, Monaco, monospace',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
          color: '#e2e8f0',
          maxHeight: 500,
          overflow: 'auto',
          lineHeight: 1.6,
        }}>
          {submission.code}
        </pre>
      </div>
    </div>
  );
}
