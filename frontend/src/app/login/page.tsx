"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import AuthCard, { ErrorText, FieldLabel, SubmitButton, TextInput } from "@/components/AuthCard";
import { login } from "@/lib/api";
import { useGuestOnly } from "@/lib/useGuestOnly";

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
// Turn a technical error into words a user understands
function friendlyError(err: unknown) {
  const message = err instanceof Error ? err.message : "";
  if (message === "invalid credentials") return "The email or password is wrong. Please try again.";
  if (message === "Failed to fetch") return "We cannot reach the server. Check your internet and try again.";
  return message || "Something went wrong. Please try again.";
}
function LoginForm() {
  const router = useRouter();
  const checking = useGuestOnly();
  const justCreated = useSearchParams().get("created") === "1";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await login({ email, password });
      localStorage.setItem("token", result.token);
      router.push("/dashboard"); // keep the loader until the dashboard opens
    } catch (err) {
      setError(friendlyError(err));
      setLoading(false);
    }
  }

  if (checking) return <main className="min-h-screen flex items-center justify-center text-sm text-text-muted">Loading…</main>;
  return (
    <AuthCard
      title="Sign in"
      subtitle={justCreated ? "Workspace created — sign in to continue." : undefined}
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="text-primary hover:underline">
            Create a workspace
          </Link>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <FieldLabel>Email</FieldLabel>
          <TextInput
            required
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
          />
        </div>
        <div>
          <FieldLabel>Password</FieldLabel>
          <TextInput
            required
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Your password"
          />
          <label className="mt-2 flex items-center gap-2 text-sm text-text-muted">
            <input type="checkbox" checked={showPassword} onChange={(e) => setShowPassword(e.target.checked)} /> Show password
          </label>
        </div>
        <SubmitButton loading={loading} loadingText="Signing in…">Sign in</SubmitButton>
        <ErrorText>{error}</ErrorText>
      </form>
    </AuthCard>
  );
}