import { describe, expect, it } from "vitest";
import { expireAway, HOST_GRACE_MS, markGone, moveHost, setHost, settleHosts, type Presence } from "../src/worker/hosts.ts";

const here = (since: number): Presence => ({ since, away: null });

describe("settleHosts", () => {
  it("makes the first person into an empty room its host", () => {
    expect(settleHosts([], undefined, { alice: here(1) }, new Set(["alice"]))).toEqual(["alice"]);
  });

  it("leaves things alone while a host is here or only just dropped off", () => {
    const present = { alice: { since: 1, away: 500 }, bob: here(2) };
    expect(settleHosts(["alice"], undefined, present, new Set(["bob"]))).toBeNull();
    expect(settleHosts([], "owner", { owner: here(3), bob: here(2) }, new Set(["owner", "bob"]))).toBeNull();
  });

  it("passes hosting to whoever's been here longest once the hosts have gone", () => {
    const present = { cat: here(30), bob: here(20), dan: here(10) };
    // Dan's been here longest but is offline (in their grace period, not hosting), so Bob takes over.
    expect(settleHosts(["alice"], undefined, present, new Set(["cat", "bob"]))).toEqual(["bob"]);
  });
});

describe("expireAway", () => {
  it("drops people once they've been away longer than the grace period", () => {
    const present = { alice: { since: 1, away: 1000 }, bob: here(2) };
    expect(expireAway(present, 1000 + HOST_GRACE_MS - 1)).toBeNull();
    expect(expireAway(present, 1000 + HOST_GRACE_MS)).toEqual({ bob: here(2) });
  });
});

describe("setHost", () => {
  it("adds and removes hosts, and ignores no-ops", () => {
    expect(setHost(["alice"], "bob", true)).toEqual(["alice", "bob"]);
    expect(setHost(["alice", "bob"], "alice", false)).toEqual(["bob"]);
    expect(setHost(["alice"], "alice", true)).toBeNull();
  });
});

describe("markGone", () => {
  it("starts the grace period for anyone marked here with no connection, after a restart", () => {
    expect(markGone({ alice: here(1), bob: here(2) }, new Set(["bob"]), 500)).toEqual({ alice: { since: 1, away: 500 }, bob: here(2) });
    expect(markGone({ bob: here(2) }, new Set(["bob"]), 500)).toBeNull();
  });
});

describe("moveHost", () => {
  it("carries hosting and time here over to someone's new id when they sign in", () => {
    expect(moveHost(["guest"], { guest: here(5), bob: here(9) }, "guest", "user_1")).toEqual({ hosts: ["user_1"], present: { bob: here(9), user_1: here(5) } });
    expect(moveHost(["alice"], { bob: here(9) }, "guest", "user_1")).toBeNull();
  });
});
