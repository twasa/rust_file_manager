import { describe, expect, it } from "vitest";
import {
  doesDirChangeAffectPanes,
  normalizeDirMatchKey,
} from "./dirWatchMatch";

describe("dirWatchMatch", () => {
  it("normalizes Windows and POSIX directory keys consistently", () => {
    expect(normalizeDirMatchKey("D:\\Projects\\Demo\\")).toBe(
      "d:/projects/demo"
    );
    expect(normalizeDirMatchKey("d:/projects/demo")).toBe("d:/projects/demo");
    expect(normalizeDirMatchKey("C:\\")).toBe("c:/");
    expect(normalizeDirMatchKey("c:/")).toBe("c:/");
    expect(normalizeDirMatchKey("/")).toBe("/");
    expect(normalizeDirMatchKey("/Users/dev/docs/")).toBe("/Users/dev/docs");
    expect(normalizeDirMatchKey("")).toBe("");
  });

  it("matches changed directories against open panes (case-insensitive on Windows)", () => {
    expect(
      doesDirChangeAffectPanes(
        ["D:/Work/Archive"],
        ["d:\\work\\archive\\", "D:/Other"]
      )
    ).toBe(true);

    expect(
      doesDirChangeAffectPanes(["D:/Work/Other"], ["D:/Work/Archive"])
    ).toBe(false);

    expect(doesDirChangeAffectPanes([], ["D:/Work/Archive"])).toBe(false);
    expect(doesDirChangeAffectPanes(["D:/Work/Archive"], [])).toBe(false);
  });
});
