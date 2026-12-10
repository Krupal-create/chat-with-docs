"use client";

import { useState, type InputHTMLAttributes } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/icons";

/** A password box with an eye that shows or hides what was typed. */
export function PasswordField({
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <input
        {...props}
        type={shown ? "text" : "password"}
        // Browsers ignore "off" for passwords, but not this.
        autoComplete="new-password"
        autoCapitalize="none"
        spellCheck={false}
        className={`${className} pr-13`}
      />
      <button
        type="button"
        aria-label={shown ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center rounded-lg text-dusk transition-colors hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-signal"
        onClick={() => setShown(!shown)}
      >
        {shown ? <EyeOffIcon /> : <EyeIcon />}
      </button>
    </div>
  );
}
