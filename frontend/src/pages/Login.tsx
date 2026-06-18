import { useState, FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const [username, setUsername] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setError('请输入用户名');
      return;
    }
    if (username.trim().length < 2 || username.trim().length > 20) {
      setError('用户名长度需在2-20个字符之间');
      return;
    }

    setError('');
    setLoading(true);
    try {
      await login(username.trim());
    } catch (err: any) {
      setError(err?.response?.data?.error || '登录失败');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <div style={{ fontSize: 48, marginBottom: 8 }}>⚡</div>
          <h1 style={{ fontSize: 28, fontWeight: 700, color: '#f1f5f9', marginBottom: 8 }}>
            在线代码评测平台
          </h1>
          <p style={{ color: '#94a3b8' }}>输入用户名开始做题</p>
        </div>

        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 20 }}>
            <label style={styles.label}>用户名</label>
            <input
              type="text"
              className="form-input"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="请输入用户名"
              style={{ marginTop: 8 }}
              autoFocus
              disabled={loading}
            />
          </div>

          {error && (
            <div style={styles.errorBox}>
              {error}
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '12px 16px', fontSize: 15 }}
            disabled={loading}
          >
            {loading ? '登录中...' : '进入平台'}
          </button>
        </form>

        <div style={{ marginTop: 24, paddingTop: 20, borderTop: '1px solid #334155' }}>
          <p style={{ fontSize: 13, color: '#64748b', textAlign: 'center' }}>
            支持多种编程语言 | 实时评测 | 排行榜系统
          </p>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
  },
  card: {
    width: '100%',
    maxWidth: 400,
    background: '#1e293b',
    border: '1px solid #334155',
    borderRadius: 12,
    padding: 36,
  },
  label: {
    fontSize: 14,
    fontWeight: 500,
    color: '#cbd5e1',
  },
  errorBox: {
    padding: '10px 14px',
    background: '#7f1d1d',
    border: '1px solid #dc2626',
    borderRadius: 6,
    color: '#fecaca',
    fontSize: 14,
    marginBottom: 20,
  },
};
