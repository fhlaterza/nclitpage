import { NextResponse } from 'next/server';
import { connectToDatabase } from '@/lib/db';
import User from '@/models/User';
import { adminSessionProof, CLIENT_COOKIE, isAdministrator } from '@/lib/client-session';
import { signToken } from '@/lib/auth';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const { email, password } = body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
  }

  let user;
  try {
    await connectToDatabase();
    user = await User.findOne({ email: email.trim() }).collation({ locale: 'en', strength: 2 });
  } catch (error) {
    const failure = error as NodeJS.ErrnoException;
    console.error('Login: falha ao acessar MongoDB', { name: failure.name, code: failure.code });
    return NextResponse.json({ error: 'Não foi possível conectar ao banco de dados. Verifique a configuração do MongoDB.' }, { status: 503 });
  }
  if (!user || (user.status && user.status !== 'active') || !(await user.comparePassword(password))) {
    return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
  }

  const token = signToken({
    id: user._id,
    email: user.email,
    ...(isAdministrator(user) ? { adminProof: adminSessionProof(user.password) } : {}),
  });

  const response = NextResponse.json({ token }, { headers: { 'Cache-Control': 'no-store' } });
  response.cookies.set(CLIENT_COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', maxAge: 3600, path: '/' });
  return response;
}

export const config = {
  runtime: "nodejs",
};