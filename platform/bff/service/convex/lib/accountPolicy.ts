import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';
import { fail } from './errors';
import { sandboxAccountPolicy } from './paymentBenefits';

export async function effectiveAccountPolicy(
  ctx: QueryCtx | MutationCtx,
  environment: Doc<'businessEnvironments'>,
  account: Doc<'accounts'>,
  now = Date.now(),
) {
  if (!environment.customerAuth)
    return fail('CONFIGURATION_ERROR', 'Account policy is not configured');
  if (account.sandboxBilling)
    return await sandboxAccountPolicy(ctx, {
      environmentId: environment._id,
      accountId: account._id,
      contextKey: 'sandbox',
      now,
    });
  const defaults = environment.customerAuth.accountDefaults;
  return {
    seatLimit: account.policyOverrides?.seatLimit ?? defaults.seatLimit,
    adminRoleEnabled:
      account.policyOverrides?.adminRoleEnabled ?? defaults.adminRoleEnabled,
    memberInvitationsEnabled:
      account.policyOverrides?.memberInvitationsEnabled ??
      defaults.memberInvitationsEnabled,
    restricted: false,
  };
}
