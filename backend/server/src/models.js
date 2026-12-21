import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const ref = { type: Schema.Types.ObjectId, ref: 'User' };

export const User = model('User', new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['employee', 'admin'], default: 'employee' },
}, { timestamps: true }));

export const Request = model('Request', new Schema({
  user: { ...ref, required: true },
  tool: { type: String, required: true, trim: true, maxlength: 80 },
  reason: { type: String, required: true, trim: true, maxlength: 500 },
  days: { type: Number, required: true, min: 1, max: 90,
    validate: { validator: Number.isInteger, message: 'days must be a whole number' } },
  status: { type: String, enum: ['pending', 'approved', 'rejected', 'expired', 'cancelled', 'revoked'], default: 'pending' },
  decisionNote: { type: String, trim: true, maxlength: 300 },
  expiresAt: Date,
}, { timestamps: true }));

export const AuditLog = model('AuditLog', new Schema({
  actor: ref, // empty when the system expires access
  request: { type: Schema.Types.ObjectId, ref: 'Request', required: true },
  action: { type: String, required: true },
}, { timestamps: true }));
