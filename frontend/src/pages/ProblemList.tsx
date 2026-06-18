import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { problemApi } from '../services/api';
import type { Problem } from '../types';

export default function ProblemList() {
  const [problems, setProblems] = useState<(Problem & { testCaseCount: number })[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadProblems();
  }, []);

  const loadProblems = async () => {
    try {
      setLoading(true);
      const data = await problemApi.list();
      setProblems(data);
    } catch (err) {
      console.error('Load problems error:', err);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="page-title">加载中...</div>;
  }

  return (
    <div>
      <h1 className="page-title">题目列表</h1>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#0f172a' }}>
              <th style={styles.th}>#</th>
              <th style={styles.th}>题目名称</th>
              <th style={styles.th}>时间限制</th>
              <th style={styles.th}>内存限制</th>
              <th style={styles.th}>测试用例</th>
              <th style={styles.th}>操作</th>
            </tr>
          </thead>
          <tbody>
            {problems.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ padding: 40, textAlign: 'center', color: '#64748b' }}>
                  暂无题目
                </td>
              </tr>
            ) : (
              problems.map((p, idx) => (
                <tr key={p.id} style={styles.tr}>
                  <td style={styles.td}>{idx + 1}</td>
                  <td style={styles.td}>
                    <Link to={`/problems/${p.id}`} style={{ fontWeight: 500 }}>
                      {p.title}
                    </Link>
                  </td>
                  <td style={styles.td}>{p.timeLimit} ms</td>
                  <td style={styles.td}>{p.memoryLimit} MB</td>
                  <td style={styles.td}>
                    <span className="badge" style={{ background: '#1e3a5f', color: '#60a5fa' }}>
                      {p.testCaseCount} 组
                    </span>
                  </td>
                  <td style={styles.td}>
                    <Link to={`/problems/${p.id}`} className="btn btn-primary" style={{ padding: '6px 12px', fontSize: 13 }}>
                      开始做题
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
