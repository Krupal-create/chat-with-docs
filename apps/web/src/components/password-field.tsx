"use client";

import {
  useState,
  useSyncExternalStore,
  type InputHTMLAttributes,
} from "react";
import { EyeIcon, EyeOffIcon } from "@/components/icons";

/** Whether this browser can hide the letters of a plain text box. */
function useCanMask() {
  return useSyncExternalStore(
    () => () => {},
    () => CSS.supports("-webkit-text-security", "disc"),
    () => true,
  );
}

/**
 * A password box with an eye that shows or hides what was typed.
 *
 * Where the browser allows, it is a text box with its letters hidden, so
 * browsers don't offer to make up or save a password. Elsewhere it is an
 * ordinary password box.
 */
export function PasswordField({
  className = "",
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  const [shown, setShown] = useState(false);
  const canMask = useCanMask();
  return (
    <div className="relative">
      <input
        {...props}
        type={shown || canMask ? "text" : "password"}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
        data-form-type="other"
        className={`${className} pr-13 ${canMask && !shown ? "[-webkit-text-security:disc]" : ""}`}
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
