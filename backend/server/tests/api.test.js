import { test, before, after } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import mongoose from 'mongoose';
import { app } from '../src/app.js';
import { User, Request } from '../src/models.js';
import { expireAccess } from '../src/expire.js';

before(async () => {
  await mongoose.connect(process.env.MONGO_URI_TEST);
  await mongoose.connection.dropDatabase();
  await User.init();
});
after(() => mongoose.disconnect());

async function register(email) {
  const res = await request(app).post('/api/auth/register')
    .send({ name: 'Test', email, password: 'password123', role: 'admin' });
  assert.equal(res.status, 201, res.body.error);
  return res.body;
}
const as = (session) => ({ Authorization: `Bearer ${session.token}` });

test('request, approve, expire, with permissions', async () => {
  const emp = await register('emp@test.com');
  const boss = await register('boss@test.com');
  assert.equal(emp.user.role, 'employee');
  await User.updateOne({ email: 'boss@test.com' }, { role: 'admin' });

  const made = await request(app).post('/api/requests').set(as(emp))
    .send({ tool: 'GitHub', reason: 'Project work', days: 2 });
  assert.equal(made.status, 201);
  const approve = (s) => request(app).patch(`/api/requests/${made.body._id}`)
    .set(as(s)).send({ status: 'approved' });

  assert.equal((await approve(emp)).status, 403);
  assert.equal((await approve(boss)).status, 200);
  assert.equal((await approve(boss)).status, 409);

  await expireAccess(new Date(Date.now() + 3 * 86400000));
  assert.equal((await Request.findById(made.body._id)).status, 'expired');
});

test('rejects missing token', async () => {
  assert.equal((await request(app).get('/api/requests')).status, 401);
});

test('employee gets 403 on audit route', async () => {
  const emp = await register('emp2@test.com');
  const res = await request(app).get('/api/audit').set(as(emp));
  assert.equal(res.status, 403);
});

test('cancel pending and revoke approved requests', async () => {
  const emp = await register('emp3@test.com');
  const reg = await register('adm3@test.com');
  await User.findByIdAndUpdate(reg.user.id, { role: 'admin' });
  const adm = (await request(app).post('/api/auth/login').send({ email: 'adm3@test.com', password: 'password123' })).body;

  const r1 = await request(app).post('/api/requests').set(as(emp)).send({ tool: 'Jira', reason: 'tickets', days: 3 });
  assert.equal((await request(app).post(`/api/requests/${r1.body._id}/cancel`).set(as(emp))).body.status, 'cancelled');

  const r2 = await request(app).post('/api/requests').set(as(emp)).send({ tool: 'Figma', reason: 'design', days: 5 });
  await request(app).patch(`/api/requests/${r2.body._id}`).set(as(adm)).send({ status: 'approved' });
  const rev = await request(app).post(`/api/requests/${r2.body._id}/revoke`).set(as(adm)).send({ note: 'Project ended' });
  assert.equal(rev.body.status, 'revoked');
  assert.equal(rev.body.decisionNote, 'Project ended');

  const promoted = await request(app).patch(`/api/users/${emp.user.id}/role`).set(as(adm)).send({ role: 'admin' });
  assert.equal(promoted.body.role, 'admin');
  assert.equal((await request(app).patch(`/api/users/${adm.user.id}/role`).set(as(adm)).send({ role: 'employee' })).status, 403);
  assert.equal((await request(app).get('/api/audit?page=1&limit=2').set(as(adm))).body.length, 2);
});