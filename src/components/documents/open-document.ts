/**
 * Opens one of the user's documents with a link that lasts five minutes.
 *
 * `document.url` is a seven-day link, so it must not reach a tab's address bar
 * or history. The tab opens before the request because browsers block a popup
 * that is opened after one.
 *
 * Resolves false when the file could not be opened.
 */
export async function openDocument(documentId: string): Promise<boolean> {
  const tab = window.open("", "_blank");
  if (!tab) return false;
  tab.opener = null;

  try {
    const response = await fetch(`/api/documents/${documentId}/download`);
    const link = response.ok
      ? ((await response.json()) as { url?: unknown })
      : null;
    if (typeof link?.url !== "string") throw new Error("no link");
    tab.location.href = link.url;
    return true;
  } catch {
    tab.close();
    return false;
  }
}
