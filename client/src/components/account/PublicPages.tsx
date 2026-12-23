import { useState, type FormEvent } from "react";

import { forgotPassword, register, resetPassword, verifyEmail } from "../../api.ts";
import { navigate } from "../../navigation.ts";
import { PasswordInput } from "../PasswordInput.tsx";
import { isAcceptable, NewPasswordField } from "./PasswordField.tsx";

function BackToLogIn() {
  return (
    <button type="button" className="link" onClick={() => navigate("/")}>
      Back to log in
    </button>
  );
}

export function Register({ invite }: { invite: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await register(invite, email, password);
      setDone(true);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  if (done) {
    return (
      <section className="card">
        <h1>Check your email</h1>
        <p>We have sent a link to {email}. Open it and enter your password to confirm your address, and then you can log in.</p>
        <BackToLogIn />
      </section>
    );
  }
  return (
    <form className="card" onSubmit={submit}>
      <h1>Join Manchu Labelling</h1>
      <p>You have been invited to help label word images from historical Manchu books.</p>
      <label>
        Email
        <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <NewPasswordField label="Password" value={password} onChange={setPassword} />
      {error && <p role="alert">{error}</p>}
      <button type="submit" disabled={!isAcceptable(password)}>
        Create account
      </button>
      <BackToLogIn />
    </form>
  );
}

/** Asks for the password too, so that a link only confirms an account for the person who registered it. */
export function VerifyEmail({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await verifyEmail(token, password);
      setDone(true);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h1>Confirm your email</h1>
      {done ? (
        <p role="status">Thank you. Your email is confirmed, and you can log in now.</p>
      ) : (
        <>
          <p>Enter the password you chose when you registered.</p>
          <PasswordInput label="Password" autoComplete="current-password" value={password} onChange={setPassword} />
          {error && <p role="alert">{error}</p>}
          <button type="submit">Confirm my email</button>
          <button type="button" className="link" onClick={() => navigate("/forgot-password")}>
            Forgot your password?
          </button>
        </>
      )}
      <BackToLogIn />
    </form>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await forgotPassword(email);
      setSent(true);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h1>Reset your password</h1>
      {sent ? (
        <p role="status">If {email} has an account, we have sent it a link to reset the password.</p>
      ) : (
        <>
          <label>
            Email
            <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          {error && <p role="alert">{error}</p>}
          <button type="submit">Send a reset link</button>
        </>
      )}
      <BackToLogIn />
    </form>
  );
}

export function ResetPassword({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h1>Choose a new password</h1>
      {done ? (
        <p role="status">Your password has changed. Any other sessions have been logged out.</p>
      ) : (
        <>
          <NewPasswordField value={password} onChange={setPassword} />
          {error && <p role="alert">{error}</p>}
          <button type="submit" disabled={!isAcceptable(password)}>
            Save the new password
          </button>
        </>
      )}
      <BackToLogIn />
    </form>
  );
}
