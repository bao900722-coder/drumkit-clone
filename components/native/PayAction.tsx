"use client";

// The Studio buy button on /pricing/. Until /api/pay/status answers, it stays
// a disabled button (never a link into an unverified checkout); once the
// backend reports the buyer already holds the unlock, the button becomes the
// unlocked confirmation; when sales are closed or keys are not bound, the
// button is hidden (P30: nothing that looks like it works but does not).
import { useEffect, useState } from "react";

type PayStatus = { keysBound?: boolean; ready?: boolean; entitled?: boolean; publicSales?: boolean };

export default function PayAction({ href, label }: { href: string; label: string }) {
  const [status, setStatus] = useState<PayStatus | null>(null);
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: PayStatus | null) => { if (alive) setStatus(data ?? {}); })
      .catch(() => { if (alive) setStatus({}); });
    return () => { alive = false; };
  }, []);

  if (status === null) {
    return <button type="button" className="ss-primary" disabled aria-busy="true">{label}</button>;
  }
  if (status.publicSales === false) return null;
  if (status.entitled) {
    return <p className="hint">Studio unlocked — 24-bit WAV export is yours on this browser.</p>;
  }
  if (!status.ready || !status.keysBound) return null;
  return <a className="ss-primary" href={href}>{label}</a>;
}
