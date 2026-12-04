// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { BillingMethodReplacement } from './billingMethodReplacement';
import * as paddle from './paddleCheckout';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('shows zero-charge consent, rejects a payable result, and confirms only from server evidence', async () => {
  const bffSiteUrl = 'https://bff-dev.example.invalid';
  const clientToken = 'test_method_fixture_token_0001';
  const handoff = {
    orderId: 'account_payment_method_fixture_1',
    environmentKey: 'tablecards-development',
    proof: 'a'.repeat(43),
  };
  const transactionId = `txn_${'r'.repeat(26)}`;
  let outcome: Parameters<paddle.OpenPaddleCheckout>[3] | undefined;
  let amount = 100;
  let readback: ((response: Response) => void) | undefined;
  const transfer = vi.fn<typeof fetch>(async (_url, init) => {
    if (init?.method === 'POST')
      return Response.json({
        state: 'ready',
        mode: 'sandbox',
        dueMinor: amount,
        providerTransactionId: transactionId,
      });
    if (!outcome) return Response.json({ state: 'available' });
    return new Promise((resolve) => {
      readback = resolve;
    });
  });
  vi.stubGlobal('fetch', transfer);
  const open = vi
    .spyOn(paddle, 'openPaddleCheckout')
    .mockImplementation(async (_mode, _token, _id, callback) => {
      outcome = callback;
    });
  render(
    <BillingMethodReplacement
      {...{ bffSiteUrl, clientToken, handoff }}
      paddleMode="sandbox"
    />,
  );
  const button = await screen.findByRole('button', {
    name: 'Continue to Paddle',
  });
  expect(screen.getByText(/^No charge today/u)).toBeTruthy();
  expect(
    screen.getAllByText('Test mode. Use a Paddle test card.'),
  ).toHaveLength(1);
  expect(transfer).toHaveBeenCalledTimes(1);
  expect(open).not.toHaveBeenCalled();

  fireEvent.click(button);
  await screen.findByText(/could not verify the form/u);
  expect(open).not.toHaveBeenCalled();
  amount = 0;
  fireEvent.click(button);
  await waitFor(() =>
    expect(open).toHaveBeenCalledExactlyOnceWith(
      'sandbox',
      clientToken,
      transactionId,
      expect.any(Function),
    ),
  );
  expect(transfer.mock.calls[1]).toEqual([
    expect.any(URL),
    expect.objectContaining({
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
    }),
  ]);
  act(() => outcome?.('completed'));
  expect(
    screen.queryByText('Paddle confirmed the replacement payment method.'),
  ).toBeNull();
  await waitFor(() => expect(readback).toBeTypeOf('function'));
  await act(async () => readback?.(Response.json({ state: 'completed' })));
  expect(
    screen.getByText('Paddle confirmed the replacement payment method.'),
  ).toBeTruthy();
});
