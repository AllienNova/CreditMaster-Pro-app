/**
 * The subscription link: what the webhook may trust about which user a Stripe
 * subscription belongs to (ADR-0016).
 */
import { parseSubscriptionLink, planLinkMetadata } from "../subscription-link";

const USER = "3f2c8a1e-9b7d-4c3a-8e21-5f6a7b8c9d0e";

describe("planLinkMetadata", () => {
  it("writes the kind, the user, the plan and the interval, as strings", () => {
    expect(
      planLinkMetadata({ userId: USER, planId: "pro", interval: "month" }),
    ).toEqual({ kind: "plan", userId: USER, planId: "pro", interval: "month" });
  });
});

describe("parseSubscriptionLink", () => {
  it("reads back what planLinkMetadata wrote", () => {
    expect(
      parseSubscriptionLink(
        planLinkMetadata({ userId: USER, planId: "family", interval: "year" }),
      ),
    ).toEqual({ kind: "plan", userId: USER });
  });

  it("reads a bare userId as a plan: the shape before the link existed", () => {
    expect(parseSubscriptionLink({ userId: USER })).toEqual({
      kind: "plan",
      userId: USER,
    });
  });

  it("finds no link in missing or empty metadata", () => {
    expect(parseSubscriptionLink(null)).toBeNull();
    expect(parseSubscriptionLink(undefined)).toBeNull();
    expect(parseSubscriptionLink({})).toBeNull();
  });

  it("refuses a user id that is not a UUID", () => {
    expect(
      parseSubscriptionLink({ kind: "plan", userId: "user_1" }),
    ).toBeNull();
    expect(parseSubscriptionLink({ userId: "user_1" })).toBeNull();
  });

  it("never reads an unknown kind as a plan, even with a user id", () => {
    expect(parseSubscriptionLink({ kind: "gift", userId: USER })).toBeNull();
  });
});
