import 'server-only';

import { notFound } from 'next/navigation';
import { getRuntimeProfile, type RuntimeProfile } from './runtimeUser';

/** For admin pages: the admin profile, or a plain 404 for everyone else. */
export async function requireAdminPage(): Promise<RuntimeProfile> {
  const profile = await getRuntimeProfile();
  if (profile.role !== 'admin') notFound();
  return profile;
}
