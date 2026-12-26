import { useEffect, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Modal, EmptyState, Skeleton } from "@tripai/ui";
import {
  Sparkles,
  ShieldCheck,
  Trash2,
  Save,
  Mail,
  ExternalLink,
  Check,
  FileText,
  Download,
} from "lucide-react";
import {
  currencies,
  type User,
  type Trip,
  type Itinerary,
} from "@tripai/shared";
import { supabase, api, patch, post } from "../lib/api";
import { useMe, useConfig, errorToast } from "../lib/hooks";
import { useUI } from "../lib/store";
import { PublicItinerary } from "../components/TripPanels";
import { toast } from "sonner";
export function AuthPage() {
  const { mode = "login" } = useParams(),
    [params] = useSearchParams(),
    navigate = useNavigate(),
    client = useQueryClient(),
    { data: config } = useConfig();
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [name, setName] = useState(""),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const next = params.get("next"),
    target = next?.startsWith("/") && !next.startsWith("//") ? next : "/app";
  const register = mode === "register",
    forgot = mode === "forgot",
    reset = mode === "reset",
    callback = mode === "callback";
  useEffect(() => {
    setMessage("");
  }, [mode]);
  useEffect(() => {
    if (!callback || !supabase) return;
    let mounted = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted && data.session) {
        client.clear();
        navigate(target, { replace: true });
      }
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session && mounted) {
        client.clear();
        navigate(target, { replace: true });
      }
    });
    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [callback, navigate, target, client]);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) {
      toast.error(
        "Configure Supabase authentication to create a real account. The labelled demo is available below.",
      );
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (register) {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { display_name: name },
            emailRedirectTo: `${window.location.origin}/auth/callback`,
          },
        });
        if (error) throw error;
        setMessage("Check your email to verify your account, then sign in.");
      } else if (forgot) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/auth/reset`,
        });
        if (error) throw error;
        setMessage(
          "If an account exists for this email, a password reset link has been sent.",
        );
      } else if (reset) {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setMessage(
          "Your password is updated. You can return to your dashboard.",
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        client.clear();
        navigate(target);
      }
    } catch (error) {
      errorToast(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="auth-page">
      <div className="auth-art">
        <div>
          <span className="light-eyebrow">A WORLD OF YOUR OWN</span>
          <h2>
            Good journeys
            <br />
            start with
            <br />
            <em>a little wonder.</em>
          </h2>
          <p>
            Keep your ideas, your people and your plans in one thoughtful place.
          </p>
        </div>
      </div>
      <div className="auth-content">
        <div className="auth-form">
          <span className="eyebrow">WELCOME TO YOUR NEXT CHAPTER</span>
          <h1>
            {callback
              ? "Bringing you back…"
              : register
                ? "Let’s go somewhere."
                : forgot
                  ? "Find your way back."
                  : reset
                    ? "A fresh start."
                    : "Good to see you again."}
          </h1>
          <p>
            {register
              ? "Create your account and make room for a new adventure."
              : forgot
                ? "We’ll send you a link to reset your password."
                : reset
                  ? "Choose a new password for your account."
                  : "Your plans, your places, your possibilities."}
          </p>
          {config?.demo && (
            <div className="auth-message">
              <strong>Demo mode is active.</strong>
              <p>
                No account is needed to try the local workspace. Real email and
                Google sign-in require Supabase configuration.
              </p>
              <Button asChild className="mt-4" variant="secondary">
                <Link to={target}>
                  <Sparkles size={16} />
                  Continue in demo mode
                </Link>
              </Button>
            </div>
          )}
          {message && (
            <div className="auth-message" role="status">
              {message}
            </div>
          )}
          {!callback && (
            <>
              <form onSubmit={(e) => void submit(e)}>
                {register && (
                  <label className="field">
                    Your name
                    <input
                      required
                      autoComplete="name"
                      maxLength={100}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </label>
                )}
                {!reset && (
                  <label className="field">
                    Email address
                    <input
                      required
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </label>
                )}
                {!forgot && (
                  <label className="field">
                    {reset ? "New password" : "Password"}
                    <input
                      required
                      type="password"
                      minLength={10}
                      autoComplete={
                        register || reset ? "new-password" : "current-password"
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                    {register && (
                      <small>
                        Use at least 10 characters and a unique password.
                      </small>
                    )}
                  </label>
                )}
                {!register && !forgot && !reset && (
                  <Link className="text-link" to="/auth/forgot">
                    Forgot your password?
                  </Link>
                )}
                <Button type="submit" disabled={busy || !supabase}>
                  {busy
                    ? "One moment…"
                    : register
                      ? "Create my account"
                      : forgot
                        ? "Send reset link"
                        : reset
                          ? "Update password"
                          : "Sign in"}
                </Button>
              </form>
              {!forgot && !reset && (
                <>
                  <div className="auth-divider">or</div>
                  <Button
                    variant="secondary"
                    disabled={!supabase}
                    onClick={() =>
                      void supabase?.auth
                        .signInWithOAuth({
                          provider: "google",
                          options: {
                            redirectTo: `${window.location.origin}/auth/callback`,
                          },
                        })
                        .then(({ error }) => {
                          if (error) errorToast(error);
                        })
                    }
                  >
                    <span className="font-bold">G</span>Continue with Google
                  </Button>
                </>
              )}
              <div className="auth-footer">
                {register ? (
                  <>
                    Already have an account?{" "}
                    <Link to="/auth/login">Sign in</Link>
                  </>
                ) : forgot || reset ? (
                  <Link to="/auth/login">Back to sign in</Link>
                ) : (
                  <>
                    New around here?{" "}
                    <Link to="/auth/register">Create an account</Link>
                  </>
                )}
              </div>
            </>
          )}
          {callback && <Skeleton className="h-20" />}
          <p className="fine-print text-center mt-6">
            By continuing, you agree to the{" "}
            <Link className="underline" to="/terms">
              Terms
            </Link>{" "}
            and{" "}
            <Link className="underline" to="/privacy">
              Privacy Policy
            </Link>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
interface Preferences {
  interests: string[];
  currency: Trip["plan"]["currency"];
  email: boolean;
  departure: boolean;
  activities: boolean;
  collaboration: boolean;
  budget: boolean;
  itinerary: boolean;
}
export function Settings() {
  const me = useMe(),
    { data: config } = useConfig(),
    client = useQueryClient(),
    navigate = useNavigate(),
    setInterests = useUI((s) => s.setInterests);
  const [name, setName] = useState(""),
    [deleting, setDeleting] = useState(false),
    [confirmation, setConfirmation] = useState(""),
    [saving, setSaving] = useState(false),
    [avatar, setAvatar] = useState(""),
    [preferences, setPreferences] = useState<Preferences>({
      interests: [],
      currency: "INR",
      email: false,
      departure: true,
      activities: true,
      collaboration: true,
      budget: true,
      itinerary: true,
    });
  const query = useQuery({
    queryKey: ["preferences"],
    queryFn: () => api<Preferences>("/preferences"),
  });
  useEffect(() => {
    if (me.data) setName(me.data.user.name);
  }, [me.data]);
  useEffect(() => {
    if (query.data) setPreferences((p) => ({ ...p, ...query.data }));
  }, [query.data]);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">MAKE YOURSELF AT HOME</span>
          <h1>A space that feels like you.</h1>
          <p>Your profile, preferences and a few little practicalities.</p>
        </div>
      </div>
      <div className="settings-grid">
        <section className="panel">
          <h2>Your explorer profile</h2>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              setSaving(true);
              try {
                const user = await patch<User>("/auth/profile", { name });
                client.setQueryData(["me"], { user, demo: config?.demo });
                toast.success("Your profile is updated.");
              } catch (error) {
                errorToast(error);
              } finally {
                setSaving(false);
              }
            }}
          >
            <div className="inline-actions">
              <div
                className="avatar"
                style={{ width: 64, height: 64, overflow: "hidden" }}
              >
                {avatar || me.data?.user.avatarUrl ? (
                  <img
                    src={avatar || me.data?.user.avatarUrl}
                    alt="Your profile"
                  />
                ) : (
                  name[0] || "E"
                )}
              </div>
              <label className="field">
                Profile photo
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  disabled={config?.demo}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const data = new FormData();
                      data.append("file", file);
                      const result = await api<{ url: string }>(
                        "/auth/avatar",
                        { method: "POST", body: data },
                      );
                      setAvatar(result.url);
                      toast.success("Photo updated.");
                    } catch (error) {
                      errorToast(error);
                    }
                  }}
                />
                <small>JPEG or PNG, up to 2 MB.</small>
              </label>
            </div>
            <label className="field">
              Your name
              <input
                required
                value={name}
                maxLength={100}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="field">
              Email address
              <input
                disabled
                value={me.data?.user.email || "Local demo session"}
              />
            </label>
            <Button type="submit" disabled={saving}>
              <Save size={16} />
              {saving ? "Saving…" : "Save profile"}
            </Button>
          </form>
        </section>
        <section className="panel">
          <h2>Your kind of adventure</h2>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api("/preferences", {
                  method: "PUT",
                  body: JSON.stringify(preferences),
                });
                setInterests(preferences.interests);
                toast.success("Travel preferences saved.");
              } catch (error) {
                errorToast(error);
              }
            }}
          >
            <label className="field">
              Preferred currency
              <select
                value={preferences.currency}
                onChange={(e) =>
                  setPreferences({
                    ...preferences,
                    currency: e.target.value as Preferences["currency"],
                  })
                }
              >
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>A few things you love</legend>
              <div className="choice-chips">
                {[
                  "Nature",
                  "Culture",
                  "Food",
                  "Adventure",
                  "Beaches",
                  "Wellness",
                ].map((interest) => (
                  <button
                    type="button"
                    className={
                      preferences.interests.includes(interest) ? "selected" : ""
                    }
                    aria-pressed={preferences.interests.includes(interest)}
                    key={interest}
                    onClick={() =>
                      setPreferences({
                        ...preferences,
                        interests: preferences.interests.includes(interest)
                          ? preferences.interests.filter((i) => i !== interest)
                          : [...preferences.interests, interest],
                      })
                    }
                  >
                    {interest}
                  </button>
                ))}
              </div>
            </fieldset>
            <div>
              {(
                [
                  ["departure", "Departure reminders"],
                  ["activities", "Upcoming activities"],
                  ["collaboration", "Collaboration updates"],
                  ["budget", "Budget check-ins"],
                  ["itinerary", "Itinerary changes"],
                  ["email", "Send configured reminders by email"],
                ] as const
              ).map(([key, label]) => (
                <label className="setting-toggle" key={key}>
                  {label}
                  <input
                    type="checkbox"
                    checked={preferences[key]}
                    onChange={(e) =>
                      setPreferences({
                        ...preferences,
                        [key]: e.target.checked,
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <Button type="submit">
              <Check size={16} />
              Save preferences
            </Button>
          </form>
        </section>
      </div>
      {config?.demo && (
        <section className="panel mt-6">
          <div className="panel-heading">
            <h3>A quick note about this demo</h3>
            <Sparkles size={20} />
          </div>
          <p className="muted text-sm">
            You’re using an isolated, signed-cookie demo session. Your trips
            persist in a local development data file. Generated itineraries are
            clearly labelled examples. Real authentication, live AI,
            collaboration and cloud storage need production credentials.
            Weather, geocoding and road routes are only available when their
            providers are configured. No booking is ever made here.
          </p>
        </section>
      )}
      <section className="panel settings-danger">
        <h3>Leave no personal details behind.</h3>
        <p>
          Delete your account and owned trips, including their documents and
          history. This cannot be undone.
        </p>
        <Button variant="secondary" onClick={() => setDeleting(true)}>
          <Trash2 size={16} />
          Delete my account
        </Button>
      </section>
      <Modal
        open={deleting}
        onOpenChange={setDeleting}
        title="Delete your account?"
        description="Your owned trips and their private files will be permanently removed. Type DELETE to confirm."
      >
        <div className="stack">
          <label className="field">
            Confirmation
            <input
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
              placeholder="DELETE"
            />
          </label>
          <Button
            variant="destructive"
            disabled={confirmation !== "DELETE" || saving}
            onClick={async () => {
              setSaving(true);
              try {
                await api("/auth/account", {
                  method: "DELETE",
                  body: JSON.stringify({ confirmation }),
                });
                await supabase?.auth.signOut();
                client.clear();
                useUI.persist.clearStorage();
                navigate("/");
                toast.success("Your account has been deleted.");
              } catch (error) {
                errorToast(error);
              } finally {
                setSaving(false);
              }
            }}
          >
            Permanently delete my account
          </Button>
        </div>
      </Modal>
    </>
  );
}
export function SharePage() {
  const { token } = useParams();
  const query = useQuery({
    queryKey: ["public", token],
    queryFn: () =>
      api<{
        title: string;
        itinerary: Itinerary;
        currency: Trip["plan"]["currency"];
      }>(`/public/${token}`),
    retry: false,
  });
  return (
    <div className="container legal-page">
      {query.isPending ? (
        <Skeleton className="h-80" />
      ) : query.isError ? (
        <EmptyState
          icon={<ShieldCheck size={36} />}
          title="This journey is private again"
        >
          {query.error.message}
        </EmptyState>
      ) : (
        <>
          <span className="eyebrow">A JOURNEY WORTH SHARING</span>
          <h1>{query.data.title}</h1>
          <p className="form-note mb-7">
            Shared itinerary · read-only. Costs are estimates. Confirm all
            details with official providers.
          </p>
          <PublicItinerary
            itinerary={query.data.itinerary}
            currency={query.data.currency}
          />
        </>
      )}
    </div>
  );
}
export function InvitePage() {
  const { token } = useParams(),
    navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  return (
    <div className="container legal-page">
      <EmptyState
        icon={<Mail size={42} />}
        title="There’s room for you on this journey."
        action={
          <div className="inline-actions">
            <Button asChild variant="secondary">
              <Link
                to={`/auth/login?next=${encodeURIComponent(`/invite/${token}`)}`}
              >
                Sign in first
              </Link>
            </Button>
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const result = await post<{ tripId: string }>(
                    `/invitations/${token}/accept`,
                  );
                  navigate(`/app/trips/${result.tripId}`);
                } catch (error) {
                  errorToast(error);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Joining…" : "Accept invitation"}
            </Button>
          </div>
        }
      >
        Sign in with the email address the invitation was sent to. Invitations
        expire after seven days and can be accepted once.
      </EmptyState>
    </div>
  );
}
export function LegalPage({ type }: { type: "privacy" | "terms" }) {
  return (
    <article className="container legal-page">
      <span className="eyebrow">THOUGHTFUL TRAVEL, CLEAR EXPECTATIONS</span>
      <h1>
        {type === "privacy"
          ? "Your privacy matters."
          : "A few things to travel by."}
      </h1>
      <div className="legal-notice">
        Pre-launch policy draft. The deployment operator must add its legal
        identity, contact details, applicable jurisdiction and retention
        schedule, and obtain legal review before public launch.
      </div>
      {type === "privacy" ? (
        <>
          <h2>What the application stores</h2>
          <p>
            Account profile data, travel preferences, trip plans, collaboration
            records, expenses and uploaded documents are stored to provide the
            service. Production accounts use Supabase authentication and
            database access policies. Demo sessions use a signed cookie and
            local development storage.
          </p>
          <h2>Your trip information</h2>
          <p>
            Private trips are available to you and accepted collaborators.
            Owner, editor and viewer roles control access. Public itinerary
            sharing is optional, expires after seven days and can be revoked.
            Public views exclude documents, expenses, personal preferences and
            private activity notes.
          </p>
          <h2>AI and external providers</h2>
          <p>
            When configured, destination preferences, itinerary context and
            assistant messages may be sent to Google Gemini to generate
            responses. Location queries may be sent to Geoapify, weather
            coordinates to Open-Meteo and routing coordinates to
            OpenRouteService. Map tiles are fetched from the configured
            provider; destination photos are fetched from Unsplash. These
            providers receive normal connection data such as an IP address. Do
            not include identification numbers or other secrets in AI prompts.
          </p>
          <h2>Cookies and local storage</h2>
          <p>
            The demo uses a signed HttpOnly session cookie. Production Supabase
            sessions use browser storage. Theme, interests and recently viewed
            destination IDs may be stored locally. The service worker caches
            only a generic offline page and icon. Sensitive travel records and
            documents are never cached by the service worker.
          </p>
          <h2>Control and deletion</h2>
          <p>
            You can edit preferences, revoke public links, remove documents and
            delete your account in Settings. Account deletion removes owned
            trips and their private records. Downloaded files and copies made by
            other people are outside the application’s control. A production
            operator must specify retention periods and backup deletion
            behaviour before launch.
          </p>
        </>
      ) : (
        <>
          <h2>Planning guidance</h2>
          <p>
            TripAI helps organize travel ideas. AI output and editorial budget
            bands are estimates and may contain errors. Verify visa
            requirements, health advice, safety, accessibility, prices, opening
            hours, weather and availability using official sources.
          </p>
          <h2>External bookings</h2>
          <p>
            TripAI does not sell travel services or confirm bookings. External
            hotel, flight and restaurant links open third-party services. Their
            prices, contracts and policies apply to any bookings made with them.
          </p>
          <h2>Your content and collaborators</h2>
          <p>
            Upload only information you are entitled to share. Invite people
            carefully, use the appropriate permission level and avoid including
            sensitive information in publicly shared itineraries. You retain
            ownership of the content you provide.
          </p>
          <h2>Acceptable use</h2>
          <p>
            Do not attempt unauthorized access, abuse provider quotas, upload
            harmful files, impersonate others or use the application to violate
            applicable laws. Administrative moderation and audit records support
            investigating misuse.
          </p>
          <h2>Service availability</h2>
          <p>
            Optional integrations can be unavailable or unconfigured. The
            application will identify these limitations. Demo mode is for
            evaluation and development and does not represent a live commercial
            travel service.
          </p>
        </>
      )}
      <p className="fine-print mt-8">
        Policy draft updated 25 December 2026. See the launch checklist in the
        repository for unresolved legal and operational requirements.
      </p>
      <Link to="/contact" className="text-link mt-5">
        Contact & feedback <ExternalLink size={14} />
      </Link>
    </article>
  );
}
export function ContactPage() {
  const { data: config } = useConfig();
  const [body, setBody] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <div className="container legal-page">
      <span className="eyebrow">A CONVERSATION STARTS HERE</span>
      <h1>Tell us what’s on your mind.</h1>
      <p className="lead mb-7">
        An idea, something that could work better, a little feedback about your
        journey.
      </p>
      <form
        className="panel stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try {
            if (config?.demo) {
              const url = URL.createObjectURL(
                  new Blob(
                    [`TripAI feedback\n${new Date().toISOString()}\n\n${body}`],
                    { type: "text/plain" },
                  ),
                ),
                anchor = document.createElement("a");
              anchor.href = url;
              anchor.download = "tripai-feedback.txt";
              anchor.click();
              URL.revokeObjectURL(url);
              toast.success("Feedback note downloaded. No message was sent.");
            } else {
              await post("/reports", { contentType: "feedback", reason: body });
              toast.success("Feedback submitted for administrator review.");
              setBody("");
            }
          } catch (error) {
            errorToast(error);
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          Your message
          <textarea
            required
            minLength={5}
            maxLength={3000}
            rows={7}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="I’d love to see…"
          />
        </label>
        <p className="fine-print">
          {config?.demo
            ? "This local demo has no support inbox. Download a feedback note to share with the project operator."
            : "Sign in to submit feedback. Your message will be available to application administrators."}
        </p>
        <Button type="submit" disabled={busy}>
          {config?.demo ? <Download size={17} /> : <FileText size={17} />}{" "}
          {busy
            ? "One moment…"
            : config?.demo
              ? "Download feedback note"
              : "Submit feedback"}
        </Button>
      </form>
    </div>
  );
}
