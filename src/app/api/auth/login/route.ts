import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import User from '@/models/User';
import { CLIENT_COOKIE } from '@/lib/client-session';
import { signToken } from '@/lib/auth';

export async function POST(req: Request) {
  await connectToDatabase();

  const body = await req.json().catch(() => null);
  const { email, password } = body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
  }

  const user = await User.findOne({ email: email.trim() }).collation({ locale: 'en', strength: 2 });
  if (!user || (user.status && user.status !== 'active') || !(await user.comparePassword(password))) {
    return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
  }

  const token = signToken({ id: user._id, email: user.email });

  const response = NextResponse.json({ token }, { headers: { 'Cache-Control': 'no-store' } });
  response.cookies.set(CLIENT_COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 3600, path: '/' });
  return response;
}

export const config = {
  runtime: "nodejs",
};