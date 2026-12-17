"use client";

// One dialog for the whole app. Any button that needs an account calls open().
// Real auth: email/password via POST /api/auth/login; Google via POST /api/auth/google.
// An admin account gets one more step: a 6-digit code sent by email (POST /api/auth/otp/verify).

import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Loader2, ShieldCheck, X } from "lucide-react";
import Logo from "./Logo";
import ProfileForm from "./ProfileForm";
import {
  IS_MOCK,
  putProfile,
  resendSignInCode,
  signInEmail,
  signInGoogle,
  verifySignInCode,
  type CodeNeeded,
  type SignedIn,
} from "@/lib/api";
import { DEMO_ADMIN_EMAIL, DEMO_CODE } from "@/lib/admin-mock";
import { applyScores } from "@/lib/live";
import { useMemberRefresh } from "@/lib/member";

const SignInContext = createContext<() => void>(() => {});

export const useSignIn = () => useContext(SignInContext);

type Step = "choose" | "password" | "code" | "setup";

const RESEND_WAIT = 60; // seconds; the server refuses a new code sooner than this

export function SignInProvider({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const refresh = useMemberRefresh();
  const [step, setStep] = useState<Step>("choose");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // The admin code step: the token from the first step, the typed code, and the resend countdown.
  const [otpToken, setOtpToken] = useState("");
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [resent, setResent] = useState(false);

  const clear = useCallback(() => {
    setStep("choose");
    setEmail("");
    setPassword("");
    setError(null);
    setOtpToken("");
    setCode("");
    setResendIn(0);
    setResent(false);
  }, []);

  const open = useCallback(() => {
    clear();
    ref.current?.showModal();
  }, [clear]);

  // Count the resend wait down, one second at a time.
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  /** After the first step: an admin goes to the code screen, a new member to setup, anyone else is in. */
  function afterFirstStep(result: SignedIn | CodeNeeded) {
    if ("otpRequired" in result) {
      setOtpToken(result.otpToken);
      setCode("");
      setError(null);
      setResent(false);
      setResendIn(RESEND_WAIT);
      setStep("code");
      return;
    }
    applyScores(result.scores); // scores the server corrected while merging this browser's votes
    if (!result.hasProfile) {
      setStep("setup");
    } else {
      refresh();
      close();
    }
  }

  const close = useCallback(() => ref.current?.close(), []);

  // Load Google Identity Services if a client ID is configured.
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID) return;
    if (document.getElementById("gsi-script")) return;
    const script = document.createElement("script");
    script.id = "gsi-script";
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    document.head.appendChild(script);
  }, []);

  async function handleGoogleClick() {
    if (IS_MOCK) {
      // Prototype: no Google window, the sample Google member is signed in.
      setSubmitting(true);
      setError(null);
      try {
        afterFirstStep(await signInGoogle("prototype"));
      } finally {
        setSubmitting(false);
      }
      return;
    }
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    if (!clientId) {
      setError("Google sign-in is not configured for this environment.");
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const google = (window as any).google;
    if (!google?.accounts?.id) {
      setError("Google Identity Services failed to load. Please try again.");
      return;
    }
    setSubmitting(true);
    setError(null);
    let resetTimeout: ReturnType<typeof setTimeout>;
    google.accounts.id.initialize({
      client_id: clientId,
      use_fedcm_for_prompt: false,
      callback: async (response: { credential: string }) => {
        clearTimeout(resetTimeout);
        setError(null); // finishing after the time limit still signs in, so drop the "timed out" note
        try {
          afterFirstStep(await signInGoogle(response.credential));
        } catch (err: unknown) {
          setError(err instanceof Error ? err.message : "Google sign-in failed.");
        } finally {
          setSubmitting(false);
        }
      },
    });

    // renderButton renders an invisible button and programmatically clicks it,
    // which opens the Google popup — the only flow that works on http://localhost.
    const container = document.createElement("div");
    container.style.display = "none";
    document.body.appendChild(container);
    google.accounts.id.renderButton(container, { type: "standard" });
    const btn = container.querySelector("div[role=button]") as HTMLElement | null;
    if (btn) {
      btn.click();
    } else {
      google.accounts.id.prompt();
    }
    setTimeout(() => {
      if (container.parentNode) document.body.removeChild(container);
    }, 5000);

    // Reset the button if the member never finishes (closed the popup, etc). 60 seconds leaves time
    // to type a Google password and a two-step code; 20 seconds cut people off mid sign-in.
    resetTimeout = setTimeout(() => {
      setSubmitting(false);
      setError("Google sign-in timed out or was cancelled. Please try again.");
    }, 60000);
  }

  async function submitPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      afterFirstStep(await signInEmail(email.trim(), password));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Invalid email or password.");
    } finally {
      setSubmitting(false);
    }
  }

  async function submitCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (code.length !== 6 || submitting) return;
    setSubmitting(true);
    setError(null);
    setResent(false);
    try {
      const result = await verifySignInCode(otpToken, code);
      applyScores(result.scores);
      refresh(); // an admin gets a default username, so there is no setup step
      close();
    } catch (err: unknown) {
      setCode("");
      setError(err instanceof Error && err.message.includes(" ") ? err.message : "That code is not right. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function resendCode() {
    if (resendIn > 0 || submitting) return;
    setError(null);
    try {
      await resendSignInCode(otpToken);
      setCode("");
      setResent(true);
      setResendIn(RESEND_WAIT);
    } catch (err: unknown) {
      setError(err instanceof Error && err.message.includes(" ") ? err.message : "Could not send a new code. Try again.");
    }
  }

  return (
    <SignInContext.Provider value={open}>
      {children}
      <dialog
        ref={ref}
        onClick={(e) => {
          if (e.target === ref.current) close();
        }}
        onClose={clear}
        className="m-auto w-[min(92vw,420px)] rounded-2xl border border-line bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/50"
      >
        <div className="p-6">
          <div className="flex items-start justify-between gap-4">
            <Logo size={40} />
            <button
              type="button"
              onClick={close}
              aria-label="Close"
              className="rounded-md p-1 text-muted hover:bg-bg hover:text-fg"
            >
              <X size={18} />
            </button>
          </div>

          {step === "choose" && (
            <>
              <h2 className="mt-4 text-lg font-semibold tracking-tight">Sign in to AuditProRx Community</h2>
              <p className="mt-1 text-sm leading-6 text-muted">
                Posting, commenting, and liking need an account. Reading is always free.
              </p>

              <div className="mt-5 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleGoogleClick}
                  disabled={submitting}
                  className="btn-ghost h-10 inline-flex items-center justify-center gap-2"
                >
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : null}
                  Continue with Google
                </button>
                <button
                  type="button"
                  onClick={() => { setError(null); setStep("password"); }}
                  className="btn-primary h-10"
                >
                  Continue with AuditProRx
                </button>
                {error && <p className="text-center text-xs text-rose-600 dark:text-rose-400">{error}</p>}
              </div>
            </>
          )}

          {step === "password" && (
            <>
              <h2 className="mt-4 text-lg font-semibold tracking-tight">Sign in with AuditProRx</h2>
              <p className="mt-1 text-sm leading-6 text-muted">Use the email and password of your AuditProRx account.</p>

              <form onSubmit={submitPassword} className="mt-5 flex flex-col gap-3">
                <label className="block">
                  <span className="text-xs font-medium">Email</span>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@pharmacy.com"
                    autoComplete="email"
                    className="input mt-1.5"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium">Password</span>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    className="input mt-1.5"
                  />
                </label>
                {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
                <button type="submit" disabled={submitting} className="btn-primary mt-1 h-10">
                  {submitting ? "Signing in…" : "Sign in"}
                </button>
                {IS_MOCK && (
                  <p className="rounded-md bg-bg px-3 py-2 text-xs leading-5 text-muted">
                    Prototype: any email and password signs in as a member. Use{" "}
                    <button type="button" onClick={() => { setEmail(DEMO_ADMIN_EMAIL); setPassword("prototype"); }} className="cursor-pointer font-medium text-fg underline">
                      {DEMO_ADMIN_EMAIL}
                    </button>{" "}
                    to sign in as an admin.
                  </p>
                )}
              </form>

              <button
                type="button"
                onClick={() => { setStep("choose"); setError(null); }}
                className="mt-4 inline-flex cursor-pointer items-center gap-1 text-xs text-muted hover:text-fg"
              >
                <ArrowLeft size={13} /> Other sign-in options
              </button>
            </>
          )}

          {step === "code" && (
            <>
              <h2 className="mt-4 flex items-center gap-2 text-lg font-semibold tracking-tight">
                <ShieldCheck size={18} className="text-accent" /> Enter your sign-in code
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted">
                Admin accounts need one more step. We emailed a 6-digit code to{" "}
                <span className="font-medium text-fg">{email.trim() || "the address on your AuditProRx account"}</span>. It
                works for 10 minutes.
              </p>

              <form onSubmit={submitCode} className="mt-5 flex flex-col gap-3">
                <label className="block">
                  <span className="text-xs font-medium">6-digit code</span>
                  <input
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                      setError(null);
                    }}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    placeholder="000000"
                    aria-label="6-digit code"
                    className="input mt-1.5 h-11 text-center font-mono text-lg tracking-[0.4em]"
                  />
                </label>
                {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
                {resent && !error && <p className="text-xs text-accent">A new code is on its way.</p>}
                <button type="submit" disabled={submitting || code.length !== 6} className="btn-primary mt-1 h-10">
                  {submitting ? "Checking…" : "Verify and sign in"}
                </button>
                {IS_MOCK && (
                  <p className="rounded-md bg-bg px-3 py-2 text-xs leading-5 text-muted">
                    Prototype: no email is sent. The code is <span className="font-mono font-medium text-fg">{DEMO_CODE}</span>.
                  </p>
                )}
              </form>

              <div className="mt-4 flex items-center justify-between gap-3 text-xs text-muted">
                <button
                  type="button"
                  onClick={() => { setStep("choose"); setError(null); setCode(""); }}
                  className="inline-flex cursor-pointer items-center gap-1 hover:text-fg"
                >
                  <ArrowLeft size={13} /> Use a different account
                </button>
                <button
                  type="button"
                  onClick={resendCode}
                  disabled={resendIn > 0}
                  className="cursor-pointer tabular-nums hover:text-fg disabled:cursor-default disabled:hover:text-muted"
                >
                  {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
                </button>
              </div>
            </>
          )}

          {step === "setup" && (
            <>
              <h2 className="mt-4 text-lg font-semibold tracking-tight">Set up your profile</h2>
              <p className="mt-1 mb-5 text-sm leading-6 text-muted">One time only. You can change these later.</p>
              <ProfileForm
                submitLabel="Join the community"
                onSubmit={async (profile) => {
                  try {
                    await putProfile(profile.username, profile.role, profile.favoriteCategoryIds);
                    refresh();
                    close();
                  } catch (err: unknown) {
                    setError(err instanceof Error ? err.message : "Could not save profile.");
                  }
                }}
              />
              {error && <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{error}</p>}
            </>
          )}
        </div>
      </dialog>
    </SignInContext.Provider>
  );
}

export function SignInButton({ children, className }: { children: ReactNode; className?: string }) {
  const open = useSignIn();
  return (
    <button type="button" onClick={open} className={className}>
      {children}
    </button>
  );
}
