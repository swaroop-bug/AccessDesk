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

const register = async (email) => (await request(app).post('/api/auth/register')
  .send({ name: 'Test', email, password: 'password123', role: 'admin' })).body;

test('request, approve, expire, with permissions', async () => {
  const emp = await register('emp@test.com');
  const boss = await register('boss@test.com');
  assert.equal(emp.user.role, 'employee');
  await User.updateOne({ email: 'boss@test.com' }, { role: 'admin' });
  const as = (s) => ({ Authorization: `Bearer ${s.token}` });

  const made = await request(app).post('/api/requests').set(as(emp))
    .send({ tool: 'GitHub', reason: 'Project work', days: 2 });
  assert.equal(made.status, 201);
  const url = `/api/requests/${made.body._id}`;
  const approve = (s) => request(app).patch(url).set(as(s)).send({ status: 'approved' });

  assert.equal((await approve(emp)).status, 403);
  assert.equal((await approve(boss)).status, 200);
  assert.equal((await approve(boss)).status, 409);

  await expireAccess(new Date(Date.now() + 3 * 86400000));
  assert.equal((await Request.findById(made.body._id)).status, 'expired');
});

test('rejects missing token', async () => {
  assert.equal((await request(app).get('/api/requests')).status, 401);
});
