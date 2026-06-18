import { ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

interface LayoutProps {
  children: ReactNode;
}

export default function Layout({ children }: LayoutProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header style={styles.header}>
        <div className="container" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 40 }}>
            <NavLink to="/problems" style={styles.logo}>
              <span style={{ fontSize: 24, marginRight: 8 }}>⚡</span>
              <span style={{ fontWeight: 700, fontSize: 20 }}>OJ Platform</span>
            </NavLink>
            <nav style={styles.nav}>
              <NavLink to="/problems" style={({ isActive }) => (isActive ? { ...styles.navLink, ...styles.navLinkActive } : styles.navLink)}>
                题目列表
              </NavLink>
              <NavLink to="/submissions" style={({ isActive }) => (isActive ? { ...styles.navLink, ...styles.navLinkActive } : styles.navLink)}>
                提交记录
              </NavLink>
              <NavLink to="/leaderboard" style={({ isActive }) => (isActive ? { ...styles.navLink, ...styles.navLinkActive } : styles.navLink)}>
                排行榜
              </NavLink>
            </nav>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            <span style={{ color: '#94a3b8' }}>欢迎, </span>
            <span style={{ fontWeight: 600, color: '#f1f5f9' }}>{user?.username}</span>
            <button className="btn btn-secondary" onClick={handleLogout} style={{ padding: '6px 12px', fontSize: 13 }}>
              退出
            </button>
          </div>
        </div>
      </header>
      <main style={{ flex: 1, padding: '24px 0' }}>
        <div className="container">{children}</div>
      </main>
      <footer style={styles.footer}>
        <div className="container" style={{ textAlign: 'center', color: '#64748b', fontSize: 13 }}>
          在线代码评测平台 © 2024
        </div>
      </footer>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  header: {
    background: '#1e293b',
    borderBottom: '1px solid #334155',
    padding: '14px 0',
  },
  logo: {
    display: 'flex',
    alignItems: 'center',
    color: '#f1f5f9',
    textDecoration: 'none',
  },
  nav: {
    display: 'flex',
    gap: 8,
  },
  navLink: {
    padding: '8px 16px',
    borderRadius: 6,
    color: '#94a3b8',
    textDecoration: 'none',
    fontSize: 14,
    fontWeight: 500,
    transition: 'all 0.2s',
  },
  navLinkActive: {
    background: '#334155',
    color: '#f1f5f9',
  },
  footer: {
    background: '#1e293b',
    borderTop: '1px solid #334155',
    padding: '16px 0',
    marginTop: 40,
  },
};
