import { useCallback, useEffect, useState, type ReactNode } from "react";

import {
  acceptLicense,
  getAccount,
  getReviewCounts,
  getTrainingStatus,
  logOut,
  type ReviewCounts,
  type Account,
  type TrainingStatus,
} from "./api.ts";
import { Account as AccountPage } from "./components/account/Account.tsx";
import { ForgotPassword, Register, ResetPassword, VerifyEmail } from "./components/account/PublicPages.tsx";
import { FontPicker } from "./components/FontPicker.tsx";
import { Frame, Sheet } from "./components/Frame.tsx";
import { Admin } from "./components/Admin.tsx";
import { Labelling } from "./components/Labelling.tsx";
import { LicensePrompt } from "./components/LicensePrompt.tsx";
import { Login } from "./components/Login.tsx";
import { Profile } from "./components/Profile.tsx";
import { Review } from "./components/Review.tsx";
import { Training } from "./components/Training.tsx";
import { navigate, useLocation } from "./navigation.ts";

type View = "label" | "train" | "progress" | "review" | "admin" | "account";

/** The title, the work tabs once there are any, the font menu, and the account links. */
function TopBar(props: { children?: ReactNode; onAccount?: () => void; accountOpen?: boolean; onLogOut: () => void }) {
  return (
    <header className="top-bar">
      <strong className="title">Manchu Labelling</strong>
      {props.children}
      <FontPicker />
      {props.onAccount && (
        <button
          type="button"
          className="link"
          aria-current={props.accountOpen ? "page" : undefined}
          onClick={props.onAccount}
        >
          Account
        </button>
      )}
      <button type="button" className="link" onClick={props.onLogOut}>
        Log out
      </button>
    </header>
  );
}

function Workspace(props: {
  account: Account;
  onLogOut: () => void;
  onAccountChange: () => void;
  onDeleted: () => void;
  status: TrainingStatus;
  view: View | null;
  onViewChange: (view: View) => void;
  onQualified: () => void;
  onStatusChange: () => void;
}) {
  const { status, onViewChange, onQualified, onStatusChange } = props;
  const canLabel = status.qualified.length > 0;
  const view = props.view ?? (canLabel ? "label" : "train");
  const canReview = props.account.role === "admin" || props.account.role === "reviewer";
  const isAdmin = props.account.role === "admin";
  const [counts, setCounts] = useState<ReviewCounts | null>(null);
  const refreshCounts = useCallback(() => {
    if (!canReview || props.account.twoFactorRequired) return;
    getReviewCounts()
      .then(setCounts)
      .catch(() => setCounts(null));
  }, [canReview, props.account.twoFactorRequired]);
  useEffect(refreshCounts, [refreshCounts, view]);
  const waiting = counts ? counts.labels + counts.disputes + counts.heldBack : 0;
  const scriptClass = status.classes[0]?.scriptClass;

  const tab = (name: View, label: ReactNode, disabled = false) => (
    <button
      type="button"
      aria-current={view === name ? "page" : undefined}
      disabled={disabled}
      title={disabled ? "Complete training to start labelling" : undefined}
      onClick={() => onViewChange(name)}
    >
      {label}
    </button>
  );

  return (
    <>
      <TopBar onAccount={() => onViewChange("account")} accountOpen={view === "account"} onLogOut={props.onLogOut}>
        <nav className="tabs" aria-label="Work">
          {tab("label", "Label", !canLabel)}
          {tab("train", "Training")}
          {tab("progress", "Progress")}
          {canReview && tab("review", waiting > 0 ? `Review (${waiting})` : "Review")}
          {isAdmin && tab("admin", "Admin")}
        </nav>
      </TopBar>
      {!canLabel && <p className="tab-hint">The Label tab opens once you pass the quiz in Training.</p>}
      {props.account.twoFactorRequired && view !== "account" && (canReview || isAdmin) && (
        <p className="notice" role="status">
          Reviewers and admins must turn on two-factor authentication before using their tools.{" "}
          <button type="button" className="link" onClick={() => onViewChange("account")}>
            Set it up in your account
          </button>
        </p>
      )}
      {view === "label" && (
        <Labelling
          onNotQualified={() => {
            onStatusChange();
            onViewChange("train");
          }}
        />
      )}
      {view === "progress" && <Profile />}
      {view === "review" && canReview && <Review counts={counts} onChange={refreshCounts} />}
      {view === "admin" && isAdmin && <Admin />}
      {view === "account" && (
        <AccountPage account={props.account} onChange={props.onAccountChange} onDeleted={props.onDeleted} />
      )}
      {view === "train" &&
        (scriptClass ? (
          <Training scriptClass={scriptClass} onQualified={onQualified} onReset={onStatusChange} />
        ) : (
          <Frame>
            <Sheet>
              <p className="status">There are no quizzes yet.</p>
            </Sheet>
          </Frame>
        ))}
    </>
  );
}

/** Pages reached from links in emails, shown whether or not someone is logged in. */
function PublicPage({ location }: { location: URL }) {
  const token = location.searchParams.get("token") ?? "";
  switch (location.pathname) {
    case "/register":
      return <Register invite={location.searchParams.get("invite") ?? ""} />;
    case "/verify-email":
      return <VerifyEmail token={token} />;
    case "/forgot-password":
      return <ForgotPassword />;
    case "/reset-password":
      return <ResetPassword token={token} />;
    default:
      return null;
  }
}

const PUBLIC_PATHS = new Set(["/register", "/verify-email", "/forgot-password", "/reset-password"]);

export function App() {
  const location = useLocation();
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [training, setTraining] = useState<TrainingStatus | null>(null);
  const [view, setView] = useState<View | null>(null);

  useEffect(() => {
    getAccount()
      .then(setAccount)
      .catch(() => setAccount(null))
      .finally(() => setLoading(false));
  }, []);

  const licenseAccepted = account?.licenseAccepted;
  useEffect(() => {
    if (!licenseAccepted) return;
    getTrainingStatus().then(setTraining);
  }, [licenseAccepted]);

  function signedOut() {
    setAccount(null);
    setTraining(null);
    setView(null);
  }

  if (PUBLIC_PATHS.has(location.pathname)) return <PublicPage location={location} />;
  if (loading) return <p className="status">Loading…</p>;
  if (!account) {
    return (
      <Login
        onLogIn={(next) => {
          setAccount(next);
          navigate("/");
        }}
      />
    );
  }

  const signOut = () => {
    logOut().then(signedOut);
  };

  if (!account.licenseAccepted) {
    return (
      <>
        <TopBar onLogOut={signOut} />
        <LicensePrompt onAccept={() => acceptLicense().then(setAccount)} />
      </>
    );
  }
  if (!training) {
    return (
      <>
        <TopBar onLogOut={signOut} />
        <p className="status">Loading…</p>
      </>
    );
  }
  return (
    <Workspace
      account={account}
      onLogOut={signOut}
      onAccountChange={() => {
        getAccount().then(setAccount);
      }}
      onDeleted={signedOut}
      status={training}
      view={view}
      onViewChange={setView}
      onStatusChange={() => {
        getTrainingStatus().then(setTraining);
      }}
      onQualified={() => {
        getTrainingStatus().then((status) => {
          setTraining(status);
          setView("label");
        });
      }}
    />
  );
}
