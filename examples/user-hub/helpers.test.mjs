import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSendArgs,
  classifySendResult,
  dispatchHubRequest,
  renderBroadcastTemplate,
  tailCleanLines,
  validateAddress,
} from "./helpers.js";

test("validateAddress accepts clean addresses and rejects flags or traversal", () => {
  assert.equal(validateAddress("t7"), "t7");
  assert.equal(validateAddress("box-1/t12"), "box-1/t12");
  for (const bad of ["", "--force", "-x", "../t1", "t1;rm -rf /", "has space"]) {
    assert.throws(() => validateAddress(bad));
  }
});

test("tailCleanLines strips ANSI/OSC sequences and trims trailing empty padding", () => {
  const raw = "\x1b[32m✓ Passed\x1b[0m\r\n\x1b]7501;state=done\x07Line 2\n\n\nLine 3   \n\n";
  assert.deepEqual(tailCleanLines(raw, 5), ["✓ Passed", "Line 2", "", "Line 3"]);
});

test("renderBroadcastTemplate expands single-pass without double-expanding substituted values", () => {
  const out = renderBroadcastTemplate("Hi {name} in {space}", {
    name: "{space}-bot",
    space: "Compass",
    address: "t1",
  });
  assert.equal(out, "Hi {space}-bot in Compass");
});

test("classifySendResult parses structured hc JSON errors and timeout draft cancellations", () => {
  const blocked = classifySendResult(
    9,
    "",
    '{"error":{"kind":"blocked","message":"t1 is blocked (permission)"}}',
  );
  assert.equal(blocked.status, "skipped_blocked");
  assert.equal(blocked.skipped, true);

  const mismatch = classifySendResult(
    10,
    "",
    '{"error":{"kind":"status_mismatch","message":"t1 is working, not idle"}}',
  );
  assert.equal(mismatch.status, "skipped_busy");
  assert.equal(mismatch.skipped, true);

  const draftTimeout = classifySendResult(1, "", "command timed out after 6500ms", { timedOut: true });
  assert.equal(draftTimeout.status, "skipped_draft");
  assert.equal(draftTimeout.skipped, true);

  const peerUnreachable = classifySendResult(
    1,
    "",
    "remote-box: unreachable for 43h (cannot reach user@remote-box: ssh: connect to host remote-box port 22: Connection timed out)",
  );
  assert.equal(peerUnreachable.status, "error");
  assert.equal(peerUnreachable.skipped, false);
  assert.equal(peerUnreachable.ok, false);
});

test("broadcast caps per-machine concurrency while supporting >16 targets", async () => {
  let inFlight = 0;
  let peak = 0;
  const fakeHc = async () => {
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await new Promise((r) => setTimeout(r, 5));
    inFlight -= 1;
    return { code: 0, stdout: '{"ok":true}', stderr: "" };
  };
  const targets = Array.from({ length: 20 }, (_, i) => ({ address: `peer-a/t${i}`, name: `Agent${i}`, space: "Ops" }));
  const res = await dispatchHubRequest({ id: "b-cap", type: "broadcast", template: "ping", targets }, fakeHc);
  assert.equal(res.sentCount, 20);
  assert.equal(res.results.length, 20);
  assert.ok(peak <= 4, `expected peak concurrency <= 4, got ${peak}`);
});

test("broadcast runs in parallel, isolates bad/throwing/timed-out targets, and never passes --force", async () => {
  const calls = [];
  const fakeHc = async (args) => {
    calls.push([...args]);
    assert.ok(!args.includes("--force"));
    const target = args[args.length - 2];
    if (target === "t2") {
      return { code: 9, stdout: "", stderr: '{"error":{"kind":"blocked","message":"t2 is blocked"}}' };
    }
    if (target === "t3") {
      throw new Error("command timed out after 6500ms");
    }
    return { code: 0, stdout: '{"ok":true}', stderr: "" };
  };
  const res = await dispatchHubRequest(
    {
      id: "b1",
      type: "broadcast",
      template: "Hi {name} in {space}: run tests",
      targets: [
        { address: "--bad", name: "Evil", space: "X" },
        { address: "t1", name: "Nova", space: "Compass" },
        { address: "t2", name: "Atlas", space: "Field Notes" },
        { address: "t3", name: "Drafting", space: "Ops" },
        { address: "t1", name: "Dup", space: "Compass" },
      ],
    },
    fakeHc,
  );
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0], ["send", "--json", "--", "t1", "Hi Nova in Compass: run tests"]);
  assert.equal(res.sentCount, 1);
  assert.equal(res.skippedCount, 2);
  assert.equal(res.results.length, 4);
  assert.equal(res.results[0].status, "error");
  assert.equal(res.results[1].status, "sent");
  assert.equal(res.results[2].status, "skipped_blocked");
  assert.equal(res.results[3].status, "skipped_draft");
});

test("reply and relay_send preserve literal {name}/{space} code tokens without template corruption", async () => {
  const calls = [];
  const fakeHc = async (args) => {
    calls.push([...args]);
    assert.ok(!args.includes("--force"));
    if (args[0] === "read") {
      return { code: 0, stdout: "\x1b[36mBuilding...\x1b[0m\nAllow npm test? [y/N]\n\n", stderr: "" };
    }
    return { code: 0, stdout: "", stderr: "" };
  };

  const peek = await dispatchHubRequest({ id: "p1", type: "peek", address: "t4", lines: 6 }, fakeHc);
  assert.equal(peek.ok, true);
  assert.deepEqual(peek.lines, ["Building...", "Allow npm test? [y/N]"]);

  const codeSnippet = "const {space} = obj; console.log(`{name}`);";
  const rep = await dispatchHubRequest({ id: "r0", type: "reply", address: "t4", message: codeSnippet }, fakeHc);
  assert.equal(rep.ok, true);
  assert.equal(calls[calls.length - 1][calls[calls.length - 1].length - 1], codeSnippet);

  const rel = await dispatchHubRequest(
    { id: "r1", type: "relay_send", toAddress: "t9", fromName: "Nova", message: codeSnippet },
    fakeHc,
  );
  assert.equal(rel.ok, true);
  assert.equal(calls[calls.length - 1][calls[calls.length - 1].length - 1], `[From Nova]\n${codeSnippet}`);
  assert.deepEqual(buildSendArgs("t9", "ok", { onlyIf: "idle" }), ["send", "--json", "--if", "idle", "--", "t9", "ok"]);
});
