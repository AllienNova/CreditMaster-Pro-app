/**
 * Old address of the document screen. The real one, with the stored file,
 * its signed download link and delete, is /documents/[id].
 */

import React from "react";
import { Redirect, useLocalSearchParams, type Href } from "expo-router";

export default function DocumentRedirect() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const target = id ? `/documents/${encodeURIComponent(id)}` : "/documents";
  return <Redirect href={target as Href} />;
}
