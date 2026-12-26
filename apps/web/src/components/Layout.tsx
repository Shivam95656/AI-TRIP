import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, Navigate, useLocation } from "react-router-dom";
import {
  Compass,
  Map,
  Heart,
  LayoutDashboard,
  Settings,
  Bell,
  Sun,
  Moon,
  Menu,
  X,
  Plus,
  Sparkles,
  Shield,
  LogOut,
  Leaf,
  ChevronRight,
} from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Modal, Skeleton } from "@tripai/ui";
import type { Notification } from "@tripai/shared";
import { useMe, useConfig } from "../lib/hooks";
import { useUI } from "../lib/store";
import { api, patch, supabase } from "../lib/api";
export function Logo() {
  return (
    <Link to="/" className="logo" aria-label="TripAI home">
      <span className="logo-mark">
        <Compass size={25} strokeWidth={1.7} />
      </span>
      <span>
        trip<span className="logo-ai">ai</span>
        <span className="logo-dot">.</span>
      </span>
    </Link>
  );
}
export function ThemeButton() {
  const { theme, toggleTheme } = useUI();
  return (
    <button
      className="icon-button"
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
    >
      {theme === "light" ? <Moon size={19} /> : <Sun size={19} />}
    </button>
  );
}
export function MarketingLayout() {
  const [menu, setMenu] = useState(false);
  const location = useLocation();
  useEffect(() => setMenu(false), [location.pathname]);
  return (
    <>
      <header className="marketing-header">
        <div className="container header-inner">
          <Logo />
          <nav
            className={menu ? "marketing-nav open" : "marketing-nav"}
            aria-label="Main navigation"
          >
            <NavLink to="/discover">Explore destinations</NavLink>
            <a href="/#how-it-works">How it works</a>
            <NavLink to="/app/trips">My trips</NavLink>
          </nav>
          <div className="header-actions">
            <ThemeButton />
            <Link to="/auth/login" className="login-link">
              Log in
            </Link>
            <Button asChild size="sm">
              <Link to="/plan">
                Start planning <Sparkles size={15} />
              </Link>
            </Button>
            <button
              className="icon-button mobile-toggle"
              onClick={() => setMenu(!menu)}
              aria-label="Toggle menu"
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        <Outlet />
      </main>
      <Footer />
    </>
  );
}
export function Footer() {
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer-top">
          <div>
            <Logo />
            <p>
              Less planning. More possibility.
              <br />
              Your next chapter starts with a little wonder.
            </p>
          </div>
          <div>
            <strong>Your journey</strong>
            <Link to="/discover">Explore destinations</Link>
            <Link to="/plan">Plan a trip</Link>
            <Link to="/app">Your dashboard</Link>
          </div>
          <div>
            <strong>A little more</strong>
            <a href="/#faq">Common questions</a>
            <Link to="/privacy">Privacy policy</Link>
            <Link to="/terms">Terms of service</Link>
            <Link to="/contact">Contact & feedback</Link>
          </div>
          <div className="footer-note">
            <Leaf size={25} />
            <p>
              Travel thoughtfully.
              <br />
              Leave a place better than you found it.
            </p>
          </div>
        </div>
        <div className="footer-bottom">
          <span>
            © {new Date().getFullYear()} TripAI. Made for the curious.
          </span>
          <span>Intelligent planning. Human adventures.</span>
        </div>
      </div>
    </footer>
  );
}
export function AppLayout() {
  const { data: config } = useConfig(),
    me = useMe(),
    location = useLocation(),
    client = useQueryClient();
  const [mobile, setMobile] = useState(false),
    [notifications, setNotifications] = useState(false);
  const notices = useQuery({
    queryKey: ["notifications"],
    queryFn: () => api<Notification[]>("/notifications"),
    enabled: !!me.data,
    refetchInterval: 60000,
  });
  useEffect(() => setMobile(false), [location.pathname]);
  if (me.isPending)
    return (
      <div className="container page">
        <Skeleton className="h-64" />
      </div>
    );
  if (me.isError && !config?.demo)
    return (
      <Navigate
        to={`/auth/login?next=${encodeURIComponent(location.pathname)}`}
        replace
      />
    );
  const unread = notices.data?.filter((n) => !n.read).length || 0;
  const links = [
    { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
    { to: "/app/trips", label: "My trips", icon: Map },
    { to: "/discover", label: "Explore", icon: Compass },
    { to: "/app/saved", label: "Saved places", icon: Heart },
  ];
  return (
    <div className="app-layout">
      <aside className={`sidebar ${mobile ? "open" : ""}`}>
        <div className="sidebar-brand">
          <Logo />
          <button
            className="icon-button mobile-toggle"
            onClick={() => setMobile(false)}
            aria-label="Close navigation"
          >
            <X />
          </button>
        </div>
        <span className="sidebar-caption">YOUR TRAVEL SPACE</span>
        <nav aria-label="Dashboard navigation">
          {links.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end}>
              <Icon size={20} />
              {label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-inspiration">
          <span className="mini-spark">
            <Sparkles size={22} />
          </span>
          <h4>A trip that feels like you.</h4>
          <p>A few ideas. A thoughtful plan. A world to explore.</p>
          <Button asChild size="sm">
            <Link to="/plan">
              Plan a new trip <Plus size={15} />
            </Link>
          </Button>
        </div>
        <nav className="sidebar-bottom" aria-label="Account navigation">
          {me.data?.user.role === "administrator" && (
            <NavLink to="/app/admin">
              <Shield size={19} />
              Administration
            </NavLink>
          )}
          <NavLink to="/app/settings">
            <Settings size={19} />
            Settings
          </NavLink>
          {!config?.demo && (
            <button
              onClick={async () => {
                await supabase?.auth.signOut();
                client.clear();
                window.location.href = "/";
              }}
            >
              <LogOut size={19} />
              Sign out
            </button>
          )}
          <div className="profile-mini">
            <div className="avatar">
              {me.data?.user.avatarUrl ? (
                <img src={me.data.user.avatarUrl} alt="" />
              ) : (
                me.data?.user.name?.[0] || "E"
              )}
            </div>
            <div>
              <strong>{me.data?.user.name || "Explorer"}</strong>
              <span>
                {config?.demo ? "Demo explorer" : "Traveller account"}
              </span>
            </div>
          </div>
        </nav>
      </aside>
      {mobile && (
        <div className="sidebar-backdrop" onClick={() => setMobile(false)} />
      )}
      <div className="app-main">
        <header className="app-header">
          <div className="flex items-center gap-3">
            <button
              className="icon-button mobile-toggle"
              onClick={() => setMobile(true)}
              aria-label="Open navigation"
            >
              <Menu />
            </button>
            <span className="breadcrumb">
              Your travel space <ChevronRight size={14} />{" "}
              <strong>
                {location.pathname.includes("/trips/")
                  ? "Trip workspace"
                  : location.pathname.includes("settings")
                    ? "Settings"
                    : "Overview"}
              </strong>
            </span>
          </div>
          <div className="header-actions">
            <ThemeButton />
            <button
              className="icon-button notification-button"
              onClick={() => setNotifications(true)}
              aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
            >
              <Bell size={20} />
              {unread > 0 && (
                <span className="notification-count">{unread}</span>
              )}
            </button>
            <Link
              className="avatar avatar-small"
              to="/app/settings"
              aria-label="Your profile"
            >
              {me.data?.user.name?.[0] || "E"}
            </Link>
          </div>
        </header>
        {config?.demo && (
          <div className="demo-banner">
            <Sparkles size={14} />
            <span>
              <strong>Demo mode</strong> — your own local workspace. Sample AI
              plans, no live bookings.
            </span>
            <Link to="/app/settings">About this demo</Link>
          </div>
        )}
        <main className="app-content">
          <Outlet />
        </main>
        <div className="app-footer">
          A little less planning. A little more living. <Leaf size={14} />
        </div>
      </div>
      <Modal
        open={notifications}
        onOpenChange={setNotifications}
        title="Your updates"
        description="Trip changes, planning reminders and budget check-ins."
      >
        <div className="stack">
          {notices.data?.length ? (
            notices.data.map((n) => (
              <article
                className={`notice-row ${!n.read ? "unread" : ""}`}
                key={n.id}
              >
                <Bell size={18} />
                <div>
                  <strong>{n.title}</strong>
                  <p>{n.body}</p>
                  <small>{new Date(n.createdAt).toLocaleString()}</small>
                </div>
              </article>
            ))
          ) : (
            <p className="muted py-6">
              You’re all caught up. Updates will appear here as you plan.
            </p>
          )}
          <Button
            variant="secondary"
            onClick={async () => {
              await patch("/notifications/read", {});
              void client.invalidateQueries({ queryKey: ["notifications"] });
            }}
          >
            Mark all as read
          </Button>
        </div>
      </Modal>
    </div>
  );
}
