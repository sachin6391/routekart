import type { NextRequest } from 'next/server';
import { postToApi, readJson, respondWithSession } from '@/lib/server/session-cookie';

export async function POST(req: NextRequest) {
  return respondWithSession(await postToApi('/auth/register-business', await readJson(req), req));
}
