import { cronJobs } from 'convex/server';

import { internal } from './_generated/api';

const crons = cronJobs();

// Each pending event schedules its own retry. Only sweep for missed work.
crons.interval(
  'reconcile verified Sandbox payment events',
  { hours: 1 },
  internal.paymentReconciliation.retry,
  {},
);

crons.hourly(
  'expire pending customer invitations',
  { minuteUTC: 17 },
  internal.authCleanup.expirePendingInvitations,
  {},
);
crons.interval(
  'expire product unit reservations',
  { minutes: 5 },
  internal.unitLedger.expireReservations,
  {},
);
crons.daily(
  'delete expired customer auth protocol state',
  { hourUTC: 3, minuteUTC: 23 },
  internal.authCleanup.deleteExpiredProtocolState,
  {},
);

export default crons;
