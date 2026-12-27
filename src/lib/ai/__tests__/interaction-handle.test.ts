import { InteractionOwnershipError, openInteractionHandle, sealInteractionId } from "../interaction-handle";

const KEY = "api-key";

describe("interaction handles", () => {
  it("opens for the user it was sealed for, including ids that contain dots", () => {
    const handle = sealInteractionId("v1_a.b/c", "user-1", KEY);
    expect(openInteractionHandle(handle, "user-1", KEY)).toBe("v1_a.b/c");
  });

  const handle = sealInteractionId("abc", "user-1", KEY);
  it.each([
    ["another user", handle, "user-2", KEY],
    ["another key", handle, "user-1", "other-key"],
    ["a different id under the same signature", handle.replace("abc", "abd"), "user-1", KEY],
    ["a raw id", "abc", "user-1", KEY],
    ["an empty signature", "abc.", "user-1", KEY],
    ["an empty id", handle.slice(3), "user-1", KEY],
    ["an empty handle", "", "user-1", KEY],
  ])("refuses %s", (_case, value, userId, key) => {
    expect(() => openInteractionHandle(value, userId, key)).toThrow(InteractionOwnershipError);
  });
});
