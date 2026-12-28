/** One tracked student loan: read it, correct it, or stop tracking it. */

import React, { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Button } from "../../src/components/Button";
import {
  ErrorPanel,
  Fact,
  Field,
  formatDate,
  formatDollars,
  formatPercent,
  LoadingPanel,
  Note,
  NumberField,
  parseAmount,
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
  type StudentLoan,
  type UpdateLoanInput,
} from "../../src/services/api/studentLoans";

const MAX_INTEREST_RATE = 100;

const amountOrGap = (amount: number | null): string =>
  amount === null ? "Not recorded" : formatDollars(amount);

function LoanFacts({ loan }: { loan: StudentLoan }) {
  return (
    <Section title={loan.servicer || "Servicer not recorded"}>
      <Fact label="Type" value={loanTypeLabel(loan.loanType)} />
      <Fact label="Status" value={loanStatusLabel(loan.status)} />
      <Fact label="Balance" value={amountOrGap(loan.currentBalance)} />
      <Fact
        label="Amount first borrowed"
        value={amountOrGap(loan.originalPrincipal)}
      />
      <Fact
        label="Interest rate"
        value={
          loan.interestRate === null
            ? "Not recorded"
            : formatPercent(loan.interestRate)
        }
      />
      <Fact
        label="Paid out"
        value={formatDate(loan.originationDate) || "Not recorded"}
      />
    </Section>
  );
}

function LoanEditor({
  loan,
  loanKey,
  onSaved,
  onCancel,
}: {
  loan: StudentLoan;
  loanKey: string;
  onSaved: (loan: StudentLoan) => void;
  onCancel: () => void;
}) {
  const [servicer, setServicer] = useState(loan.servicer);
  const [balance, setBalance] = useState(String(loan.currentBalance ?? ""));
  const [rate, setRate] = useState(String(loan.interestRate ?? ""));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const currentBalance = parseAmount(balance);
  const interestRate = parseAmount(rate);
  const isValid =
    servicer.trim() !== "" &&
    currentBalance !== null &&
    interestRate !== null &&
    interestRate <= MAX_INTEREST_RATE;

  const save = async () => {
    if (!isValid || isSaving) return;
    const changes: UpdateLoanInput = {
      servicer: servicer.trim(),
      currentBalance,
      interestRate,
    };
    setIsSaving(true);
    setError(null);
    const result = await studentLoansApi.updateLoan(loanKey, changes);
    setIsSaving(false);
    if (result.data) onSaved(result.data);
    else setError(result.error ?? "We could not save your changes.");
  };

  return (
    <Section title="Correct this loan">
      <Field label="Servicer" value={servicer} onChangeText={setServicer} />
      <NumberField
        label="Balance ($)"
        value={balance}
        onChangeText={setBalance}
      />
      <NumberField
        label="Interest rate (%)"
        value={rate}
        onChangeText={setRate}
      />
      <Note>
        This changes what is tracked here. It does not change your loan.
      </Note>
      {error ? <ErrorPanel message={error} /> : null}
      <Button
        title="Save changes"
        disabled={!isValid}
        loading={isSaving}
        onPress={() => void save()}
      />
      <Button title="Cancel" variant="ghost" onPress={onCancel} />
    </Section>
  );
}

export default function StudentLoanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loan, setLoan] = useState<StudentLoan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    setLoan(null);
    const result = await studentLoansApi.getLoan(id ?? "");
    if (result.data) setLoan(result.data);
    else setError(result.error ?? "We could not load that loan.");
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async () => {
    const result = await studentLoansApi.deleteLoan(id ?? "");
    if (result.success) router.replace("/student-loans");
    else Alert.alert("Loan not removed", result.error);
  };

  const confirmRemove = () =>
    Alert.alert(
      "Stop tracking this loan?",
      "It is removed from Fynvita. The loan itself does not change, and you still owe it.",
      [
        { text: "Keep it", style: "cancel" },
        {
          text: "Stop tracking",
          style: "destructive",
          onPress: () => void remove(),
        },
      ],
    );

  return (
    <Screen header={<ScreenHeader title="Student loan" />}>
      {error ? (
        <ErrorPanel message={error} onRetry={() => void load()} />
      ) : null}
      {!error && !loan ? <LoadingPanel message="Loading the loan..." /> : null}
      {loan && isEditing ? (
        <LoanEditor
          loan={loan}
          loanKey={id ?? ""}
          onCancel={() => setIsEditing(false)}
          onSaved={(saved) => {
            setLoan(saved);
            setIsEditing(false);
          }}
        />
      ) : null}
      {loan && !isEditing ? (
        <>
          <LoanFacts loan={loan} />
          <Button
            title="Correct this loan"
            onPress={() => setIsEditing(true)}
          />
          <Button
            title="Stop tracking"
            variant="outline"
            onPress={confirmRemove}
          />
        </>
      ) : null}
    </Screen>
  );
}
