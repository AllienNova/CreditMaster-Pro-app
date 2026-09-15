import http from "node:http";

it("serves an intercepted HTTP request before environment teardown", async () => {
  const response = await new Promise<{
    status: number | undefined;
    body: string;
  }>((resolve, reject) => {
    http
      .get("http://localhost/api/financial/ai-insights", (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => {
          body += chunk;
        });
        response.on("error", reject);
        response.on("end", () => {
          resolve({ status: response.statusCode, body });
        });
      })
      .on("error", reject);
  });

  expect(response.status).toBe(200);
  expect(JSON.parse(response.body).data.healthScore).toBe(78);

  // Exercise a suite that leaves fake timers enabled for global cleanup.
  if (process.env.MSW_LIFECYCLE_TIMERS === "fake") {
    jest.useFakeTimers();
  }
});
