"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import styles from "./Login.module.css";

export default function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function login(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(event.currentTarget))),
      });
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(typeof payload?.error === "string" ? payload.error : "Não foi possível entrar. Verifique se o servidor está disponível.");
      }
      router.replace("/cliente");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.loginForm} onSubmit={login}>
      <label>E-mail <input name="email" type="email" autoComplete="username" required /></label>
      <label>Senha <input name="password" type="password" autoComplete="current-password" required /></label>
      <button disabled={busy} type="submit">Entrar</button>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <Link href="/cadastre-se">Cadastre-se</Link>
      <Link href="/ativar">Usar senha temporária</Link>
    </form>
  );
}
