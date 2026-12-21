import mongoose from 'mongoose';
import { app } from './app.js';
import { expireAccess } from './expire.js';

if (!process.env.MONGO_URI || !process.env.JWT_SECRET) throw new Error('Set MONGO_URI and JWT_SECRET in .env');
await mongoose.connect(process.env.MONGO_URI);
await expireAccess();
setInterval(() => expireAccess().catch(console.error), 60_000);
app.listen(process.env.PORT || 5000, () => console.log('API running'));
import dns from 'node:dns';

// Optional override for machines where Node can't resolve Atlas addresses
if (process.env.DNS_SERVERS) dns.setServers(process.env.DNS_SERVERS.split(','));