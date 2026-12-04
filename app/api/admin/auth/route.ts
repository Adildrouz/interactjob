import { NextRequest, NextResponse } from 'next/server';
import { adminCookieOptions, createAdminSession, sameOriginAdminRequest, validAdminPassword } from '@/lib/admin-auth';
import { allowAdminLogin } from '@/lib/admin-login-limit';

export async function POST(req: NextRequest) {
  if (!sameOriginAdminRequest(req)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 });
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Requête invalide' }, { status: 400 }); }
  try {
    if (!await allowAdminLogin(req)) return NextResponse.json({ error: 'Trop de tentatives. Réessayez dans 15 minutes.' }, { status: 429, headers: { 'Retry-After': '900' } });
  } catch {
    return NextResponse.json({ error: 'Connexion temporairement indisponible. Réessayez plus tard.' }, { status: 503 });
  }
  if (!validAdminPassword(body?.password)) return NextResponse.json({ error: 'Mot de passe incorrect' }, { status: 401 });
  const res = NextResponse.json({ success: true }, { headers: { 'Cache-Control': 'no-store' } });
  res.cookies.set('admin_session', createAdminSession(), adminCookieOptions);
  return res;
}

export async function DELETE(req: NextRequest) {
  if (!sameOriginAdminRequest(req)) return NextResponse.json({ error: 'Accès refusé' }, { status: 403 });
  const res = NextResponse.json({ success: true });
  res.cookies.set('admin_session', '', { ...adminCookieOptions, maxAge: 0 });
  return res;
}
