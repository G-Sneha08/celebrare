"use client";

import { Copy, Check } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

type CopyEventUrlProps = {
  slug: string;
};

export function CopyEventUrl({ slug }: CopyEventUrlProps) {
  const [copied, setCopied] = useState(false);

  async function copyUrl() {
    const url = `${window.location.origin}/events/${slug}`;

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      try {
        const input = document.createElement("textarea");
        input.value = url;
        input.setAttribute("readonly", "");
        input.style.position = "fixed";
        input.style.opacity = "0";
        document.body.append(input);
        input.select();
        const didCopy = document.execCommand("copy");
        input.remove();

        if (!didCopy) {
          throw new Error("Clipboard access is unavailable in this browser.");
        }

        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      } catch {
        toast.error("Could not copy the event URL. Please copy it manually.");
      }
    }
  }

  return (
    <button
      aria-label={copied ? "Event URL copied" : "Copy event URL"}
      className="copy-event-url"
      onClick={copyUrl}
      title={copied ? "Copied" : "Copy event URL"}
      type="button"
    >
      {copied ? <Check aria-hidden="true" size={14} /> : <Copy aria-hidden="true" size={14} />}
      {copied ? "Copied" : "Copy URL"}
    </button>
  );
}
