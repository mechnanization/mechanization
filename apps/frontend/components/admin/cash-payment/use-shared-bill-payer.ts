'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import {
  type CitizenProfile,
  type CitizenProfilePayment,
  getCitizenProfile,
  getPaymentById,
} from '@/lib/api-client';
import { defaultPayer } from '@/lib/shared-bill-payer';
import { useStaffQuery } from '@/lib/use-staff-query';

/** Who pays a shared unit bill, and whose file the receipt prints. Moved out of the cash page unchanged (PAGE-08). */
export function useSharedBillPayer({
  payment,
  tenant,
  paymentId,
  base,
  token,
  citizenId,
  citizen,
}: {
  payment: CitizenProfilePayment | null;
  tenant: string;
  paymentId: string;
  base: string;
  token: string | null;
  citizenId: string;
  citizen: CitizenProfile | null;
}) {
  const t = useTranslations('counterPayment');
  /*
    A shared unit bill (0099, D5) is owed in full by everyone registered on the
    unit and paid by one of them, whom the receipt names; the server refuses a
    payment on it that names nobody (`SHARED_BILL_PAYER_REQUIRED`). This page
    never asked, so a shared bill could not be paid from a citizen's file at all
    (2026-10-27). Its debtors are read for such a bill only, and the choice
    starts on this file's citizen (`defaultPayer`).
  */
  const shared = Boolean(payment?.sharedUnit);
  const bill = useStaffQuery({
    queryKey: ['fee-payment', tenant, paymentId],
    queryFn: (tok) => getPaymentById(tenant, tok, paymentId),
    tenant,
    base,
    // No token, no read: an ordinary bill never asks.
    token: shared ? token : null,
    errorMessage: t('payersFailed'),
  });
  const debtors = bill.data?.sharedDebtors;
  const [paidBy, setPaidBy] = useState('');
  useEffect(() => {
    if (paidBy === '' && debtors && debtors.length > 0) setPaidBy(defaultPayer(debtors, citizenId));
  }, [debtors, paidBy, citizenId]);
  /** Another co-owner is paying: the receipt is theirs, rebuilt from their own file, read as soon as they are chosen. */
  const otherPayer = shared && paidBy !== '' && paidBy !== citizenId;
  const payerFile = useStaffQuery({
    queryKey: ['citizen-profile', tenant, paidBy],
    queryFn: (tok) => getCitizenProfile(tenant, tok, paidBy),
    tenant,
    base,
    token: otherPayer ? token : null,
    errorMessage: t('payerFileFailed'),
  });
  /** Whose file the receipt prints: the payer's, never another debtor's. Null while that file is being read. */
  const receiptCitizen = otherPayer ? (payerFile.data ?? null) : citizen;
  /** «سجّل الدفعة» waits for a payer, and for the file the receipt will name. */
  const payerBlocked = shared && (paidBy === '' || receiptCitizen === null);

  return { shared, bill, debtors, paidBy, setPaidBy, otherPayer, payerFile, receiptCitizen, payerBlocked };
}

export type SharedBillPayer = ReturnType<typeof useSharedBillPayer>;
