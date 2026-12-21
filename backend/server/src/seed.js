import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { User, Request, AuditLog } from './models.js';

await mongoose.connect(process.env.MONGO_URI);

const hash = await bcrypt.hash('password123', 10);

const admin = await User.findOneAndUpdate(
  { email: 'admin@accessdesk.dev' },
  { name: 'Admin User', email: 'admin@accessdesk.dev', passwordHash: hash, role: 'admin' },
  { upsert: true, new: true }
);

const employee = await User.findOneAndUpdate(
  { email: 'employee@accessdesk.dev' },
  { name: 'Employee User', email: 'employee@accessdesk.dev', passwordHash: hash, role: 'employee' },
  { upsert: true, new: true }
);

if ((await Request.countDocuments()) === 0) {
  const pending = await Request.create({
    user: employee._id,
    tool: 'AWS Console',
    reason: 'Debug staging deployment',
    days: 7,
  });
  await AuditLog.create({ actor: employee._id, request: pending._id, action: 'requested' });

  const approved = await Request.create({
    user: employee._id,
    tool: 'GitHub',
    reason: 'Review backend PRs',
    days: 14,
    status: 'approved',
    expiresAt: new Date(Date.now() + 14 * 86400000),
  });
  await AuditLog.create({ actor: employee._id, request: approved._id, action: 'requested' });
  await AuditLog.create({ actor: admin._id, request: approved._id, action: 'approved' });
}

console.log('Seeded: admin@accessdesk.dev & employee@accessdesk.dev (password: password123)');
await mongoose.disconnect();
