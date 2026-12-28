import { documentMimeType, fileToBase64, readImageFile } from "../read-file";

const file = (name: string, type: string, text = "hello") => new File([text], name, { type });

describe("read-file", () => {
  it("names a CSV as one whatever the system calls it", () => {
    expect(documentMimeType(file("a.CSV", "application/vnd.ms-excel"))).toBe("text/csv");
    expect(documentMimeType(file("a.txt", "text/plain"))).toBe("text/plain");
    expect(documentMimeType(file("statement", ""))).toBe("application/pdf");
  });

  it("gives the bytes without the data: prefix", async () => {
    expect(await fileToBase64(file("a.png", "image/png"), "failed")).toBe(btoa("hello"));
    expect(await readImageFile(file("a.png", "image/png"))).toEqual({
      mimeType: "image/png",
      base64Data: btoa("hello"),
    });
  });

  it("refuses a type it cannot use, by name", async () => {
    await expect(readImageFile(file("a.gif", "image/gif"))).rejects.toThrow("a.gif can't be used");
  });

  it("reports a file that cannot be read", async () => {
    jest.spyOn(FileReader.prototype, "readAsDataURL").mockImplementation(function (this: FileReader) {
      this.onerror?.(new ProgressEvent("error") as ProgressEvent<FileReader>);
    });
    await expect(fileToBase64(file("a.png", "image/png"), "a.png could not be read")).rejects.toThrow(
      "a.png could not be read",
    );
  });
});
