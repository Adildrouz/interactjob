import { connectDB } from '@/lib/db';
import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';

// Shared atomic counters survive server restarts and multiple instances.
export async function allowAdminLogin(req: NextRequest, now = new Date()): Promise<boolean> {
  const connection = await connectDB();
  const db = connection.connection.db;
  if (!db) throw new Error('Login protection unavailable');
  const bucket = Math.floor(now.getTime() / (15 * 60 * 1000));
  // Vercel overwrites this header. Do not trust caller headers on other hosts.
  const ip = process.env.VERCEL ? req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown' : 'local';
  const client = createHash('sha256').update(ip).digest('hex');
  const counters = db.collection<{ _id: string; attempts: number; expiresAt: Date }>('admin_login_limits');
  await counters.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  const result = await counters.findOneAndUpdate(
    { _id: `admin-login:${client}:${bucket}` },
    { $inc: { attempts: 1 }, $setOnInsert: { expiresAt: new Date(now.getTime() + 30 * 60 * 1000) } },
    { upsert: true, returnDocument: 'after' },
  );
  return !!result && result.attempts <= 20;
}
