import React from "react";
import { router } from "expo-router";
import { EmptyPanel, ErrorPanel } from "./ScreenKit";
import type { WriteFailure } from "./writeFailure";

export function WriteFailurePanel({ failure }: { failure: WriteFailure }) {
  return failure.needsProfile ? (
    <EmptyPanel
      title="Your profile is not complete"
      message={failure.message}
      actionLabel="Open your profile"
      onAction={() => router.push("/settings/profile")}
    />
  ) : (
    <ErrorPanel message={failure.message} />
  );
}
