import jwt from 'jsonwebtoken';
import { User } from './models.js';

export const fail = (status, message) => Object.assign(new Error(message), { status });

export const sign = (user) => jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '8h' });

// Loads the user from the DB on each call, so a role change applies immediately.
export async function requireAuth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  let id;
  try { ({ id } = jwt.verify(token, process.env.JWT_SECRET)); }
  catch { throw fail(401, 'Please log in'); }
  req.user = await User.findById(id);
  if (!req.user) throw fail(401, 'Please log in');
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') throw fail(403, 'Admins only');
  next();
}
