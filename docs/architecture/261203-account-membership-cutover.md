# Account membership storage cutover

Created: 2026-12-03. Updated: 2026-12-03. Status: implemented in an isolated worktree; not deployed or migrated.
Baseline: `87d1f8c0c7c77a90b4612a502d775050f1feaea2`. Scope: the physical `memberships` → `accountMemberships` part of [Task 2](../../.agent/plans/261203-paddle-payments-tablecards-development.md#2-add-the-billing-model-and-rehearse-compatible-cutover). Existing identity/routing and ongoing payments remain authoritative until an explicit scoped activation. `businessEnvironmentConfigs` and environment-reference renaming remain separate work.

## Exact structure and authority

`accountMemberships` contains the existing membership fields and indexes, plus optional native `legacyMembershipId` with an exact lookup index. Public membership IDs, account/user IDs, roles and creation/update timestamps are preserved. Legacy membership rows remain intact after migration. New target rows are inserted only during the atomic activation; staging does not create unused shadow members.

`businessEnvironments.membershipStorage` is optional. Its `staging`/`active` phase, reviewed fingerprint, member count, historical unresolved-reference count and staging/activation timestamps record the cutover. Absent means legacy authority. The shared `membershipStorage` helper routes every application membership query and insert to exactly one physical table per environment. Role changes, removal and ownership transfer verify the same selected table. Staging permits reads and session refresh but fences membership inserts, role changes and removal. Creating a new account during staging rolls back atomically when its owner membership cannot be inserted. No dual-writing is performed.

Six existing native relationship slots accept a typed union of `Id<memberships>` and `Id<accountMemberships>`: login ownership-transfer binding, accepted invitation, both ownership-proof members, and both ownership-audit members. Activation rewrites all resolvable references to the new table. Six optional `legacy…MembershipId` companion fields retain the exact original native IDs on these historical rows, including after a target membership is later removed; only migration populates these provenance fields. The union preserves truthful references to previously deleted legacy members; no string casts, fabricated users, active memberships or invitation merges are used. A scoped index on login `environmentId,purpose,createdAt` allows the migration to inspect ownership logins without scanning ordinary authentication transactions.

Accounts, users, sessions, auth identities, routing configuration and financial/benefit records retain their native IDs and contents. Existing context tokens use public identities. The implementation changes only membership lookup in the related payment/support authorizers; it does not change commercial rules or settlement. Other environments stay on their selected authority.

## Operator procedure

These internal functions require `BFF_DEVELOPMENT_OPERATOR_WORK_ENABLED=enabled` and an environment key ending in `-development`. No production entry or automatic migration runs during deployment.

1. `membershipMigration:inspect({environmentKey})` checks exact source scope, unique public IDs and account/user pairs, owner identity and stored account/user membership counts. It validates every known invitation/login/proof/audit membership reference and returns a fingerprint and unresolved-history count. Active reports identify the stored activation baseline, not a new count of later membership changes.
2. `membershipMigration:stage({environmentKey})` records that snapshot and fences membership writes in the same transaction. Existing sign-in/session reads continue. Repeat staging is idempotent for the same source; it can refresh a snapshot after independently changed reference rows. Review the returned fingerprint.
3. `membershipMigration:activate({environmentKey,expectedFingerprint})` rechecks scope, counters, references and fingerprint. It atomically copies members, remaps their exact dependent native references, and sets target authority. Unexpected target rows, stale fingerprints, unsafe references or exceeded bounds abort the whole transaction. Repeating activation with the same reviewed fingerprint returns false without copying again.
4. Verify existing-session refresh, invite acceptance, role change/removal, ownership proof continuation/replay, account counters, support authorization and Sandbox owner readback. Operator scripts remain keyed by existing public environment/account/user IDs.

The reviewed atomic bounds are **1,200 rows per collection**, **4,000 source rows total**, **4 MiB UTF-8 serialized source JSON total**, and **64 KiB per source document**. The seven source collections are memberships, accounts, users, invitations, ownership logins, transfer proofs and transfer audits. Indexed results are streamed and checked per document; the implementation never materializes an unbounded collection before checking bytes. Accounts/users are validated using linear membership-count maps. At most 256 distinct missing historical IDs can require extra native lookups, with duplicates cached.

Before staging or copying, the projected activation must fit **2,000 written documents and 4 MiB written JSON bytes**, including the environment marker. Projection sums complete source versions of every document to be written plus 512 bytes each for added native IDs, provenance, timestamps and the marker. It deliberately overestimates unchanged missing-history rows. Actual transaction accounting also guards **8 MiB read/written bytes, 8,000 read documents, 2,000 written documents and 1,024 index ranges**, checking during reads/inserts and at the end of activation. The single environment document is outside the seven-collection source budget but included in projected writes and actual transaction accounting. A failed stage writes no marker; a failed activation leaves its already-staged marker and all source authority intact through transaction rollback. Exceeded bounds require separate review, not a silent limit increase.

The current [Convex transaction limits](https://docs.convex.dev/production/state/limits) are 16 MiB read and written bytes, 32,000 read documents, 16,000 written documents and 4,096 index ranges, with a 1-second query/mutation user-code execution limit excluding database calls. The lower application caps leave substantial transaction and memory headroom for serialization, validation and native-reference conversion. Local `convex-test` transaction accounting cannot prove the hosted user-code timing limit. This development implementation is bounded, resumable by repeating inspection/staging, and all-or-nothing at activation; it is not an arbitrary-size online migration.

Live ownership references to a deleted member block activation until the operation is reconciled or expires. Historic references to genuinely missing members remain native legacy IDs and are counted explicitly. Foreign-environment, wrong-account, wrong-user or duplicate sources block rather than being treated as unknown history. The existing member removal endpoint can delete an active membership as before; the migration itself never deletes source, target or history records.

## Rollback and limits

Before activation, `membershipMigration:rollbackStaging` clears the marker and restores legacy membership writes. It has no copied rows to discard. After activation it refuses rollback: target-only membership changes may already exist, and legacy rows are frozen historical evidence. Use forward repair or a separately reviewed reverse migration. Do not deploy the former writer over an activated environment.

Retaining native legacy references for deleted historical members is intentional compatibility. Tightening all six slots to target-only IDs requires a later explicit historical-lineage design; it must not resurrect access. The environment table remains physically `businessEnvironments`; this cutover is not presented as completion of the full accepted naming migration.

## Validation

Dedicated tests cover stage repetition/rollback, mutation fencing, active-session and configuration continuity, target-only writes after activation, proof and login continuation, public-ID preservation, exact native invite/history remapping, historic deleted members, rejection of live missing members, stale review fingerprints, isolation and development gates. Relevant existing auth/account/ownership/payment/support regressions and TypeScript/lint are run before handoff. Hosted activation remains unperformed and must be recorded separately.

Local verification on 2026-12-03: all 255 BFF integration tests across 31 files passed. After the final optional historical-provenance refinement, the 12 focused membership/ownership tests passed again; Nx `bff-service:lint` and `bff-service:typecheck` passed on the final code. Normal non-deploy Convex codegen generated the bindings. No remote activation, reset, deployment or push was performed.

### Larger-volume rehearsal and hosted gate

The initial 200-row version was correctly blocked by the first read-only report of 859 development memberships. The subsequent reviewed inventory measured 863 memberships, 813 accounts, 813 users, 147 invitations, 3 ownership logins, 3 proofs and 43 audits: approximately 2,685 documents and 1.15 MB raw JSON characters. Raw character counts are not UTF-8 byte proof. The revised caps above were set explicitly for this measured shape; no subset of an environment is switched independently.

The 2026-12-03 synthetic rehearsal used 1,052 memberships, 901 accounts, 902 users, 201 accepted invitations, 5 ownership logins, 5 proofs and 50 audits. That is **3,116 source documents / 1,456,201 UTF-8 serialized bytes**, exceeding the reported development shape in every collection. It ran the actual internal inspect, stage and activate functions with `convexTest({ transactionLimits: true })` using the pinned Convex 1.46.0 / convex-test 0.0.60 libraries. Projection was 1,314 written documents / 1,182,330 bytes. Measured transaction usage:

| Resource          |     Stage |  Activate |
| ----------------- | --------: | --------: |
| Read bytes        | 1,324,777 | 1,472,050 |
| Written bytes     |     1,169 |   522,250 |
| Read documents    |     3,118 |     3,379 |
| Written documents |         1 |     1,314 |
| Index ranges      |         9 |         9 |

Exact public membership IDs, native account/user references and roles matched after the copy; dependent invitations retained the original legacy IDs while pointing to the new native members. Existing tests also retain ownership/login continuation, missing historic reference preservation, rejection of live missing/foreign references, retired-ID refusal and replay safety. Oversized cases separately reject per-collection rows, combined source rows, UTF-8 single-document bytes, aggregate bytes, projected write documents and projected write bytes before staging. All **17 focused migration/ownership tests** passed after the volume changes; Nx `bff-service:lint` and `bff-service:typecheck` also passed on the final code. The prior 255-test BFF regression remains the baseline; no application writer or schema changed in this volume follow-up.

A hosted **read-only `inspect` is the next safe gate once this reviewed code is available**. It is bounded, internal, development-only and does not stage, copy or switch authority. Record its exact UTF-8 resources, parity result and fingerprint; the supplied approximate inventory alone is insufficient. Hosted query/mutation timing remains unverified, and a failed preflight must not be bypassed by raising caps. Staging then requires its own successful snapshot and returned fingerprint; activation independently rechecks all bounds and parity and rolls back atomically on failure. Existing-session and invite/ownership smoke verification is still required after any separately authorized hosted activation. No hosted preflight, activation, reset, deployment or push was performed during this isolated rehearsal.
