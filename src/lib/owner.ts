import 'server-only';
import { cache } from 'react';
import { cookies } from 'next/headers';
import { session, sessionName } from '@/lib/access';

export const currentOwner = cache(async () => session((await cookies()).get(sessionName)?.value));

export async function requireOwner() {
  if (!(await currentOwner())) throw new Error('Portfolio locked');
}
