import assert from "node:assert/strict";
import test from "node:test";
import {
  findGroqKey,
  findKey,
  findProjectUrl,
  setEnvValues,
  testPublishableKey,
} from "./setup-lib.mjs";

const REF = "abcdefghijklmnopqrst";
const URL = `https://${REF}.supabase.co`;
const KEY = `sb_publishable_${"a".repeat(31)}`;

test("finds the project URL however it was pasted", () => {
  for (const text of [
    URL,
    `${URL}/rest/v1/`,
    `SUPABASE_URL=${URL}`,
    `https://supabase.com/dashboard/project/${REF}/settings`,
    `postgresql://postgres:pw@db.${REF}.supabase.co:5432/postgres`,
    `postgresql://postgres.${REF}:pw@aws-0.pooler.supabase.com:5432/postgres`,
    REF,
  ]) {
    assert.equal(findProjectUrl(text).value, URL, text);
  }
  assert.ok(findProjectUrl("hello").problem);
});

test("finds a key inside a pasted line", () => {
  assert.equal(findKey(` SUPABASE_KEY="${KEY}" `, "publishable").value, KEY);
});

test("explains a wrong, hidden or incomplete key", () => {
  assert.match(findKey(KEY, "secret").problem, /publishable key/);
  assert.match(findKey("sb_publishable_ab••••", "publishable").problem, /dots/);
  assert.match(findKey("sb_publishable_ab", "publishable").problem, /part/);
  assert.match(findKey("", "publishable").problem, /nothing/);
});

test("never accepts an old-style secret key as the public one", () => {
  const body = Buffer.from('{"role":"service_role"}').toString("base64url");
  assert.ok(findKey(`eyJh.${body}.sig`, "publishable").problem);
  assert.ok(findKey(`eyJh.${body}.sig`, "secret").value);
});

test("reports a rejected key", async () => {
  const reply = (status) => async () => new Response("", { status });
  assert.equal((await testPublishableKey(URL, KEY, reply(200))).value, KEY);
  assert.match(
    (await testPublishableKey(URL, KEY, reply(401))).problem,
    /rejected/,
  );
});

test("sets values, keeps other lines and drops connection strings", () => {
  const before =
    "﻿PORT=4000\r\nA=old\r\nX=postgresql://u:p@h\r\nA=again\r\nG=keep\r\n";
  assert.equal(
    setEnvValues(before, { A: "new", B: "added" }),
    "PORT=4000\nA=new\nG=keep\nB=added\n",
  );
});

test("finds a Groq key inside a pasted line", () => {
  const key = `gsk_${"a1".repeat(26)}`;
  assert.equal(findGroqKey(` GROQ_API_KEY="${key}"`).value, key);
  assert.match(findGroqKey("hello").problem, /gsk_/);
  assert.ok(findGroqKey("").problem);
});
