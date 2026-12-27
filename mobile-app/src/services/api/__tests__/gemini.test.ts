import { geminiApi } from "../gemini";
import { api } from "../client";

jest.mock("../client", () => ({
  api: {
    post: jest.fn(),
    get: jest.fn(),
  },
}));

describe("mobile geminiApi client", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("reads which tools are switched on", async () => {
    await geminiApi.getAvailability();
    expect(api.get).toHaveBeenCalledWith("/ai/gemini/status");
  });

  it("posts to /ai/gemini/analyze-document", async () => {
    (api.post as jest.Mock).mockResolvedValue({ success: true, data: {} });
    await geminiApi.analyzeDocument({
      mimeType: "application/pdf",
      base64Data: "abc",
      fileName: "bill.pdf",
    });
    expect(api.post).toHaveBeenCalledWith("/ai/gemini/analyze-document", {
      mimeType: "application/pdf",
      base64Data: "abc",
      fileName: "bill.pdf",
    });
  });

  it("posts grounded research and polls status by ID", async () => {
    (api.post as jest.Mock).mockResolvedValue({ success: true, data: {} });
    (api.get as jest.Mock).mockResolvedValue({ success: true, data: {} });

    await geminiApi.runResearch({ query: "PSLF rules" });
    expect(api.post).toHaveBeenCalledWith("/ai/gemini/research", {
      query: "PSLF rules",
    });

    await geminiApi.getDeepResearchStatus("deep/1");
    expect(api.get).toHaveBeenCalledWith("/ai/gemini/research/deep%2F1");
  });
});
