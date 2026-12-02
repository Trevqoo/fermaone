import { SignJWT, jwtVerify } from 'jose';

export interface SessionJwtPayload {
  sid: string;
  uid: string;
  oid: string;
}

function getJwtKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 24) {
    throw new Error('AUTH_SECRET environment variable must be set (minimum 24 characters)');
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: SessionJwtPayload, expiresInSeconds = 60 * 60 * 24 * 7): Promise<string> {
  return new SignJWT({ sid: payload.sid, uid: payload.uid, oid: payload.oid })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${expiresInSeconds}s`)
    .sign(getJwtKey());
}

export async function verifySessionToken(token: string): Promise<SessionJwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtKey(), { algorithms: ['HS256'] });
    if (
      typeof payload.sid !== 'string' ||
      typeof payload.uid !== 'string' ||
      typeof payload.oid !== 'string'
    ) {
      return null;
    }
    return { sid: payload.sid, uid: payload.uid, oid: payload.oid };
  } catch {
    return null;
  }
}
