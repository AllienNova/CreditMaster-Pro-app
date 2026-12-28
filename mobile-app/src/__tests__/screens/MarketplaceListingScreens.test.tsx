/**
 * The marketplace screens that read a list. Each one must tell a failed read
 * from an empty list, and must not show ratings, odds or score gains.
 */
import React from "react";
import { Linking } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";

jest.mock("../../services/api/client", () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

import api from "../../services/api/client";
import { useMarketplaceStore } from "../../store/marketplaceStore";
import AttorneysScreen from "../../../app/marketplace/attorneys";
import CoachingScreen from "../../../app/marketplace/coaching";
import EducationScreen from "../../../app/marketplace/education";
import MonitoringServicesScreen from "../../../app/marketplace/monitoring-services";
import ServicesScreen from "../../../app/marketplace/services";
import TradelinesScreen from "../../../app/marketplace/tradelines";

const get = api.get as jest.Mock;
let answers: Record<string, unknown>;
let openURL: jest.SpyInstance;

const ok = (data: unknown) => ({ success: true, data });
const seller = {
  id: "s1",
  name: "Real Co",
  description: "What the company says",
  website: "https://realco.test",
  rating: 4.9,
  reviewCount: 1234,
  bbbRating: "A+",
  verified: true,
};

beforeEach(() => {
  useMarketplaceStore.getState().reset();
  answers = {};
  get.mockImplementation((endpoint: string) => {
    const key = Object.keys(answers).find((k) => endpoint.startsWith(k));
    return Promise.resolve(
      key ? answers[key] : { success: false, error: { message: "boom" } },
    );
  });
  openURL = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
});

const expectNoInvention = () => {
  for (const claim of [/4\.9/, /1,?234/, /BBB/, /verified/i, /apply/i, /book/i])
    expect(screen.queryByText(claim)).toBeNull();
};

describe.each([
  ["services", ServicesScreen, "credit_repair", /No credit repair services/],
  ["coaching", CoachingScreen, "coaching", /No coaching practices/],
  ["attorneys", AttorneysScreen, "legal", /No law firms/],
] as const)("%s", (_name, Screen, category, empty) => {
  it("shows loading, then the companies without their ratings", async () => {
    answers["/marketplace/providers"] = ok([seller]);
    render(<Screen />);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(await screen.findByText("Real Co")).toBeTruthy();
    expect(get.mock.calls[0][0]).toBe(
      `/marketplace/providers?category=${category}`,
    );
    expect(screen.getByText("What the company says")).toBeTruthy();
    expect(screen.getByText(/has not checked or endorsed/)).toBeTruthy();
    expect(screen.queryByText(empty)).toBeNull();
    expectNoInvention();
  });

  it("is empty when only sample companies are stored", async () => {
    answers["/marketplace/providers"] = ok([
      { ...seller, website: "https://real.example.com" },
    ]);
    render(<Screen />);
    expect(await screen.findByText(empty)).toBeTruthy();
    expect(screen.queryByText("Real Co")).toBeNull();
  });

  it("does not call a failed read empty, and tries again", async () => {
    render(<Screen />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText(empty)).toBeNull();
    answers["/marketplace/providers"] = ok([seller]);
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Real Co")).toBeTruthy();
  });
});

describe("the link to a company", () => {
  const press = async () =>
    fireEvent.press(
      await screen.findByRole("link", { name: /Visit the Real Co site/ }),
    );

  it("opens the site", async () => {
    answers["/marketplace/providers"] = ok([seller]);
    render(<AttorneysScreen />);
    await press();
    await act(async () => undefined);
    expect(openURL).toHaveBeenCalledWith("https://realco.test");
    expect(screen.queryByText("We could not open that page.")).toBeNull();
  });

  it("says so when the phone cannot open it", async () => {
    openURL.mockRejectedValue(new Error("no browser"));
    answers["/marketplace/providers"] = ok([seller]);
    render(<AttorneysScreen />);
    await press();
    expect(await screen.findByText("We could not open that page.")).toBeTruthy();
  });

  it.each([null, "http://realco.test"])(
    "is not offered for %s",
    async (website) => {
      answers["/marketplace/providers"] = ok([{ ...seller, website }]);
      render(<AttorneysScreen />);
      expect(
        await screen.findByText("No website is listed for Real Co."),
      ).toBeTruthy();
      expect(screen.queryByRole("link", { name: /Visit/ })).toBeNull();
    },
  );
});

it("offers a real way on when nothing is listed", async () => {
  answers["/marketplace/providers"] = ok([]);
  render(<ServicesScreen />);
  fireEvent.press(
    await screen.findByRole("link", { name: "Draft a dispute letter" }),
  );
  expect(router.push).toHaveBeenCalledWith("/dispute/create");
});

describe.each([
  ["education", EducationScreen, /No courses are listed/, /not load the courses/],
  [
    "monitoring",
    MonitoringServicesScreen,
    /No monitoring services are listed/,
    /not load monitoring services/,
  ],
] as const)("%s products", (category, Screen, empty, failure) => {
  const product = {
    id: "p1",
    providerId: "s1",
    name: "The Product",
    description: "Its description",
    category,
    price: 20,
    priceType: "monthly",
    features: { hours: 3 },
    rating: 4.9,
    reviewCount: 1234,
  };

  it("shows the seller, price and what is included", async () => {
    answers["/marketplace/products"] = ok([
      product,
      { ...product, id: "p2", name: "Bare", description: null, features: {} },
    ]);
    answers["/marketplace/providers"] = ok([seller]);
    render(<Screen />);
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(await screen.findByText("The Product")).toBeTruthy();
    expect(screen.getAllByLabelText("Sold by: Real Co")).toHaveLength(2);
    expect(screen.getAllByText("$20.00 a month")).toHaveLength(2);
    expect(screen.getByText("Hours: 3")).toBeTruthy();
    expect(screen.getByText("Not stated")).toBeTruthy();
    expectNoInvention();
  });

  it("is empty when no listed company sells one", async () => {
    answers["/marketplace/products"] = ok([product]);
    answers["/marketplace/providers"] = ok([]);
    render(<Screen />);
    expect(await screen.findByText(empty)).toBeTruthy();
  });

  it("reports a failure and tries again", async () => {
    answers["/marketplace/products"] = ok([product]);
    render(<Screen />);
    expect(await screen.findByText(failure)).toBeTruthy();
    expect(screen.queryByText(empty)).toBeNull();
    answers["/marketplace/providers"] = ok([seller]);
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("The Product")).toBeTruthy();
  });
});

describe("tradelines", () => {
  const line = {
    id: "t1",
    providerId: "s1",
    creditLimit: 5000,
    ageMonths: 30,
    utilization: 0,
    price: 300,
    bureausReporting: ["Equifax", "Experian"],
    estimatedScoreImpact: 45,
    available: true,
  };

  it("shows the account and no score gain, purchase or promise", async () => {
    answers["/marketplace/tradelines"] = ok([line]);
    answers["/marketplace/providers"] = ok([seller]);
    render(<TradelinesScreen />);
    expect(await screen.findByText("Sold by Real Co")).toBeTruthy();
    for (const fact of [
      "Price: $300.00",
      "Credit limit: $5,000.00",
      "Account age: 2 years 6 months",
      "Utilization: 0%",
      "Seller says it reports to: Equifax, Experian",
    ])
      expect(screen.getByLabelText(fact)).toBeTruthy();
    expect(screen.queryByText(/45/)).toBeNull();
    expect(screen.queryByText(/purchase|buy/i)).toBeNull();
    expect(screen.queryByText("Sold out")).toBeNull();
  });

  it("says what it does not know", async () => {
    answers["/marketplace/tradelines"] = ok([{ id: "t2", providerId: "s1" }]);
    answers["/marketplace/providers"] = ok([seller]);
    render(<TradelinesScreen />);
    expect(await screen.findByText("Sold out")).toBeTruthy();
    expect(screen.getAllByText("Not stated")).toHaveLength(5);
  });

  it("warns before anything is listed", async () => {
    answers["/marketplace/tradelines"] = ok([]);
    answers["/marketplace/providers"] = ok([]);
    render(<TradelinesScreen />);
    expect(await screen.findByText(/No tradelines are listed yet/)).toBeTruthy();
    expect(screen.getByText(/It may do nothing/)).toBeTruthy();
  });

  it("reports a failure and tries again", async () => {
    render(<TradelinesScreen />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText(/No tradelines are listed/)).toBeNull();
    answers["/marketplace/tradelines"] = ok([line]);
    answers["/marketplace/providers"] = ok([seller]);
    fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Sold by Real Co")).toBeTruthy();
  });
});
