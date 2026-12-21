import { useCallback, useEffect, useState } from 'react';

const date = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const countdown = (d) => {
  const days = Math.ceil((new Date(d) - Date.now()) / 86400000);
  return days <= 0 ? 'expires today' : `${days}d left`;
};

export default function Dashboard({ user, call, onLogout }) {
  const isAdmin = user.role === 'admin';
  const [requests, setRequests] = useState(null);
  const [logs, setLogs] = useState([]);
  const [logPage, setLogPage] = useState(1);
  const [hasMoreLogs, setHasMoreLogs] = useState(false);
  const [users, setUsers] = useState([]);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setRequests(await call('/requests'));
      if (isAdmin) {
        const [auditData, usersData] = await Promise.all([call('/audit?page=1&limit=20'), call('/users')]);
        setLogs(auditData);
        setLogPage(1);
        setHasMoreLogs(auditData.length === 20);
        setUsers(usersData);
      }
    } catch (err) { setError(err.message); }
  }, [call, isAdmin]);
  useEffect(() => { load(); }, [load]);

  async function loadMoreLogs() {
    try {
      const next = logPage + 1;
      const more = await call(`/audit?page=${next}&limit=20`);
      setLogs((prev) => [...prev, ...more]);
      setLogPage(next);
      setHasMoreLogs(more.length === 20);
    } catch (err) { setError(err.message); }
  }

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

  const counts = (requests ?? []).reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {});
  const q = query.trim().toLowerCase();
  const shown = requests?.filter((r) =>
    (filter === 'all' || r.status === filter) &&
    (!q || r.tool.toLowerCase().includes(q) || r.user?.name?.toLowerCase().includes(q))
  );

  return (
    <main>
      <header>
        <h1>AccessDesk</h1>
        <span>{user.name} ({user.role}) <button className="link" onClick={onLogout}>Log out</button></span>
      </header>
      {error && <p className="error" role="alert">{error}</p>}

      {requests && (
        <div className="stats">
          <div className="stat">Pending<strong>{counts.pending || 0}</strong></div>
          <div className="stat">Approved<strong>{counts.approved || 0}</strong></div>
          <div className="stat">Expired<strong>{counts.expired || 0}</strong></div>
          <div className="stat">Rejected<strong>{counts.rejected || 0}</strong></div>
        </div>
      )}

      <h2>Request access</h2>
      <form className="row" onSubmit={create}>
        <label>Tool<input name="tool" maxLength="80" required /></label>
        <label className="grow">Reason<input name="reason" maxLength="500" required /></label>
        <label>Days<input name="days" type="number" min="1" max="90" defaultValue="7" required /></label>
        <button>Send request</button>
      </form>

      <h2>{isAdmin ? 'All requests' : 'My requests'}</h2>
      <div className="row">
        <select aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value)}>
          {['all', 'pending', 'approved', 'rejected', 'expired', 'cancelled', 'revoked'].map((s) => <option key={s}>{s}</option>)}
        </select>
        <input aria-label="Search requests" placeholder="Search tool or user..." value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      {!requests ? <p>Loading…</p> : !shown.length ? <p>No requests to show.</p> : (
        <ul>
          {shown.map((r) => (
            <li key={r._id} className={r.status}>
              <div className="grow">
                <strong>{r.tool}</strong> for {r.days} day(s)
                <div>{r.reason}</div>
                {r.decisionNote && <div><small>Note: {r.decisionNote}</small></div>}
                <small>{r.user?.name}, asked {date(r.createdAt)}{r.expiresAt && `, ends ${date(r.expiresAt)}`}{r.status === 'approved' && r.expiresAt && ` (${countdown(r.expiresAt)})`}</small>
              </div>
              <span className="badge">{r.status}</span>
              {isAdmin && r.status === 'pending' && r.user?.email && (
                <>
                  <button onClick={() => send(`/requests/${r._id}`, { method: 'PATCH', body: { status: 'approved' } })}>Approve</button>
                  <button className="quiet" onClick={() => {
                    const note = window.prompt('Rejection reason (optional):') ?? '';
                    send(`/requests/${r._id}`, { method: 'PATCH', body: { status: 'rejected', note } });
                  }}>Reject</button>
                </>
              )}
              {!isAdmin && r.status === 'pending' && (
                <button className="quiet" onClick={() => send(`/requests/${r._id}/cancel`, { method: 'POST' })}>Cancel</button>
              )}
              {isAdmin && r.status === 'approved' && (
                <button className="quiet" onClick={() => {
                  const note = window.prompt('Revocation reason (optional):') ?? '';
                  send(`/requests/${r._id}/revoke`, { method: 'POST', body: { note } });
                }}>Revoke</button>
              )}
            </li>
          ))}
        </ul>
      )}

      {isAdmin && (
        <>
          <h2>Users</h2>
          <ul>
            {users.map((u) => (
              <li key={u._id}>
                <div className="grow"><strong>{u.name}</strong> ({u.email})</div>
                <span>{u.role}</span>
                {u._id !== user.id && (
                  <button className="quiet" onClick={() => send(`/users/${u._id}/role`, { method: 'PATCH', body: { role: u.role === 'admin' ? 'employee' : 'admin' } })}>
                    Make {u.role === 'admin' ? 'employee' : 'admin'}
                  </button>
                )}
              </li>
            ))}
          </ul>

          <h2>Audit log</h2>
          {logs.map((l) => (
            <p key={l._id}><small>{date(l.createdAt)}: {l.actor?.name ?? 'System'} {l.action} {l.request?.tool}</small></p>
          ))}
          {hasMoreLogs && <button className="quiet" onClick={loadMoreLogs}>Load more</button>}
        </>
      )}
    </main>
  );
}