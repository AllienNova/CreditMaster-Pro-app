/**
 * Investment API E2E Tests
 *
 * The analysis endpoints describe one person's holdings, so without a session
 * every method is refused, in JSON.
 */

describe("Investment API", () => {
  const ENDPOINTS = [
    "/api/investments/allocation-analysis",
    "/api/investments/portfolio-analysis",
    "/api/investments/comprehensive-analysis",
  ];

  ENDPOINTS.forEach((url) => {
    (["GET", "POST"] as const).forEach((method) => {
      it(`${method} ${url} is refused without a session`, () => {
        cy.request({
          method,
          url,
          ...(method === "POST" && { body: { holdings: [] } }),
          failOnStatusCode: false,
        }).then((resp) => {
          expect(resp.status).to.eq(401);
          expect(resp.headers["content-type"]).to.include("application/json");
          expect(resp.body).to.have.property("error");
        });
      });
    });
  });
});
