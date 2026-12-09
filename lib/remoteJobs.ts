import policy from './remote-job-policy.json';

// Shared with the importer: never delete an offer before its declared validity.
export const REMOTE_JOB_VALID_DAYS = policy.validDays;

export function isRemoteJobExpired(published: string | null | undefined): boolean {
  if (!published) return true;
  const ageMs = Date.now() - new Date(published).getTime();
  return !Number.isFinite(ageMs) || ageMs >= REMOTE_JOB_VALID_DAYS * 24 * 60 * 60 * 1000;
}
