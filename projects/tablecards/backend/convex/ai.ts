'use node';

import { providerProductAccess } from '@bff/contracts';

import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';

import { makeFunctionReference } from 'convex/server';
import { v } from 'convex/values';

import { withBffAccountAction } from '@tofler/bff-auth/convex/server';
import { createBffProductAccessClient } from '@tofler/bff-auth/server';
import type { Id } from './_generated/dataModel';
import { action } from './_generated/server';
import {
  tablecardsCustomerAuth,
  tablecardsCustomerSession,
  tablecardsDevelopmentMocksEnabled,
} from './environment';
import { fail } from './lib/productErrors';
import {
  pinSandboxJobAuthorization,
  type SandboxJobAuthorization,
} from './lib/jobAuthorization';
import {
  benefitEnabled,
  getAuthorizedProductAccess,
  productAccessContext,
  requireProductWrites,
  resolveProjectResource,
} from './lib/productRights';
import {
  cloudflareImages,
  validateReferenceImage,
  type ReferenceImage,
} from './lib/cloudflareAi';

const UNIT_TYPE = 'ai_background_batch';
const WIDTH = 1344;
const HEIGHT = 768;
const batchState = v.union(
  v.literal('queued'),
  v.literal('generating'),
  v.literal('ready'),
  v.literal('failed'),
);

type BatchState = 'failed' | 'generating' | 'queued' | 'ready';
type GeneratedImage = {
  readonly bytes: Uint8Array;
  readonly mimeType: 'image/jpeg' | 'image/png';
  readonly width: number;
  readonly height: number;
};
type StartedBatch = {
  publicId: string;
  status: BatchState;
  created: boolean;
  reservationId?: string;
  generatedAssetsPersisted: boolean;
  unitCommitConfirmed: boolean;
  unitCommitRejected: boolean;
};

const startReference = makeFunctionReference<
  'mutation',
  {
    accountId: string;
    userId: string;
    projectId?: string;
    prompt: string;
    idempotencyKey: string;
    referenceDigest?: string;
    provider?: 'cloudflare' | 'development';
    sandboxAuthorization?: SandboxJobAuthorization;
  },
  StartedBatch
>('aiState:start');
const markGeneratingReference = makeFunctionReference<
  'mutation',
  { accountId: string; batchId: string; reservationId: string },
  null
>('aiState:markGenerating');
const recordGeneratedReference = makeFunctionReference<
  'mutation',
  {
    accountId: string;
    batchId: string;
    assets: {
      storageId: Id<'_storage'>;
      mimeType: 'image/png' | 'image/jpeg';
      width: number;
      height: number;
    }[];
  },
  null
>('aiState:recordGenerated');
const confirmUnitCommitReference = makeFunctionReference<
  'mutation',
  { accountId: string; batchId: string },
  null
>('aiState:confirmUnitCommit');
const canCommitUnitsReference = makeFunctionReference<
  'query',
  { accountId: string; batchId: string; reservationId: string },
  boolean
>('aiState:canCommitUnits');
const completeReference = makeFunctionReference<
  'mutation',
  { accountId: string; batchId: string },
  'ready' | 'failed'
>('aiState:complete');
const rejectUnitCommitReference = makeFunctionReference<
  'mutation',
  { accountId: string; batchId: string },
  null
>('aiState:rejectUnitCommit');
const markFailedReference = makeFunctionReference<
  'mutation',
  { accountId: string; batchId: string; errorCode: string },
  null
>('aiState:markFailed');

const client = createBffProductAccessClient({
  bffBaseUrl: tablecardsCustomerSession.bffBaseUrl,
  environmentKey: tablecardsCustomerAuth.environmentKey,
  timeoutMilliseconds: 180_000,
});

function uint32(value: number): Uint8Array {
  const output = new Uint8Array(4);
  new DataView(output.buffer).setUint32(0, value, false);
  return output;
}

function concatenate(parts: readonly Uint8Array[]): Uint8Array {
  const result = new Uint8Array(
    parts.reduce((total, part) => total + part.length, 0),
  );
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function crc32(bytes: Uint8Array): number {
  let value = 0xffffffff;
  for (const byte of bytes) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      value = (value >>> 1) ^ (0xedb88320 & -(value & 1));
    }
  }
  return (value ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const typeBytes = new TextEncoder().encode(type);
  const body = concatenate([typeBytes, data]);
  return concatenate([uint32(data.length), body, uint32(crc32(body))]);
}

function solidPng(red: number, green: number, blue: number): Uint8Array {
  const rowLength = 1 + WIDTH * 4;
  const raw = new Uint8Array(rowLength * HEIGHT);
  for (let y = 0; y < HEIGHT; y += 1) {
    const rowOffset = y * rowLength;
    raw[rowOffset] = 0;
    for (let x = 0; x < WIDTH; x += 1) {
      const offset = rowOffset + 1 + x * 4;
      const shade = Math.round((x / WIDTH) * 18 + (y / HEIGHT) * 12);
      raw[offset] = Math.min(255, red + shade);
      raw[offset + 1] = Math.min(255, green + shade);
      raw[offset + 2] = Math.min(255, blue + shade);
      raw[offset + 3] = 255;
    }
  }
  const header = concatenate([
    uint32(WIDTH),
    uint32(HEIGHT),
    new Uint8Array([8, 6, 0, 0, 0]),
  ]);
  return concatenate([
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', new Uint8Array(deflateSync(raw, { level: 9 }))),
    pngChunk('IEND', new Uint8Array()),
  ]);
}

function deterministicImages(): GeneratedImage[] {
  return [
    [198, 218, 205],
    [225, 205, 198],
    [199, 211, 232],
    [228, 221, 191],
  ].map(([red, green, blue]) => ({
    bytes: solidPng(red ?? 0, green ?? 0, blue ?? 0),
    mimeType: 'image/png' as const,
    width: WIDTH,
    height: HEIGHT,
  }));
}

async function generateImages(
  prompt: string,
  provider: 'cloudflare' | 'development',
  reference?: ReferenceImage,
): Promise<GeneratedImage[]> {
  if (provider === 'cloudflare')
    return await cloudflareImages(prompt, reference);
  if (tablecardsDevelopmentMocksEnabled()) {
    if (prompt.toLowerCase().includes('[fail]'))
      fail(
        'PROVIDER_UNAVAILABLE',
        'The development provider failed as requested',
      );
    return deterministicImages();
  }
  fail('PROVIDER_UNAVAILABLE', 'Image generation is unavailable');
}

export const generate = action({
  args: {
    accessToken: v.string(),
    prompt: v.string(),
    idempotencyKey: v.string(),
    projectId: v.optional(v.string()),
    referenceImage: v.optional(
      v.object({
        bytes: v.bytes(),
        mimeType: v.union(v.literal('image/png'), v.literal('image/jpeg')),
      }),
    ),
    developmentMock: v.optional(v.boolean()),
  },
  returns: v.object({ batchId: v.string(), status: batchState }),
  handler: withBffAccountAction(
    tablecardsCustomerAuth,
    async (
      ctx,
      args: {
        accessToken: string;
        prompt: string;
        idempotencyKey: string;
        projectId?: string;
        referenceImage?: ReferenceImage;
        developmentMock?: boolean;
      },
      auth,
    ): Promise<{ batchId: string; status: BatchState }> => {
      const prompt = args.prompt.trim();
      if (args.referenceImage) validateReferenceImage(args.referenceImage);
      if (args.developmentMock && !tablecardsDevelopmentMocksEnabled())
        fail('FORBIDDEN', 'The test image provider is unavailable');
      const configuredProvider = process.env.TABLECARDS_AI_PROVIDER?.trim();
      if (
        !args.developmentMock &&
        configuredProvider !== 'development' &&
        configuredProvider !== 'cloudflare'
      )
        fail('PROVIDER_UNAVAILABLE', 'Image generation is unavailable');
      const provider =
        args.developmentMock || configuredProvider === 'development'
          ? ('development' as const)
          : ('cloudflare' as const);
      if (provider === 'development' && !tablecardsDevelopmentMocksEnabled())
        fail('PROVIDER_UNAVAILABLE', 'Image generation is unavailable');
      if (prompt.length < 3 || prompt.length > 400) {
        fail('INVALID_INPUT', 'Describe the background in 3 to 400 characters');
      }
      const resource = await resolveProjectResource(
        ctx,
        auth.accountId,
        args.projectId,
      );
      const access = await getAuthorizedProductAccess(
        client,
        args.accessToken,
        auth.accountId,
        resource,
      );
      requireProductWrites(access);
      const sourceBacked = providerProductAccess(access) !== undefined;
      const unitContext = productAccessContext(args.accessToken, sourceBacked);
      const unitGrant = access.unitGrants.find(
        (grant) => grant.unitType === UNIT_TYPE,
      );
      if (
        !unitGrant ||
        unitGrant.allowance < 1 ||
        (sourceBacked && !benefitEnabled(access, 'ai_backgrounds'))
      ) {
        fail('ENTITLEMENT_REQUIRED', 'No AI background batches are available');
      }
      const reusableAssetsEnabled = benefitEnabled(access, 'reusable_presets');
      if (!reusableAssetsEnabled && args.projectId === undefined) {
        fail(
          'INVALID_INPUT',
          'Open a saved event before generating event-only backgrounds',
        );
      }
      const sandboxAuthorization = pinSandboxJobAuthorization(
        access,
        resource?.resourceKey,
      );
      const startInput = {
        accountId: auth.accountId,
        userId: auth.userId,
        projectId: args.projectId,
        prompt,
        idempotencyKey: args.idempotencyKey,
        provider,
        ...(sandboxAuthorization ? { sandboxAuthorization } : {}),
        ...(args.referenceImage
          ? {
              referenceDigest: createHash('sha256')
                .update(new Uint8Array(args.referenceImage.bytes))
                .update(args.referenceImage.mimeType)
                .digest('hex'),
            }
          : {}),
      };
      const started = await ctx.runMutation(startReference, startInput);
      const batchInput = {
        accountId: auth.accountId,
        batchId: started.publicId,
      };
      const finishGeneratedBatch = async (
        reservationId: string,
        unitCommitConfirmed: boolean,
      ) => {
        if (!unitCommitConfirmed) {
          const canCommit =
            !sourceBacked ||
            (await ctx.runQuery(canCommitUnitsReference, {
              ...batchInput,
              reservationId,
            }));
          const settleInput = {
            reservationId,
            idempotencyKey: args.idempotencyKey,
          };
          const committed = canCommit
            ? await client.commitUnits(unitContext, settleInput)
            : await client.releaseUnits(unitContext, settleInput);
          if (
            sourceBacked &&
            (committed.reservation.id !== reservationId ||
              committed.reservation.unitType !== UNIT_TYPE ||
              committed.reservation.amount !== 1 ||
              committed.balance.accountId !== auth.accountId)
          ) {
            fail('CONFLICT', 'The AI unit confirmation does not match');
          }
          if (
            committed.reservation.state === 'expired' ||
            committed.reservation.state === 'released'
          ) {
            await ctx.runMutation(rejectUnitCommitReference, batchInput);
            return { batchId: started.publicId, status: 'failed' as const };
          }
          if (committed.reservation.state !== 'committed') {
            fail('CONFLICT', 'The AI unit reservation could not be completed');
          }
          await ctx.runMutation(confirmUnitCommitReference, batchInput);
        }
        const status = await ctx.runMutation(completeReference, batchInput);
        return { batchId: started.publicId, status };
      };
      const keepCompletionPending = async () => {
        try {
          const durableBatch = await ctx.runMutation(
            startReference,
            startInput,
          );
          if (
            durableBatch.status === 'ready' ||
            durableBatch.status === 'failed' ||
            durableBatch.unitCommitRejected
          ) {
            return { batchId: started.publicId, status: durableBatch.status };
          }
          await ctx.runMutation(markFailedReference, {
            ...batchInput,
            errorCode: 'AI_COMPLETION_PENDING',
          });
        } catch {
          // Durable outputs and the same idempotency key remain retryable even
          // when recording the recovery notice is itself interrupted.
        }
        return { batchId: started.publicId, status: 'generating' as const };
      };
      if (!started.created) {
        if (
          started.status === 'generating' &&
          !started.unitCommitRejected &&
          started.generatedAssetsPersisted &&
          started.reservationId
        ) {
          try {
            return await finishGeneratedBatch(
              started.reservationId,
              started.unitCommitConfirmed,
            );
          } catch {
            return await keepCompletionPending();
          }
        }
        return { batchId: started.publicId, status: started.status };
      }

      let reservationId: string | undefined;
      let outputsPersistenceStarted = false;
      const stored: Id<'_storage'>[] = [];
      try {
        const reservation = await client.reserveUnits(unitContext, {
          unitType: UNIT_TYPE,
          amount: 1,
          idempotencyKey: args.idempotencyKey,
          ...(sourceBacked && resource ? { resource } : {}),
        });
        if (reservation.reservation.state !== 'reserved')
          fail('CONFLICT', 'The AI unit reservation is unavailable');
        if (
          sourceBacked &&
          (reservation.reservation.unitType !== UNIT_TYPE ||
            reservation.reservation.amount !== 1 ||
            reservation.reservation.expiresAt <= Date.now() ||
            reservation.balance.accountId !== auth.accountId)
        ) {
          fail('CONFLICT', 'The AI unit reservation does not match');
        }
        reservationId = reservation.reservation.id;
        await ctx.runMutation(markGeneratingReference, {
          accountId: auth.accountId,
          batchId: started.publicId,
          reservationId,
        });
        if (sourceBacked)
          await resolveProjectResource(ctx, auth.accountId, args.projectId);
        const images = await generateImages(
          prompt,
          provider,
          args.referenceImage,
        );
        if (images.length !== 4) {
          fail(
            'PROVIDER_UNAVAILABLE',
            'The provider returned an incomplete batch',
          );
        }
        if (sourceBacked)
          await resolveProjectResource(ctx, auth.accountId, args.projectId);
        const assets = [];
        for (const image of images) {
          const storageId = await ctx.storage.store(
            new Blob([Uint8Array.from(image.bytes).buffer], {
              type: image.mimeType,
            }),
          );
          stored.push(storageId);
          assets.push({
            storageId,
            mimeType: image.mimeType,
            width: image.width,
            height: image.height,
          });
        }
        outputsPersistenceStarted = true;
        await ctx.runMutation(recordGeneratedReference, {
          ...batchInput,
          assets,
        });
        return await finishGeneratedBatch(reservationId, false);
      } catch {
        if (outputsPersistenceStarted) {
          // A mutation/commit can succeed remotely even if its response is lost.
          // Re-read durable state before choosing cleanup; an unavailable read
          // must preserve the potentially charged outputs for the next retry.
          let durableBatch: StartedBatch | undefined;
          try {
            durableBatch = await ctx.runMutation(startReference, startInput);
          } catch {
            // The next identical request will reconcile the durable batch.
          }
          if (
            durableBatch?.status === 'ready' ||
            durableBatch?.status === 'failed'
          ) {
            return { batchId: started.publicId, status: durableBatch.status };
          }
          if (
            durableBatch === undefined ||
            durableBatch.generatedAssetsPersisted
          ) {
            return await keepCompletionPending();
          }
        }
        for (const storageId of stored) await ctx.storage.delete(storageId);
        if (reservationId) {
          try {
            await client.releaseUnits(unitContext, {
              reservationId,
              idempotencyKey: args.idempotencyKey,
            });
          } catch {
            // Reservation expiry is the final safety net if BFF is unavailable.
          }
        }
        await ctx.runMutation(markFailedReference, {
          accountId: auth.accountId,
          batchId: started.publicId,
          errorCode: 'PROVIDER_UNAVAILABLE',
        });
        // A definitive, persisted failure is part of the operation protocol.
        // Returning its ID lets clients distinguish a fresh-attempt retry from
        // an uncertain network/commit response which must reuse the old key.
        return { batchId: started.publicId, status: 'failed' as const };
      }
    },
  ),
});
