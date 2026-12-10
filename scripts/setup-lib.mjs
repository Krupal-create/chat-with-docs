// The parts of `npm run setup` that don't talk to the person.

/** Finds the project URL, even in a dashboard link or connection string. */
export function findProjectUrl(text) {
  const match =
    text.match(/([a-z0-9]{20})\.supabase\.(?:co|com)/) ??
    text.match(/\/project\/([a-z0-9]{20})/) ??
    text.match(/postgres\.([a-z0-9]{20})\b/) ??
    text.trim().match(/^([a-z0-9]{20})$/);
  if (match) return { value: `https://${match[1]}.supabase.co` };
  return {
    problem: "that isn't a project URL. It looks like https://abcd.supabase.co",
  };
}

function jwtRole(key) {
  try {
    return JSON.parse(Buffer.from(key.split(".")[1], "base64url")).role;
  } catch {
    return undefined;
  }
}

/** Finds a key in pasted text. `kind` is "publishable" or "secret". */
export function findKey(text, kind) {
  if (/[•●…*]/.test(text)) {
    return {
      problem:
        "the key is hidden behind dots. Click its copy button in Supabase.",
    };
  }
  const other = kind === "secret" ? "publishable" : "secret";

  const key = text.match(new RegExp(`sb_${kind}_[\\w-]+`))?.[0];
  if (key) {
    return key.length >= `sb_${kind}_`.length + 25
      ? { value: key }
      : { problem: "only part of the key was copied. Use the copy button." };
  }

  // Supabase's older keys are long and start with eyJ.
  const legacy = text.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/)?.[0];
  if (legacy) {
    const wanted = kind === "secret" ? "service_role" : "anon";
    if (jwtRole(legacy) === wanted) return { value: legacy };
    return { problem: `that is a different key. We need the ${wanted} key.` };
  }

  if (text.includes(`sb_${other}_`)) {
    return { problem: `that is the ${other} key. We need the ${kind} key.` };
  }
  if (!text.trim()) return { problem: "nothing was pasted." };
  return { problem: `that isn't a key. It should start with sb_${kind}_` };
}

async function testKey(url, route, key, fetchFn) {
  let res;
  try {
    res = await fetchFn(`${url}${route}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return {
      problem: `can't reach ${url}. Check your internet, and that the URL is right. If it is wrong, press Ctrl+C and start again.`,
    };
  }
  if (res.ok) return { value: key };
  if (res.status === 401 || res.status === 403) {
    return {
      problem: `Supabase rejected this key for ${url}. Copy it again from that same project.`,
    };
  }
  return {
    problem: `Supabase answered with error ${res.status}. If the project is paused or still starting, wait a minute and paste again.`,
  };
}

export const testPublishableKey = (url, key, fetchFn = fetch) =>
  testKey(url, "/auth/v1/settings", key, fetchFn);

// Listing users only works with the secret key, so it proves the key is real.
export const testSecretKey = (url, key, fetchFn = fetch) =>
  testKey(url, "/auth/v1/admin/users?page=1&per_page=1", key, fetchFn);

/** Finds a Groq key in pasted text. */
export function findGroqKey(text) {
  const key = text.match(/gsk_[A-Za-z0-9]{20,}/)?.[0];
  if (key) return { value: key };
  if (!text.trim()) return { problem: "nothing was pasted." };
  return { problem: "that isn't a Groq key. It starts with gsk_" };
}

export async function testGroqKey(key, fetchFn = fetch) {
  let res;
  try {
    res = await fetchFn("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return { problem: "can't reach Groq. Check your internet." };
  }
  if (res.ok) return { value: key };
  if (res.status === 401)
    return { problem: "Groq refused this key. Make a new one and copy it." };
  return { problem: `Groq answered with error ${res.status}. Try again.` };
}

/** Returns .env text with the given values set and every other line kept. */
export function setEnvValues(text, values) {
  const lines = text
    .replace(/﻿/g, "")
    .trimEnd()
    .split(/\r?\n/)
    // A database connection string contains a password and is never needed.
    .filter((line) => !/postgres(ql)?:\/\//.test(line));
  for (const [name, value] of Object.entries(values)) {
    const isThis = (line) => line.startsWith(`${name}=`);
    const first = lines.findIndex(isThis);
    if (first === -1) {
      lines.push(`${name}=${value}`);
      continue;
    }
    lines[first] = `${name}=${value}`;
    for (let i = lines.length - 1; i > first; i--) {
      if (isThis(lines[i])) lines.splice(i, 1);
    }
  }
  return `${lines.join("\n")}\n`;
}
