import { useCallback, useEffect, useState } from 'react';

const date = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

export default function Dashboard({ user, call, onLogout }) {
  const isAdmin = user.role === 'admin';
  const [requests, setRequests] = useState(null);
  const [logs, setLogs] = useState([]);
  const [filter, setFilter] = useState('all');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setRequests(await call('/requests'));
      if (isAdmin) setLogs(await call('/audit'));
    } catch (err) { setError(err.message); }
  }, [call, isAdmin]);
  useEffect(() => { load(); }, [load]);

  async function send(path, options) {
    setError('');
    try { await call(path, options); await load(); return true; }
    catch (err) { setError(err.message); await load(); return false; }
  }

  async function create(e) {
    e.preventDefault();
    const form = e.target;
    const body = Object.fromEntries(new FormData(form));
    body.days = Number(body.days);
    if (await send('/requests', { method: 'POST', body })) form.reset();
  }

  const shown = requests?.filter((r) => filter === 'all' || r.status === filter);

  return (
    <main>
      <header>
        <h1>AccessDesk</h1>
        <span>{user.name} ({user.role}) <button className="link" onClick={onLogout}>Log out</button></span>
      </header>
      {error && <p className="error" role="alert">{error}</p>}

      <h2>Request access</h2>
      <form className="row" onSubmit={create}>
        <label>Tool<input name="tool" maxLength="80" required /></label>
        <label className="grow">Reason<input name="reason" maxLength="500" required /></label>
        <label>Days<input name="days" type="number" min="1" max="90" defaultValue="7" required /></label>
        <button>Send request</button>
      </form>

      <h2>{isAdmin ? 'All requests' : 'My requests'}</h2>
      <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value)}>
        {['all', 'pending', 'approved', 'rejected', 'expired'].map((s) => <option key={s}>{s}</option>)}
      </select>
      {!requests ? <p>Loading…</p> : !shown.length ? <p>No requests to show.</p> : (
        <ul>
          {shown.map((r) => (
            <li key={r._id} className={r.status}>
              <div className="grow">
                <strong>{r.tool}</strong> for {r.days} day(s)
                <div>{r.reason}</div>
                <small>{r.user?.name}, asked {date(r.createdAt)}{r.expiresAt && `, ends ${date(r.expiresAt)}`}</small>
              </div>
              <span>{r.status}</span>
              {isAdmin && r.status === 'pending' && r.user?.email && (
                <>
                  <button onClick={() => send(`/requests/${r._id}`, { method: 'PATCH', body: { status: 'approved' } })}>Approve</button>
                  <button className="quiet" onClick={() => send(`/requests/${r._id}`, { method: 'PATCH', body: { status: 'rejected' } })}>Reject</button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}

      {isAdmin && (
        <>
          <h2>Audit log</h2>
          {logs.map((l) => (
            <p key={l._id}><small>{date(l.createdAt)}: {l.actor?.name ?? 'System'} {l.action} {l.request?.tool}</small></p>
          ))}
        </>
      )}
    </main>
  );
}
