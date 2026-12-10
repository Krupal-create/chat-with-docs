"use client";

import { useEffect, useState } from "react";
import { API_URL } from "@/lib/api";

type Status = "checking" | "connected" | "needs-keys" | "offline";

const MESSAGES: Record<Status, string> = {
  checking: "Checking the server…",
  connected: "Server connected.",
  "needs-keys": "Server connected. API keys are not set yet.",
  offline: "Can't reach the server.",
};

export function ApiStatus() {
  const [status, setStatus] = useState<Status>("checking");

  useEffect(() => {
    const controller = new AbortController();
    fetch(`${API_URL}/api/health`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Health check failed");
        const body: { configured: boolean } = await res.json();
        setStatus(body.configured ? "connected" : "needs-keys");
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus("offline");
      });
    return () => controller.abort();
  }, []);

  return (
    <p role="status" className="mt-8 text-sm text-stone-500">
      {MESSAGES[status]}
    </p>
  );
}
