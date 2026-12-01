import { describe, expect, it } from "vitest";
import { parseDelimited, readRows, readTable } from "../src/web/room/importStories.ts";

// GitLab's issue export header, with made-up issues: multi-line descriptions, quotes and commas included.
const gitlab = [
  "ID,IID,Title,Description,Type,URL,State,Confidential,Locked,Milestone,Labels,Author,Author Username,Assignee,Assignee Username,Created At (UTC),Updated At (UTC),Closed At (UTC),Due Date,Start Date,Parent ID,Parent IID,Parent Title,Time Estimate,Time Spent,Weight",
  `101,3,Book a visit,"### Story

As a visitor, I want to pick a day, so I can ""book"" it.

- [ ] Days, times and prices show",Issue,https://gitlab.example.com/team/app/-/work_items/3,Open,No,No,Sprint 1,"",A Person,ap1,"","",2026-11-24 11:41:46,2026-11-30 14:50:36,,,,,,,,,`,
  `102,4,Old login page,"Done already.",Issue,https://gitlab.example.com/team/app/-/work_items/4,Closed,No,No,Sprint 1,"",A Person,ap1,"","",2026-11-24 12:10:00,2026-11-30 14:30:00,2026-11-29 10:00:00,,,,,,,,`,
  `103,8,"Tag posts, then publish",,Issue,https://gitlab.example.com/team/app/-/work_items/8,Open,No,No,Sprint 2,"priority::high, To Do",B Person,bp2,"","",2026-11-25 10:21:12,2026-11-30 14:46:36,,,,,,,,,8`,
  `104,11,Someday idea,,Issue,https://gitlab.example.com/team/app/-/work_items/11,Open,No,No,,"",B Person,bp2,"","",2026-11-26 04:16:57,2026-11-30 14:40:32,,,,,,,,,`,
].join("\n");

describe("readTable", () => {
  it("reads GitLab's export: #IID and title, milestone, link and description, leaving closed issues out", () => {
    const issue = (n: number) => `https://gitlab.example.com/team/app/-/work_items/${n}`;
    expect(readTable(gitlab)).toEqual({
      stories: [
        { title: "#3 Book a visit", sprint: "Sprint 1", url: issue(3), body: '### Story\n\nAs a visitor, I want to pick a day, so I can "book" it.\n\n- [ ] Days, times and prices show' },
        { title: "#8 Tag posts, then publish", sprint: "Sprint 2", url: issue(8) },
        { title: "#11 Someday idea", sprint: null, url: issue(11) },
      ],
      skipped: 1,
    });
  });

  it("reads a file that starts with a byte-order mark", () => {
    expect(readTable("\uFEFFTitle,IID\nSign in,3")?.stories).toEqual([{ title: "#3 Sign in", sprint: null }]);
  });

  it("gives up on text without a title column, so it can be read as plain lines", () => {
    expect(readTable("Sign in, then sign out\nReset password")).toBeNull();
  });
});

describe("readRows", () => {
  it("keeps the key and the longest cell from spreadsheet rows", () => {
    expect(readRows("PROJ-1\tSign in with GitHub\tTo Do\n\tReset password\t3")).toEqual(["PROJ-1 Sign in with GitHub", "Reset password"]);
  });
});

describe("parseDelimited", () => {
  it("handles quoted cells, doubled quotes and Windows line endings", () => {
    expect(parseDelimited('a,"b, ""c""\r\nd",e\r\nf,g', ",")).toEqual([["a", 'b, "c"\r\nd', "e"], ["f", "g"]]);
  });
});
