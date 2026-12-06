import { Injectable } from '@nestjs/common';
import {
  EASTERN_DIGITS,
  LATIN_DIGITS,
  citizenDisplayName,
  isOverdueOn,
  municipalToday,
  normalizeDigits,
  type FeeAssessment,
  type ParcelDues,
  type ParcelDuesBill,
} from '@mechanization/shared-schemas';
import { TenantContextService } from '../../../infrastructure/context/tenant-context.service';
import { tenantSchemaRef } from '../../../infrastructure/prisma/tenant-schema-ref';
import { withConnectionRetry } from '../../../infrastructure/prisma/with-connection-retry';
import { parcelChargesOf, parcelShareOf, type ParcelChargeRow } from './parcel-dues';
import { openCreditBalances } from './citizen-credit-balance';

interface OpenBillRow {
  id: string;
  /** Null on a shared unit bill (0099); its debtors are counted in `debtorCount`. */
  citizenId: string | null;
  debtorCount: number;
  title: string;
  amount: unknown;
  paidAmount: unknown;
  dueDate: Date;
  status: 'UNPAID' | 'OVERDUE' | 'PENDING_REVIEW';
  assessment: FeeAssessment | null;
  firstName: string | null;
  middleName: string | null;
  lastName: string | null;
  residence: string | null;
}

/** Owed and not yet settled — the statuses `CorrectionBillsService` reads as open. */
const OPEN = ['UNPAID', 'OVERDUE', 'PENDING_REVIEW'];

/**
 * «ما المستحق على العقار» — what is still owed on one رقم العقار.
 *
 * Asked before a براءة ذمّة, and above all when an owner has died or sold: the
 * debt follows the property (the user's guidance of 2026-10-07), so the answer
 * is every open bill with a line on the parcel — whoever's file it sits on, an
 * estate's, a tenant's, an archived owner's — and the part of each that is the
 * parcel's: exactly, by its open charges on the parcel, on a bill with charges
 * (`parcelChargesOf`, BF-14), else by its lines (`parcelShareOf`), for a bill
 * raised before 0129. Bills that name no unit are listed apart, for the
 * people the register has on the parcel today. Read-only; it writes nothing and
 * certifies nothing.
 */
@Injectable()
export class ParcelDuesService {
  constructor(private readonly tenantContext: TenantContextService) {}

  private get db() {
    return this.tenantContext.prisma;
  }

  private get S() {
    return tenantSchemaRef(this.tenantContext.schemaName);
  }

  async dues(asked: string): Promise<ParcelDues> {
    const S = this.S;
    /*
      Compared digit-normalised on both sides. A card's رقم العقار — and the
      bill lines copied from it — are stored as typed, so «٤٢٠» would otherwise
      miss «420» and answer a false «لا شيء مستحق». The argument is normalised
      here, not by each caller: the HTTP route's schema does it, but a
      براءة ذمة's approval passes the card's own value, and a raw «٤٢٠» there
      matched nothing and certified a parcel that owes (review of PR #122).
    */
    const propertyNumber = normalizeDigits(asked.trim());
    const [linked, unlinkedRows] = await Promise.all([
      withConnectionRetry(() =>
        this.db.$queryRaw<OpenBillRow[]>`
          SELECT p.id, p."citizenId", p.title, p.amount, p."paidAmount", p."dueDate",
                 p."paymentStatus"::text AS status, p.assessment,
                 u."firstName", u."middleName", u."lastName", u.residence::text AS residence,
                 (SELECT count(*)::int FROM ${S}citizen_payment_debtors d WHERE d."paymentId" = p.id) AS "debtorCount"
            FROM ${S}citizen_payments p
            -- LEFT: a shared unit bill (0099) has no citizen and is owed on this parcel all the same.
            -- Joined, a براءة ذمة would certify a parcel whose shared bill is unpaid.
            LEFT JOIN ${S}users u ON u.id = p."citizenId"
           WHERE p."paymentStatus"::text = ANY(${OPEN}::text[])
             AND (
               CASE WHEN jsonb_typeof(p.assessment -> 'lines') = 'array'
                    THEN EXISTS (
                      SELECT 1
                        FROM jsonb_array_elements(p.assessment -> 'lines') AS line
                       WHERE translate(btrim(line ->> 'propertyNumber'), ${EASTERN_DIGITS}, ${LATIN_DIGITS})
                             = ${propertyNumber}
                    )
                    ELSE false
               END
               -- A charge (0129) on the parcel, whatever the bill's lines say: a unit charge's own
               -- line, or one of a person-level charge's units (BF-14).
               OR EXISTS (
                 SELECT 1
                   FROM ${S}fee_charges c
                  WHERE c."billId" = p.id
                    AND (
                      translate(btrim(c.line ->> 'propertyNumber'), ${EASTERN_DIGITS}, ${LATIN_DIGITS}) = ${propertyNumber}
                      OR CASE WHEN jsonb_typeof(c.line -> 'units') = 'array'
                              THEN EXISTS (
                                SELECT 1
                                  FROM jsonb_array_elements(c.line -> 'units') AS unit
                                 WHERE translate(btrim(unit ->> 'propertyNumber'), ${EASTERN_DIGITS}, ${LATIN_DIGITS})
                                       = ${propertyNumber}
                              )
                              ELSE false
                         END
                    )
               )
             )
           ORDER BY p."dueDate" ASC, p.id
        `,
      ),
      /*
        The people on the parcel today: a current card with this رقم العقار, or
        an open spell in a building on it. Only their bills that name no unit —
        every bill that does is either above or not this parcel's.
      */
      withConnectionRetry(() =>
        this.db.$queryRaw<OpenBillRow[]>`
          WITH holders AS (
            SELECT r."citizenId"
              FROM ${S}property_entries e
              JOIN ${S}registrations r ON r.id = e."registrationId"
             WHERE translate(btrim(e."propertyNumber"), ${EASTERN_DIGITS}, ${LATIN_DIGITS}) = ${propertyNumber}
               AND e."endedAt" IS NULL
            UNION
            SELECT o."citizenId"
              FROM ${S}unit_occupancies o
              JOIN ${S}units un ON un.id = o."unitId"
              JOIN ${S}buildings b ON b.id = un."buildingId"
             WHERE translate(btrim(b."parcelNumber"), ${EASTERN_DIGITS}, ${LATIN_DIGITS}) = ${propertyNumber}
               AND o."toDate" IS NULL
          )
          SELECT p.id, p."citizenId", p.title, p.amount, p."paidAmount", p."dueDate",
                 p."paymentStatus"::text AS status, p.assessment,
                 u."firstName", u."middleName", u."lastName", u.residence::text AS residence,
                 0 AS "debtorCount"
            FROM ${S}citizen_payments p
            -- A citizen's own bills only: a shared unit bill always names its unit, so it is listed above.
            JOIN holders h ON h."citizenId" = p."citizenId"
            JOIN ${S}users u ON u.id = p."citizenId"
           WHERE p."paymentStatus"::text = ANY(${OPEN}::text[])
             -- CASE, not OR: Postgres may evaluate either side of an OR first,
             -- and jsonb_array_length fails on a non-array.
             AND CASE WHEN jsonb_typeof(p.assessment -> 'lines') = 'array'
                      THEN jsonb_array_length(p.assessment -> 'lines') = 0
                      ELSE true
                 END
           ORDER BY p."dueDate" ASC, p.id
        `,
      ),
    ]);

    /*
      The found bills' charges, every status (a penalty stands where its charge does, paid
      or not), each with what is still owed on it: its amount less its allocations, which
      sum to what payments settled (BF-13; a reversal is a negative row).
    */
    const chargeRows =
      linked.length === 0
        ? []
        : await withConnectionRetry(() =>
            this.db.$queryRaw<Array<ParcelChargeRow & { billId: string }>>`
              SELECT c.id, c."billId", c.kind::text AS kind, c.status::text AS status, c."periodKey",
                     c.line, c."penaltyOfChargeId",
                     GREATEST(c.amount - COALESCE((SELECT sum(a.amount) FROM ${S}payment_allocations a
                                                    WHERE a."chargeId" = c.id), 0), 0)::float8 AS owed
                FROM ${S}fee_charges c
               WHERE c."billId" = ANY(${linked.map((row) => row.id)}::uuid[])
               ORDER BY c."periodKey", c."raisedAt", c.id
            `,
          );
    const chargesOf = new Map<string, ParcelChargeRow[]>();
    for (const charge of chargeRows) {
      const list = chargesOf.get(charge.billId) ?? [];
      list.push(charge);
      chargesOf.set(charge.billId, list);
    }

    const now = new Date();
    const base = (row: OpenBillRow) => ({
      paymentId: row.id,
      citizenId: row.citizenId,
      citizenName: row.citizenId ? citizenDisplayName(row, { middleName: false }) : null,
      sharedDebtorCount: row.citizenId ? null : row.debtorCount,
      title: row.title,
      dueDate: row.dueDate.toISOString(),
      // OVERDUE is derived, as everywhere: a stored status lags the calendar.
      paymentStatus:
        row.status === 'UNPAID' && isOverdueOn(row.dueDate, municipalToday(now)) ? ('OVERDUE' as const) : row.status,
      remaining: Math.max(Number(row.amount) - Number(row.paidAmount), 0),
    });

    const bills: ParcelDuesBill[] = linked.flatMap((row) => {
      const bill = base(row);
      const charges = chargesOf.get(row.id);
      // A bill with charges is read by them, exactly (BF-14); one from before 0129 by its lines.
      if (charges) {
        const here = parcelChargesOf(charges, propertyNumber);
        return here ? [{ ...bill, ...here }] : [];
      }
      const part = parcelShareOf(row.assessment, propertyNumber);
      if (!part) return [];
      return [
        {
          ...bill,
          onParcel: part.wholeBill ? bill.remaining : Math.round(bill.remaining * part.share),
          unitCodes: part.unitCodes,
          wholeBill: part.wholeBill,
          charges: [],
        },
      ];
    });
    // A bill found on the parcel is never also «unlinked», even when its parcel's charges are paid.
    const found = new Set(linked.map((row) => row.id));
    const unlinked = unlinkedRows.filter((row) => !found.has(row.id)).map(base);

    // A credit is the person's, not the parcel's (BF-74): shown beside what they owe, never netted off it.
    const names = new Map<string, string>();
    for (const bill of [...bills, ...unlinked]) {
      if (bill.citizenId && bill.citizenName) names.set(bill.citizenId, bill.citizenName);
    }
    const credits = await openCreditBalances(this.db, S, [...names.keys()]);
    const openCredits = [...credits].flatMap(([citizenId, balances]) =>
      balances.map((entry) => ({ citizenId, citizenName: names.get(citizenId)!, ...entry })),
    );

    return {
      propertyNumber,
      total: bills.reduce((sum, bill) => sum + bill.onParcel, 0),
      bills,
      unlinked,
      unlinkedTotal: unlinked.reduce((sum, bill) => sum + bill.remaining, 0),
      openCredits,
    };
  }
}
