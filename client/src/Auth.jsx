import { useState } from 'react';
import { api } from './api.js';

export default function Auth({ onLogin }) {
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');
    const body = Object.fromEntries(new FormData(e.target));
    try { onLogin(await api(`/auth/${isNew ? 'register' : 'login'}`, { method: 'POST', body })); }
    catch (err) { setError(err.message); }
  }

  return (
    <main className="auth">
      <h1>AccessDesk</h1>
      <p>Ask for tool access. Get a decision. Access ends on time.</p>
      <form onSubmit={submit}>
        {isNew && <label>Name<input name="name" required /></label>}
        <label>Email<input name="email" type="email" required /></label>
        <label>Password<input name="password" type="password" minLength="8" required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button>{isNew ? 'Create account' : 'Log in'}</button>
      </form>
      <button className="link" onClick={() => { setIsNew(!isNew); setError(''); }}>
        {isNew ? 'I already have an account' : 'Create an account'}
      </button>
    </main>
  );
}
