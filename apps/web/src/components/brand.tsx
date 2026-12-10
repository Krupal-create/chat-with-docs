import Image from "next/image";
import logo from "@/assets/logo.png";

/** The logo and the app's name. */
export function Brand({ nameClass = "" }: { nameClass?: string }) {
  return (
    <p className="flex items-center gap-3 font-semibold">
      <Image
        src={logo}
        alt=""
        className="h-8 w-auto shrink-0"
        sizes="64px"
        preload
      />
      <span className={nameClass}>Chat with your documents</span>
    </p>
  );
}
