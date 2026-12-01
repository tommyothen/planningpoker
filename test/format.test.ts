import { describe, expect, it } from "vitest";
import { tally } from "../src/web/format.ts";

describe("tally", () => {
  it("lists each card once, lowest first, counting repeats", () => {
    expect(tally(["8", "5", "?", "5", "13"])).toEqual([["5", 2], ["8", 1], ["13", 1], ["?", 1]]);
  });
});
