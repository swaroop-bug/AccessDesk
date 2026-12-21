import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { User, Request, AuditLog } from './models.js';
import { sign, requireAuth, requireAdmin, fail } from './auth.js';

export const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json({ limit: '10kb' }));

const session = (u) => ({ token: sign(u), user: { id: u.id, name: u.name, role: u.role } });
const text = (v) => (typeof v === 'string' ? v.trim() : '');

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body ?? {};
  if (!text(name) || !/^\S+@\S+\.\S+$/.test(text(email)) || typeof password !== 'string' || password.length <= 5)
    throw fail(400, 'Name, valid email and a password of 8+ characters are required');
  // role is never read from the request, so nobody can sign up as admin
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 10) });
  res.status(201).json(session(user));
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  const user = await User.findOne({ email: text(email).toLowerCase() });
  if (!user || !(await bcrypt.compare(String(password), user.passwordHash)))
    throw fail(401, 'Wrong email or password');
  res.json(session(user));
});

app.use('/api', requireAuth);

app.get('/api/requests', async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { user: req.user._id };
  res.json(await Request.find(filter).populate('user', 'name email').sort('-createdAt'));
});

app.post('/api/requests', async (req, res) => {
  const { tool, reason, days } = req.body ?? {};
  const request = await Request.create({ user: req.user._id, tool, reason, days });
  await AuditLog.create({ actor: req.user._id, request: request._id, action: 'requested' });
  res.status(201).json(request);
});

app.patch('/api/requests/:id', requireAdmin, async (req, res) => {
  const { status } = req.body ?? {};
  if (!['approved', 'rejected'].includes(status)) throw fail(400, 'status must be approved or rejected');
  if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'Request not found');
  const found = await Request.findById(req.params.id);
  if (!found) throw fail(404, 'Request not found');
  if (found.user.equals(req.user._id)) throw fail(403, 'You cannot decide your own request');
  const update = { status };
  if (status === 'approved') update.expiresAt = new Date(Date.now() + found.days * 86400000);
  // Only a pending request can change, even if two admins click together.
  const saved = await Request.findOneAndUpdate({ _id: found._id, status: 'pending' }, update, { new: true });
  if (!saved) throw fail(409, 'Request was already decided');
  await AuditLog.create({ actor: req.user._id, request: saved._id, action: status });
  res.json(saved);
});

app.get('/api/audit', requireAdmin, async (req, res) => {
  res.json(await AuditLog.find().populate('actor', 'name').populate('request', 'tool').sort('-createdAt').limit(100));
});

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
  let status = err.status || 500;
  if (err.name === 'ValidationError') status = 400;
  if (err.code === 11000) return res.status(409).json({ error: 'Email already registered' });
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong' : err.message });
});
