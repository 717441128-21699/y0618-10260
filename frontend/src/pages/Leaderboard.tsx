import { useState, useEffect } from 'react';
import { leaderboardApi, problemApi } from '../services/api';
import type { LeaderboardEntry, Problem } from '../types';

function formatTime(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export default function Leaderboard() {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [problems, setProblems] = useState<Problem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [lb, probs] = await Promise.all([
        leaderboardApi.list(),
        problemApi.list(),
      ]);
      setEntries(lb);
      setProblems(probs);
    } catch (err) {
      console.error('Load leaderboard error:', err);
    } finally {
      setLoading(false);
    }
  };

  const getRankStyle = (rank: number): React.CSSProperties => {
    if (rank === 1) return { background: 'linear-gradient(135deg, #fbbf24, #f59e0b)', color: '#1e293b' };
    if (rank === 2) return { background: 'linear-gradient(135deg, #d1d5db, #9ca3af)', color: '#1e293b' };
    if (rank === 3) return { background: 'linear-gradient(135deg, #f97316, #ea580c)', color: '#1e293b' };
    return { background: '#334155', color: '#e2e8f0' };
  };

  if (loading) {
    return <div className="page-title">加载中...</div>;
  }

  return (
    <div>
      <h1 className="page-title">🏆 排行榜</h1>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#0f172a' }}>
              <th style={{ ...styles.th, width: 80 }}>排名</th>
              <th style={styles.th}>用户</th>
              <th style={{ ...styles.th, width: 100 }}>通过题数</th>
              <th style={{ ...styles.th, width: 110 }}>总用时</th>
              <th style={{ ...styles.th, width: 110 }}>总内存</th>
              {problems.map((p) => (
                <th style={{ ...styles.th, fontSize: 11, maxWidth: 100 }} key={p.id} title={p.title}>
                  <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {p.title.length > 8 ? p.title.slice(0, 8) + '...' : p.title}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 ? (
              <tr>
                <td
                  colSpan={5 + problems.length}
                  style={{ padding: 40, textAlign: 'center', color: '#64748b' }}
                >
                  暂无数据
                </td>
              </tr>
            ) : (
              entries.map((entry, idx) => {
                const solvedMap = new Map(entry.submissions.map((s) => [s.problemId, { time: s.time, memory: s.memory }]));
                return (
                  <tr key={entry.userId} style={styles.tr}>
                    <td style={styles.td}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          width: 32,
                          height: 32,
                          borderRadius: '50%',
                          fontWeight: 700,
                          fontSize: 14,
                          ...getRankStyle(idx + 1),
                        }}
                      >
                        {idx + 1}
                      </span>
                    </td>
                    <td style={styles.td}>
                      <span style={{ fontWeight: 600, fontSize: 15 }}>{entry.username}</span>
                    </td>
                    <td style={styles.td}>
                      <span style={{ fontWeight: 700, color: '#22c55e', fontSize: 16 }}>
                        {entry.solvedCount}
                      </span>
                    </td>
                    <td style={styles.td}>{formatTime(entry.totalTime)}</td>
                    <td style={styles.td}>{entry.totalMemory}MB</td>
                    {problems.map((p) => {
                      const solved = solvedMap.get(p.id);
                      return (
                        <td key={p.id} style={{ ...styles.td, textAlign: 'center' }}>
                          {solved !== undefined ? (
                            <div>
                              <div
                                style={{
                                  display: 'inline-block',
                                  padding: '2px 8px',
                                  borderRadius: 4,
                                  background: 'rgba(34, 197, 94, 0.15)',
                                  color: '#4ade80',
                                  fontSize: 11,
                                  fontWeight: 600,
                                  marginBottom: 2,
                                }}
                              >
                                {solved.time}ms
                              </div>
                              <div style={{ fontSize: 10, color: '#64748b' }}>
                                {solved.memory}MB
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: '#475569', fontSize: 12 }}>—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {entries.length > 0 && (
        <div style={{ marginTop: 16, fontSize: 13, color: '#64748b' }}>
          <p>说明：排行榜按通过题数降序排列，题数相同时按总耗时升序排列。每题仅记录最快通过的一次提交用于排名。</p>
        </div>
      )}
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
