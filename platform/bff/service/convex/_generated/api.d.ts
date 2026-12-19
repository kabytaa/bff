/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as accounts from "../accounts.js";
import type * as authCleanup from "../authCleanup.js";
import type * as backoffice from "../backoffice.js";
import type * as billingPayments from "../billingPayments.js";
import type * as businessEnvironments from "../businessEnvironments.js";
import type * as checkoutServiceAuth from "../checkoutServiceAuth.js";
import type * as checkouts from "../checkouts.js";
import type * as crons from "../crons.js";
import type * as customerAuth from "../customerAuth.js";
import type * as customerBackoffice from "../customerBackoffice.js";
import type * as customerOperations from "../customerOperations.js";
import type * as developmentProductAccess from "../developmentProductAccess.js";
import type * as http from "../http.js";
import type * as invitations from "../invitations.js";
import type * as lib_accountPolicy from "../lib/accountPolicy.js";
import type * as lib_authorization from "../lib/authorization.js";
import type * as lib_businessEnvironment from "../lib/businessEnvironment.js";
import type * as lib_businessEnvironmentView from "../lib/businessEnvironmentView.js";
import type * as lib_checkoutHttp from "../lib/checkoutHttp.js";
import type * as lib_customerConfiguration from "../lib/customerConfiguration.js";
import type * as lib_customerCrypto from "../lib/customerCrypto.js";
import type * as lib_customerHttp from "../lib/customerHttp.js";
import type * as lib_errors from "../lib/errors.js";
import type * as lib_membershipSchema from "../lib/membershipSchema.js";
import type * as lib_membershipStorage from "../lib/membershipStorage.js";
import type * as lib_messageSchema from "../lib/messageSchema.js";
import type * as lib_messageStorage from "../lib/messageStorage.js";
import type * as lib_operationsCore from "../lib/operationsCore.js";
import type * as lib_operationsEmail from "../lib/operationsEmail.js";
import type * as lib_operationsHttp from "../lib/operationsHttp.js";
import type * as lib_operationsMailRouting from "../lib/operationsMailRouting.js";
import type * as lib_operationsTransport from "../lib/operationsTransport.js";
import type * as lib_operatorWorkConfiguration from "../lib/operatorWorkConfiguration.js";
import type * as lib_paddle from "../lib/paddle.js";
import type * as lib_paddleAdjustments from "../lib/paddleAdjustments.js";
import type * as lib_paddleMethodReplacement from "../lib/paddleMethodReplacement.js";
import type * as lib_paddleSubscriptionChanges from "../lib/paddleSubscriptionChanges.js";
import type * as lib_paddleTransport from "../lib/paddleTransport.js";
import type * as lib_paddleWebhook from "../lib/paddleWebhook.js";
import type * as lib_paymentAdjustmentSchema from "../lib/paymentAdjustmentSchema.js";
import type * as lib_paymentBenefits from "../lib/paymentBenefits.js";
import type * as lib_paymentConfiguration from "../lib/paymentConfiguration.js";
import type * as lib_paymentEvidence from "../lib/paymentEvidence.js";
import type * as lib_paymentGrace from "../lib/paymentGrace.js";
import type * as lib_paymentHandoff from "../lib/paymentHandoff.js";
import type * as lib_paymentHttp from "../lib/paymentHttp.js";
import type * as lib_paymentLink from "../lib/paymentLink.js";
import type * as lib_paymentMethodHttp from "../lib/paymentMethodHttp.js";
import type * as lib_paymentPromotionSchema from "../lib/paymentPromotionSchema.js";
import type * as lib_paymentPromotions from "../lib/paymentPromotions.js";
import type * as lib_paymentSchema from "../lib/paymentSchema.js";
import type * as lib_paymentSubscriptionHttp from "../lib/paymentSubscriptionHttp.js";
import type * as lib_productAccessHttp from "../lib/productAccessHttp.js";
import type * as lib_serviceMetadata from "../lib/serviceMetadata.js";
import type * as lib_subscriptionChanges from "../lib/subscriptionChanges.js";
import type * as loginTransactions from "../loginTransactions.js";
import type * as membershipMigration from "../membershipMigration.js";
import type * as memberships from "../memberships.js";
import type * as mockCheckout from "../mockCheckout.js";
import type * as monitoring from "../monitoring.js";
import type * as operations from "../operations.js";
import type * as operationsAttachments from "../operationsAttachments.js";
import type * as operationsMail from "../operationsMail.js";
import type * as operationsMessageMigration from "../operationsMessageMigration.js";
import type * as operationsRateLimits from "../operationsRateLimits.js";
import type * as operationsRuntime from "../operationsRuntime.js";
import type * as operationsState from "../operationsState.js";
import type * as ownershipTransfers from "../ownershipTransfers.js";
import type * as paymentEvents from "../paymentEvents.js";
import type * as paymentMethodReplacement from "../paymentMethodReplacement.js";
import type * as paymentOrders from "../paymentOrders.js";
import type * as paymentReconciliation from "../paymentReconciliation.js";
import type * as paymentSetup from "../paymentSetup.js";
import type * as paymentSubscriptionChanges from "../paymentSubscriptionChanges.js";
import type * as paymentSubscriptionCommands from "../paymentSubscriptionCommands.js";
import type * as paymentSubscriptions from "../paymentSubscriptions.js";
import type * as productAccess from "../productAccess.js";
import type * as rateLimits from "../rateLimits.js";
import type * as securityEvents from "../securityEvents.js";
import type * as sessions from "../sessions.js";
import type * as unitLedger from "../unitLedger.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  accounts: typeof accounts;
  authCleanup: typeof authCleanup;
  backoffice: typeof backoffice;
  billingPayments: typeof billingPayments;
  businessEnvironments: typeof businessEnvironments;
  checkoutServiceAuth: typeof checkoutServiceAuth;
  checkouts: typeof checkouts;
  crons: typeof crons;
  customerAuth: typeof customerAuth;
  customerBackoffice: typeof customerBackoffice;
  customerOperations: typeof customerOperations;
  developmentProductAccess: typeof developmentProductAccess;
  http: typeof http;
  invitations: typeof invitations;
  "lib/accountPolicy": typeof lib_accountPolicy;
  "lib/authorization": typeof lib_authorization;
  "lib/businessEnvironment": typeof lib_businessEnvironment;
  "lib/businessEnvironmentView": typeof lib_businessEnvironmentView;
  "lib/checkoutHttp": typeof lib_checkoutHttp;
  "lib/customerConfiguration": typeof lib_customerConfiguration;
  "lib/customerCrypto": typeof lib_customerCrypto;
  "lib/customerHttp": typeof lib_customerHttp;
  "lib/errors": typeof lib_errors;
  "lib/membershipSchema": typeof lib_membershipSchema;
  "lib/membershipStorage": typeof lib_membershipStorage;
  "lib/messageSchema": typeof lib_messageSchema;
  "lib/messageStorage": typeof lib_messageStorage;
  "lib/operationsCore": typeof lib_operationsCore;
  "lib/operationsEmail": typeof lib_operationsEmail;
  "lib/operationsHttp": typeof lib_operationsHttp;
  "lib/operationsMailRouting": typeof lib_operationsMailRouting;
  "lib/operationsTransport": typeof lib_operationsTransport;
  "lib/operatorWorkConfiguration": typeof lib_operatorWorkConfiguration;
  "lib/paddle": typeof lib_paddle;
  "lib/paddleAdjustments": typeof lib_paddleAdjustments;
  "lib/paddleMethodReplacement": typeof lib_paddleMethodReplacement;
  "lib/paddleSubscriptionChanges": typeof lib_paddleSubscriptionChanges;
  "lib/paddleTransport": typeof lib_paddleTransport;
  "lib/paddleWebhook": typeof lib_paddleWebhook;
  "lib/paymentAdjustmentSchema": typeof lib_paymentAdjustmentSchema;
  "lib/paymentBenefits": typeof lib_paymentBenefits;
  "lib/paymentConfiguration": typeof lib_paymentConfiguration;
  "lib/paymentEvidence": typeof lib_paymentEvidence;
  "lib/paymentGrace": typeof lib_paymentGrace;
  "lib/paymentHandoff": typeof lib_paymentHandoff;
  "lib/paymentHttp": typeof lib_paymentHttp;
  "lib/paymentLink": typeof lib_paymentLink;
  "lib/paymentMethodHttp": typeof lib_paymentMethodHttp;
  "lib/paymentPromotionSchema": typeof lib_paymentPromotionSchema;
  "lib/paymentPromotions": typeof lib_paymentPromotions;
  "lib/paymentSchema": typeof lib_paymentSchema;
  "lib/paymentSubscriptionHttp": typeof lib_paymentSubscriptionHttp;
  "lib/productAccessHttp": typeof lib_productAccessHttp;
  "lib/serviceMetadata": typeof lib_serviceMetadata;
  "lib/subscriptionChanges": typeof lib_subscriptionChanges;
  loginTransactions: typeof loginTransactions;
  membershipMigration: typeof membershipMigration;
  memberships: typeof memberships;
  mockCheckout: typeof mockCheckout;
  monitoring: typeof monitoring;
  operations: typeof operations;
  operationsAttachments: typeof operationsAttachments;
  operationsMail: typeof operationsMail;
  operationsMessageMigration: typeof operationsMessageMigration;
  operationsRateLimits: typeof operationsRateLimits;
  operationsRuntime: typeof operationsRuntime;
  operationsState: typeof operationsState;
  ownershipTransfers: typeof ownershipTransfers;
  paymentEvents: typeof paymentEvents;
  paymentMethodReplacement: typeof paymentMethodReplacement;
  paymentOrders: typeof paymentOrders;
  paymentReconciliation: typeof paymentReconciliation;
  paymentSetup: typeof paymentSetup;
  paymentSubscriptionChanges: typeof paymentSubscriptionChanges;
  paymentSubscriptionCommands: typeof paymentSubscriptionCommands;
  paymentSubscriptions: typeof paymentSubscriptions;
  productAccess: typeof productAccess;
  rateLimits: typeof rateLimits;
  securityEvents: typeof securityEvents;
  sessions: typeof sessions;
  unitLedger: typeof unitLedger;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
