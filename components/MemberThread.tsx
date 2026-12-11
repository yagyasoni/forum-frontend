"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMemberLoading, useMember } from "@/lib/member";
import { useHydrated } from "./MemberBits";
import { SignInButton } from "./SignInDialog";
import ThreadView from "./ThreadView";
import { getMemberThread } from "@/lib/api";
import type { ThreadDetail } from "@/lib/types";

/**
 * A thread the site's server could not read: it is members-only (How To), or it does not exist.
 * The server never sees the member's login, so the member's own browser asks for it instead.
 */
export default function MemberThread({ id }: { id: string }) {
  const member = useMember();
  const checking = useMemberLoading();
  const hydrated = useHydrated();
  // The answer is kept with who asked for what, so a sign-in or another id starts as "loading" again.
  const wanted = `${id}|${member?.email}`;
  const [loaded, setLoaded] = useState<{ key: string; data: ThreadDetail | null }>({ key: "", data: null });
  const data = loaded.key === wanted ? loaded.data : undefined; // undefined = still loading

  useEffect(() => {
    if (!member) return;
    let active = true;
    getMemberThread(id)
      .then((result) => active && setLoaded({ key: wanted, data: result }))
      .catch(() => active && setLoaded({ key: wanted, data: null }));
    return () => {
      active = false;
    };
  }, [id, wanted]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!hydrated || checking || (member && data === undefined)) return <div className="h-64 animate-pulse rounded-lg bg-line" />;
  if (member && data) return <ThreadView data={data} />;

  return (
    <div className="card px-6 py-12 text-center">
      <p className="font-medium">Thread not found</p>
      <p className="mt-1 text-sm text-muted">
        {member ? "It may have been removed." : "It may have been removed, or it is for members only."}
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {!member && <SignInButton className="btn-primary">Sign in</SignInButton>}
        <Link href="/" className={member ? "btn-primary" : "btn-ghost"}>
          Back to Home
        </Link>
      </div>
    </div>
  );
}
