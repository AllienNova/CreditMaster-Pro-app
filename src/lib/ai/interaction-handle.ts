/**
 * Per-user handles for conversations stored at Google.
 *
 * Every user's requests go out under one API key, so Google cannot tell whose
 * stored conversation an id belongs to: whoever holds an id could continue or
 * read it. Clients therefore never see or send the raw id. They hold a handle
 * signed for one user, which needs no storage and works on every instance.
 */

import { createHmac, timingSafeEqual } from "crypto";

const KEY_PURPOSE = "fynvita/interaction-handle/v1";

export class InteractionOwnershipError extends Error {
  constructor(message = "This conversation could not be found") {
    super(message);
    this.name = "InteractionOwnershipError";
  }
}

/** Handles last as long as the API key: the conversations do not outlive it either. */
function signature(interactionId: string, userId: string, apiKey: string): string {
  const key = createHmac("sha256", apiKey).update(KEY_PURPOSE).digest();
  return createHmac("sha256", key)
    .update(JSON.stringify([userId, interactionId]))
    .digest("base64url");
}

export function sealInteractionId(interactionId: string, userId: string, apiKey: string): string {
  return `${interactionId}.${signature(interactionId, userId, apiKey)}`;
}

export function openInteractionHandle(handle: string, userId: string, apiKey: string): string {
  const split = handle.lastIndexOf(".");
  if (split <= 0) throw new InteractionOwnershipError();

  const interactionId = handle.slice(0, split);
  const given = Buffer.from(handle.slice(split + 1));
  const expected = Buffer.from(signature(interactionId, userId, apiKey));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new InteractionOwnershipError();
  }
  return interactionId;
}
