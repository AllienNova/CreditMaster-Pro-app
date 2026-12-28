/**
 * The rent payments tracked for rent reporting. Card and loan payments are on
 * the credit report, not here, and the screen says so.
 */

import React, { useCallback, useEffect, useState } from "react";
import {
  Body,
  BulletList,
  bureauName,
  ChoiceGroup,
  EmptyPanel,
  ErrorPanel,
  Fact,
  formatDate,
  LinkRow,
  LoadingPanel,
  Note,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import { router } from "expo-router";
import {
  rentReportingApi,
  type RentPayment,
  type RentPaymentStatus,
  type RentReportingAccount,
} from "../../src/services/api/credit";

const DAY_MS = 24 * 60 * 60 * 1000;

const STATUS_LABELS: Record<RentPaymentStatus, string> = {
  on_time: "Paid",
  pending: "Due",
  late: "Late",
  missed: "Missed",
  partial: "Partial",
};

type Filter = "all" | RentPaymentStatus;

const FILTERS: readonly { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "pending", label: "Pending" },
  { value: "on_time", label: "On time" },
  { value: "late", label: "Late payments" },
  { value: "partial", label: "Part paid" },
  { value: "missed", label: "Missed payments" },
];

const HABITS = [
  "Set up autopay for at least the minimum payment.",
  "Put due dates in your calendar a few days early.",
  "Ask whether a due date can move closer to your payday.",
];

const calendarDay = (value: string): string => value.slice(0, 10);

const formatCents = (amount: number): string =>
  amount.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** Null unless both dates exist: an unpaid bill has nothing to measure to. */
function daysLate(payment: RentPayment): number | null {
  if (payment.status !== "late" || !payment.paidDate) return null;
  const due = Date.parse(calendarDay(payment.dueDate));
  const paid = Date.parse(calendarDay(payment.paidDate));
  if (Number.isNaN(due) || Number.isNaN(paid) || paid <= due) return null;
  return Math.round((paid - due) / DAY_MS);
}

function OnTimeSummary({ payments }: { payments: readonly RentPayment[] }) {
  const count = (status: RentPaymentStatus) =>
    payments.filter((payment) => payment.status === status).length;
  const settled = payments.filter((p) => p.status !== "pending").length;
  return (
    <Section title="Summary">
      <Fact
        label="Paid on time"
        value={
          settled > 0
            ? `${Math.round((count("on_time") / settled) * 100)}%`
            : "Nothing due yet"
        }
      />
      <Fact label="Not on time" value={String(settled - count("on_time"))} />
      <Fact label="Still to come" value={String(count("pending"))} />
    </Section>
  );
}

function PaymentCard({
  payment,
  property,
}: {
  payment: RentPayment;
  property: string;
}) {
  const late = daysLate(payment);
  return (
    <Section title={property}>
      <Fact label="Amount" value={formatCents(payment.amount)} />
      <Fact
        label="Status"
        value={STATUS_LABELS[payment.status] ?? payment.status}
      />
      <Fact
        label="Due date"
        value={formatDate(calendarDay(payment.dueDate)) || "Not recorded"}
      />
      {late !== null ? (
        <Note>{late === 1 ? "1 day late" : `${late} days late`}</Note>
      ) : null}
      <Note>
        {payment.reportedToCredit
          ? `Reported${
              payment.bureausReported?.length
                ? ` to ${payment.bureausReported.map(bureauName).join(", ")}`
                : ""
            }`
          : "Not yet reported"}
      </Note>
    </Section>
  );
}

export default function PaymentsScreen() {
  const [filter, setFilter] = useState<Filter>("all");
  const [data, setData] = useState<{
    payments: RentPayment[];
    accounts: RentReportingAccount[];
  } | null>(null);
  const [hasError, setHasError] = useState(false);

  const load = useCallback(async () => {
    setHasError(false);
    const response = await rentReportingApi.getPayments();
    if (!response.success || !response.data) {
      setHasError(true);
      return;
    }
    setData({
      payments: response.data.payments ?? [],
      accounts: response.data.accounts ?? [],
    });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const payments = data?.payments ?? [];
  const shown =
    filter === "all" ? payments : payments.filter((p) => p.status === filter);
  const propertyFor = (accountId: string): string =>
    data?.accounts.find((account) => account.id === accountId)
      ?.propertyAddress ?? "Rent";

  return (
    <Screen header={<ScreenHeader title="Rent payments" />}>
      <Body>
        The rent payments tracked for rent reporting. Card and loan payments are
        on your credit report.
      </Body>
      {hasError ? (
        <ErrorPanel
          message="We could not load your payment history."
          onRetry={() => void load()}
        />
      ) : null}
      {!hasError && !data ? (
        <LoadingPanel message="Loading your payment history..." />
      ) : null}
      {!hasError && data && payments.length === 0 ? (
        <EmptyPanel
          title="No payments are being reported yet"
          message="Rent reporting sends your rent payments to the credit bureaus. You cannot set it up in the app yet."
          actionLabel="See your bills"
          onAction={() => router.push("/financial/bills")}
        />
      ) : null}
      {!hasError && payments.length > 0 ? (
        <>
          <OnTimeSummary payments={payments} />
          <ChoiceGroup
            label="Show"
            options={FILTERS}
            value={filter}
            onChange={setFilter}
          />
          {shown.length === 0 ? (
            <Note>No payments match this filter.</Note>
          ) : (
            shown.map((payment) => (
              <PaymentCard
                key={payment.id}
                payment={payment}
                property={propertyFor(payment.accountId)}
              />
            ))
          )}
        </>
      ) : null}
      <Section title="Paying on time">
        <BulletList items={HABITS} />
        <LinkRow
          title="Your credit reports"
          detail="Where card and loan payments show"
          onPress={() => router.push("/reports")}
        />
      </Section>
    </Screen>
  );
}
