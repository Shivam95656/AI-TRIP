import React, { Suspense, lazy, useEffect } from "react";
import ReactDOM from "react-dom/client";
import {
  BrowserRouter,
  Routes,
  Route,
  useLocation,
  Link,
} from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import { Button, EmptyState, Skeleton } from "@tripai/ui";
import { MarketingLayout, AppLayout } from "./components/Layout";
import { useUI } from "./lib/store";
import { useConfig, useMe } from "./lib/hooks";
import "./styles.css";
const Landing = lazy(() => import("./pages/Landing"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const TripList = lazy(() =>
  import("./pages/Dashboard").then((m) => ({ default: m.TripList })),
);
const SavedPlaces = lazy(() =>
  import("./pages/Dashboard").then((m) => ({ default: m.SavedPlaces })),
);
const Discover = lazy(() => import("./pages/Discover"));
const DestinationDetail = lazy(() =>
  import("./pages/Discover").then((m) => ({ default: m.DestinationDetail })),
);
const Planner = lazy(() => import("./pages/Planner"));
const TripWorkspace = lazy(() => import("./pages/TripWorkspace"));
const Admin = lazy(() => import("./pages/Admin"));
const AuthPage = lazy(() =>
  import("./pages/Account").then((m) => ({ default: m.AuthPage })),
);
const Settings = lazy(() =>
  import("./pages/Account").then((m) => ({ default: m.Settings })),
);
const SharePage = lazy(() =>
  import("./pages/Account").then((m) => ({ default: m.SharePage })),
);
const InvitePage = lazy(() =>
  import("./pages/Account").then((m) => ({ default: m.InvitePage })),
);
const LegalPage = lazy(() =>
  import("./pages/Account").then((m) => ({ default: m.LegalPage })),
);
const ContactPage = lazy(() =>
  import("./pages/Account").then((m) => ({ default: m.ContactPage })),
);
const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30000, retry: 1, refetchOnWindowFocus: false },
  },
});
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="container page">
        <EmptyState
          title="A little detour."
          action={
            <Button onClick={() => window.location.reload()}>
              Reload TripAI
            </Button>
          }
        >
          Something interrupted the application. Your saved trip data is still
          on the server.
        </EmptyState>
      </div>
    ) : (
      this.props.children
    );
  }
}
function App() {
  const { theme } = useUI(),
    location = useLocation();
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
  }, [theme]);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]);
  return (
    <>
      <a href="#main-content" className="sr-only focus:not-sr-only">
        Skip to content
      </a>
      <div id="main-content">
        <Suspense
          fallback={
            <div className="container page">
              <Skeleton className="h-96" />
            </div>
          }
        >
          <Routes>
            <Route element={<MarketingLayout />}>
              <Route index element={<Landing />} />
              <Route path="discover" element={<Discover />} />
              <Route path="discover/:id" element={<DestinationDetail />} />
              <Route path="plan" element={<Planner />} />
              <Route path="auth/:mode" element={<AuthPage />} />
              <Route path="share/:token" element={<SharePage />} />
              <Route path="invite/:token" element={<InvitePage />} />
              <Route path="privacy" element={<LegalPage type="privacy" />} />
              <Route path="terms" element={<LegalPage type="terms" />} />
              <Route path="contact" element={<ContactPage />} />
            </Route>
            <Route path="app" element={<AppLayout />}>
              <Route index element={<Dashboard />} />
              <Route path="trips" element={<TripList />} />
              <Route path="trips/:id" element={<TripWorkspace />} />
              <Route path="saved" element={<SavedPlaces />} />
              <Route path="settings" element={<Settings />} />
              <Route path="admin" element={<Admin />} />
            </Route>
            <Route
              path="*"
              element={
                <div className="container page">
                  <EmptyState
                    title="A road less travelled."
                    action={
                      <Button asChild>
                        <Link to="/">Find your way home</Link>
                      </Button>
                    }
                  >
                    This page isn’t on the map.
                  </EmptyState>
                </div>
              }
            />
          </Routes>
        </Suspense>
      </div>
      <Toaster position="bottom-right" theme={theme} richColors closeButton />
    </>
  );
}
function DemoSession({ children }: { children: React.ReactNode }) {
  const me = useMe();
  if (me.isPending)
    return (
      <div className="container page">
        <Skeleton className="h-96" />
      </div>
    );
  if (me.isError)
    return (
      <div className="container page">
        <EmptyState
          title="Your workspace needs a moment"
          action={<Button onClick={() => void me.refetch()}>Try again</Button>}
        >
          {me.error.message}
        </EmptyState>
      </div>
    );
  return children;
}
function Bootstrap() {
  const config = useConfig();
  if (config.isPending)
    return (
      <div className="container page">
        <Skeleton className="h-96" />
      </div>
    );
  if (config.isError)
    return (
      <div className="container page">
        <EmptyState
          title="Let’s reconnect."
          action={
            <Button onClick={() => void config.refetch()}>Try again</Button>
          }
        >
          The TripAI API is unavailable. Start both services with npm run dev.
        </EmptyState>
      </div>
    );
  return config.data.demo ? (
    <DemoSession>
      <App />
    </DemoSession>
  ) : (
    <App />
  );
}
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <QueryClientProvider client={client}>
        <BrowserRouter>
          <Bootstrap />
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
if ("serviceWorker" in navigator && import.meta.env.PROD)
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
