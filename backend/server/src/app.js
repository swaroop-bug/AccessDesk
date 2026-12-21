import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import { User, Request, AuditLog } from './models.js';
import { sign, requireAuth, requireAdmin, fail } from './auth.js';

export const app = express();
app.use(cors({ origin: process.env.CLIENT_URL || 'http://localhost:5173' }));
app.use(express.json({ limit: '10kb' }));

const session = (u) => ({ token: sign(u), user: { id: u.id, name: u.name, role: u.role } });
const text = (v) => (typeof v === 'string' ? v.trim() : '');

app.post('/api/auth/register', async (req, res) => {
  const { name, email, password } = req.body ?? {};
  if (!text(name) || !/^\S+@\S+\.\S+$/.test(text(email)) || typeof password !== 'string' || password.length < 8)
    throw fail(400, 'Name, valid email and a password of 8+ characters are required');
  // role is never read from the request, so nobody can sign up as admin
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 10) });
  res.status(201).json(session(user));
});

app.use('/api/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Try again in 15 minutes.' },
}));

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
  const { status, note } = req.body ?? {};
  if (!['approved', 'rejected'].includes(status)) throw fail(400, 'status must be approved or rejected');
  if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'Request not found');
  const found = await Request.findById(req.params.id);
  if (!found) throw fail(404, 'Request not found');
  if (found.user.equals(req.user._id)) throw fail(403, 'You cannot decide your own request');
  const update = { status, ...(status === 'rejected' && text(note) && { decisionNote: text(note) }) };
  if (status === 'approved') update.expiresAt = new Date(Date.now() + found.days * 86400000);
  // Only a pending request can change, even if two admins click together.
  const saved = await Request.findOneAndUpdate({ _id: found._id, status: 'pending' }, update, { new: true });
  if (!saved) throw fail(409, 'Request was already decided');
  await AuditLog.create({ actor: req.user._id, request: saved._id, action: status });
  res.json(saved);
});

async function change(req, res, filter, status) {
  if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'Request not found');
  const note = text(req.body?.note);
  const update = { status, ...(status === 'revoked' && note && { decisionNote: note }) };
  const saved = await Request.findOneAndUpdate({ _id: req.params.id, ...filter }, update, { new: true });
  if (!saved) throw fail(409, `Request cannot be ${status}`);
  await AuditLog.create({ actor: req.user._id, request: saved._id, action: status });
  res.json(saved);
}

app.post('/api/requests/:id/cancel', (req, res) =>
  change(req, res, { user: req.user._id, status: 'pending' }, 'cancelled'));

app.post('/api/requests/:id/revoke', requireAdmin, (req, res) =>
  change(req, res, { status: 'approved' }, 'revoked'));

app.get('/api/users', requireAdmin, async (req, res) => {
  res.json(await User.find().select('name email role createdAt').sort('name'));
});

app.patch('/api/users/:id/role', requireAdmin, async (req, res) => {
  const { role } = req.body ?? {};
  if (!['employee', 'admin'].includes(role)) throw fail(400, 'role must be employee or admin');
  if (!mongoose.isValidObjectId(req.params.id)) throw fail(404, 'User not found');
  if (req.params.id === req.user.id && role !== 'admin') throw fail(403, 'You cannot demote yourself');
  const updated = await User.findByIdAndUpdate(req.params.id, { role }, { new: true }).select('name email role');
  if (!updated) throw fail(404, 'User not found');
  res.json(updated);
});

app.get('/api/audit', requireAdmin, async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const page = Math.max(Number(req.query.page) || 1, 1);
  res.json(await AuditLog.find().populate('actor', 'name').populate('request', 'tool').sort('-createdAt').skip((page - 1) * limit).limit(limit));
});

app.use((req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
  let status = err.status || 500;
  if (err.name === 'ValidationError') status = 400;
  if (err.code === 11000) return res.status(409).json({ error: 'Email already registered' });
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong' : err.message });
});