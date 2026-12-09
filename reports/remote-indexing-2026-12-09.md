# Remote indexing correction — 9 December 2026

Search Console examples were remote job URLs returning 404. The importer retained only seven days while the site declared thirty days of validity. The existing remote catalogue also stopped at 2 November 2026; all 3,484 entries were older than the declared validity at investigation time. This sample does not establish that all 61,003 reported 404s have the same cause.

Changes:
- One shared thirty-day policy for importer retention, sitemap, metadata and JobPosting validity.
- Exclude expired offers from listing pages, related links and both email senders. Existing expired detail pages display a closed notice with no application link or JobPosting markup.
- Deduplicate overlapping feeds by application URL, preserve existing data if every source fails, reject corrupt existing data rather than overwriting it, publish expiration-only changes.
- Correct listing canonicals for /offres and /offres/remote.
- Refresh public RSS data once without automatic commits or email/social actions. Recovered 245 unique recent offers; old expired offers are not represented as open.

Four importer tests exercise the 7/30-day boundary, expiry-only commits, total source failure and overlapping feeds. TypeScript and build checks accompany deployment. Removed URLs legitimately remain 404: no blanket redirects to unrelated listings and no claim that historical Search Console counters immediately disappear.

Operational finding: the linked Railway service has no active deployment and its last deployment is failed/stopped. This repository correction and one-time refresh do not establish automatic hourly operation. Re-enabling an inactive hosting subscription is a separate operational dependency; no paid plan was purchased.
