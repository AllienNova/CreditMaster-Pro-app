import { Suspense } from "react";
import { Metadata } from "next";
import SignUpForm from "@/components/auth/SignUpForm";

export const metadata: Metadata = {
  title: "Sign Up | Fynvita",
  description: "Create your Fynvita account - Your Financial Vitality",
};

function SignUpLoadingSkeleton() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-lg p-8 w-full max-w-md animate-pulse border border-gray-100 dark:border-slate-700">
        <div className="h-8 bg-gray-200 dark:bg-slate-700 rounded w-1/2 mx-auto mb-8"></div>
        <div className="space-y-4">
          <div className="h-12 bg-gray-200 dark:bg-slate-700 rounded-lg"></div>
          <div className="h-12 bg-gray-200 dark:bg-slate-700 rounded-lg"></div>
          <div className="h-12 bg-gray-200 dark:bg-slate-700 rounded-lg"></div>
          <div className="h-12 bg-gray-200 dark:bg-slate-700 rounded-lg"></div>
        </div>
      </div>
    </div>
  );
}

export default function SignUpPage() {
  return (
    <main className="min-h-screen bg-gray-50 dark:bg-slate-900 flex items-center justify-center p-4">
      <Suspense fallback={<SignUpLoadingSkeleton />}>
        <SignUpForm />
      </Suspense>
    </main>
  );
}
