/** The student loans tracked on the account, with totals over what is known. */

import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import {
  Body,
  EmptyPanel,
  ErrorPanel,
  ExternalLink,
  Fact,
  formatDollars,
  formatPercent,
  LinkRow,
  LoadingPanel,
  Screen,
  ScreenHeader,
  Section,
} from "../../src/components/credit/ScreenKit";
import {
  loanStatusLabel,
  loanTypeLabel,
} from "../../src/components/credit/studentLoanLabels";
import {
  studentLoansApi,
  summarizeLoans,
  type StudentLoan,
} from "../../src/services/api/studentLoans";

const amountOrGap = (amount: number | null): string =>
  amount === null ? "Not recorded" : formatDollars(amount);

const rateOrGap = (rate: number | null): string =>
  rate === null ? "Not recorded" : formatPercent(rate);

function LoanCard({ loan }: { loan: StudentLoan }) {
  const { id } = loan;
  return (
    <Section title={loan.servicer || "Servicer not recorded"}>
      <Fact label="Type" value={loanTypeLabel(loan.loanType)} />
      <Fact label="Balance" value={amountOrGap(loan.currentBalance)} />
      <Fact label="Interest rate" value={rateOrGap(loan.interestRate)} />
      <Fact label="Status" value={loanStatusLabel(loan.status)} />
      {id ? (
        <LinkRow
          title="View or edit"
          accessibilityLabel={`View or edit loan from ${loan.servicer}`}
          onPress={() => router.push(`/student-loans/${id}`)}
        />
      ) : null}
    </Section>
  );
}

function LoanSummary({ loans }: { loans: StudentLoan[] }) {
  const { loanCount, totalDebt, weightedInterestRate } = summarizeLoans(loans);
  const hasGap = loans.some((loan) => loan.currentBalance === null);
  return (
    <Section title="Summary">
      <Fact label="Loans tracked" value={String(loanCount)} />
      <Fact
        label={hasGap ? "Total of recorded balances" : "Total balance"}
        value={formatDollars(totalDebt)}
      />
      <Fact
        label="Average rate, weighted by balance"
        value={rateOrGap(weightedInterestRate)}
      />
    </Section>
  );
}

export default function StudentLoansScreen() {
  const [loans, setLoans] = useState<StudentLoan[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    const result = await studentLoansApi.getLoans();
    if (result.error) setError(result.error);
    else setLoans(result.data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const refresh = async () => {
    setIsRefreshing(true);
    await load();
    setIsRefreshing(false);
  };

  return (
    <Screen
      header={<ScreenHeader title="Student loans" />}
      refreshing={isRefreshing}
      onRefresh={() => void refresh()}
    >
      <Body>
        The loans tracked in your account. This is not a lookup of your federal
        loan records.
      </Body>
      {error ? (
        <View testID="student-loans-error">
          <ErrorPanel message={error} onRetry={() => void load()} />
        </View>
      ) : null}
      {!error && !loans ? (
        <View testID="student-loans-loading">
          <LoadingPanel message="Loading your loans..." />
        </View>
      ) : null}
      {!error && loans?.length === 0 ? (
        <View testID="student-loans-empty">
          <EmptyPanel
            title="No loans tracked yet"
            message="You cannot add a loan here yet. To see every federal loan you have, sign in at studentaid.gov."
            actionLabel="Open the student loan guide"
            onAction={() => router.push("/loans/programs")}
          />
          <ExternalLink
            title="Go to studentaid.gov"
            url="https://studentaid.gov/"
          />
        </View>
      ) : null}
      {!error && loans && loans.length > 0 ? (
        <>
          <LoanSummary loans={loans} />
          {loans.map((loan) => (
            <LoanCard key={loan.loanId} loan={loan} />
          ))}
        </>
      ) : null}
      <Section title="Tools">
        <LinkRow
          title="Student loan guide"
          detail="Your options for federal loans"
          icon="school-outline"
          onPress={() => router.push("/loans/programs")}
        />
        <LinkRow
          title="Loan calculator"
          detail="Work out a fixed monthly payment"
          icon="calculator-outline"
          onPress={() => router.push("/loans/calculator")}
        />
      </Section>
    </Screen>
  );
}
