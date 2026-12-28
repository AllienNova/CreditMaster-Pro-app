import { Redirect } from "expo-router";

/** Loans cannot be added yet: the server has no route to save one. The list says so. */
export default function AddStudentLoanScreen() {
  return <Redirect href="/student-loans" />;
}
