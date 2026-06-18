import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { submissionApi, problemApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { SubmissionListItem, Problem } from '../types';
import { LANGUAGE_TEXT } from '../types';
import JudgeStatusBadge from '../components/JudgeStatusBadge';

function formatDate(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function Submissions() {
  const { user } = useAuth();
  const [submissions, setSubmissions] = useState<SubmissionListItem[]>([]);
  const [problemMap, setProblemMap] = useState<Map<string, Problem>>(new Map());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, [user]);

  const loadData = async () => {
    if (!user) return;
    try {
      setLoading(true);
      const [subs, problems] = await Promise.all([
        submissionApi.getByUser(user.id),
        problemApi.list(),
      ]);
      setSubmissions(subs);
      const map = new Map<string, Problem>();
      for (const p of problems) {
        map.set(p.id, p);
      }
      setProblemMap(map);
    } catch (err) {
      console.error('Load submissions error:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="page-title">加载中...</div>;
  }

  return (
    <div>
      <h1 className="page-title">我的提交</h1>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#0f172a' }}>
              <th style={styles.th}>提交时间</th>
              <th style={styles.th}>题目</th>
              <th style={styles.th}>语言</th>
              <th style={styles.th}>状态</th>
              <th style={styles.th}>耗时</th>
              <th style={styles.th}>内存</th>
              <th style={styles.th}>操作</th>
            </tr>
          </thead>
          <tbody>
            {submissions.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
                  暂无提交记录，去{' '}
                  <Link to="/problems">题目列表</Link> 做题吧！
                </td>
              </tr>
            ) : (
              submissions.map((s) => (
                <tr key={s.id} style={styles.tr}>
                  <td style={styles.td}>{formatDate(s.createdAt)}</td>
                  <td style={styles.td}>
                    <Link to={`/problems/${s.problemId}`}>
                      {problemMap.get(s.problemId)?.title || s.problemId.slice(0, 8)}
                    </Link>
                  </td>
                  <td style={styles.td}>{LANGUAGE_TEXT[s.language]}</td>
                  <td style={styles.td}>
                    <JudgeStatusBadge status={s.status} />
                  </td>
                  <td style={styles.td}>{s.totalTime} ms</td>
                  <td style={styles.td}>{s.totalMemory} MB</td>
                  <td style={styles.td}>
                    <Link to={`/submissions/${s.id}`} style={{ fontSize: 13 }}>
                      查看详情
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  th: {
    textAlign: 'left',
    padding: '14px 16px',
    fontSize: 13,
    fontWeight: 600,
    color: '#94a3b8',
    borderBottom: '1px solid #334155',
  },
  td: {
    padding: '14px 16px',
    fontSize: 14,
    borderBottom: '1px solid #334155',
    color: '#e2e8f0',
  },
  tr: {
    transition: 'background 0.15s',
  },
};
