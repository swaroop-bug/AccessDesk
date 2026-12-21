import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import Auth from './Auth.jsx';
import Dashboard from './Dashboard.jsx';

const saved = () => { try { return JSON.parse(sessionStorage.getItem('session')); } catch { return null; } };

export default function App() {
  const [session, setSession] = useState(saved);
  const login = (s) => { sessionStorage.setItem('session', JSON.stringify(s)); setSession(s); };
  const logout = useCallback(() => { sessionStorage.removeItem('session'); setSession(null); }, []);
  const call = useCallback(async (path, options) => {
    try { return await api(path, { ...options, token: session.token }); }
    catch (err) { if (err.status === 401) logout(); throw err; }
  }, [session, logout]);

  return session ? <Dashboard user={session.user} call={call} onLogout={logout} /> : <Auth onLogin={login} />;
}
