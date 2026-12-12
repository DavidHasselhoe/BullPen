import Module from 'node:module';

/**
 * Lets a script call a route handler as a signed-in user ("user-1"). A script
 * has no request cookies, so this hands the real session check a session. The
 * caller's fetch stub must answer https://supabase.test/auth/v1/user, and
 * NEXT_PUBLIC_SUPABASE_URL must be https://supabase.test. Call it before
 * importing the route.
 */
export function signInAsTestUser() {
  const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const session = JSON.stringify({
    access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: 'user-1', exp: expires })}.c2ln`,
    refresh_token: 'test', token_type: 'bearer', expires_in: 3600, expires_at: expires, user: { id: 'user-1' },
  });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mod = Module as any;
  const realLoad = mod._load;
  mod._load = function (request: string, ...rest: unknown[]) {
    if (request === 'next/headers') return { cookies: async () => ({ getAll: () => [{ name: 'sb-supabase-auth-token', value: session }], set: () => {} }) };
    return realLoad.call(this, request, ...rest);
  };
}
