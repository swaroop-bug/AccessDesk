import { Request, AuditLog } from './models.js';

export async function expireAccess(now = new Date()) {
  const due = await Request.find({ status: 'approved', expiresAt: { $lte: now } });
  for (const { _id } of due) {
    // The status filter stops two overlapping runs from logging twice.
    const done = await Request.findOneAndUpdate({ _id, status: 'approved' }, { status: 'expired' });
    if (done) await AuditLog.create({ request: _id, action: 'expired' });
  }
}
