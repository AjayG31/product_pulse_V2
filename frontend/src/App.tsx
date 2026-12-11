import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Container,
  CssBaseline,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  TextField,
  ThemeProvider,
  Tooltip,
  Typography,
  createTheme,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { BrowserRouter } from "react-router";

import { AuthProvider, useAuth } from "./auth";
import { AdminConflictReview } from "./conflicts";
import { DemoContextSelector, FeedbackExplorer, OverviewDashboard, ProductExplorer, type DemoContext } from "./demo";
import { AdminIngestion } from "./ingestion";
import { AdminUserManagement } from "./users";

const NAVY = "#142b45";

const theme = createTheme({
  palette: {
    primary: { main: "#194a73", dark: "#123552", light: "#e5f0f8" },
    secondary: { main: "#16827e", dark: "#10615f", light: "#e5f4f2" },
    warning: { main: "#a86608", light: "#fff4df" },
    error: { main: "#bd3f47", light: "#fff0f0" },
    success: { main: "#32806a", light: "#e9f5ef" },
    background: { default: "#f3f6fa", paper: "#ffffff" },
    text: { primary: "#192b3d", secondary: "#627386" },
    divider: "#e3e9ef",
  },
  typography: {
    fontFamily: '"Segoe UI", Inter, Roboto, Arial, sans-serif',
    h1: { fontSize: "1.65rem", fontWeight: 650, letterSpacing: "-0.025em" },
    h2: { fontSize: "1.3rem", fontWeight: 650, letterSpacing: "-0.015em" },
    h3: { fontSize: "1.05rem", fontWeight: 650 },
    h4: { fontSize: "1.5rem", fontWeight: 650 },
    h5: { fontSize: "1.2rem", fontWeight: 650 },
    h6: { fontSize: "1rem", fontWeight: 650 },
    button: { fontWeight: 600, textTransform: "none" },
  },
  shape: { borderRadius: 10 },
  components: {
    MuiCard: {
      styleOverrides: {
        root: { borderColor: "#e3e9ef", boxShadow: "0 2px 10px rgba(21, 42, 65, 0.035)" },
      },
    },
    MuiCardContent: { styleOverrides: { root: { padding: 22, "&:last-child": { paddingBottom: 22 } } } },
    MuiButton: { styleOverrides: { root: { borderRadius: 8, minHeight: 38 } } },
    MuiTableCell: { styleOverrides: { head: { color: "#536579", fontWeight: 650, background: "#f7f9fb" } } },
    MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 8 } } },
  },
});

const drawerWidth = 256;
const collapsedDrawerWidth = 76;

function PageFrame({ children }: { children: ReactNode }) {
  return <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>{children}</Box>;
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Stack direction="row" spacing={1.25} sx={{ minWidth: 0, alignItems: "center" }}>
      <Box
        aria-hidden="true"
        sx={{
          width: 38,
          height: 38,
          borderRadius: 2,
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          bgcolor: "#147c7a",
          color: "#fff",
          fontSize: 13,
          fontWeight: 800,
          letterSpacing: ".04em",
        }}
      >
        PP
      </Box>
      {!compact && (
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ color: "inherit", fontSize: 17, lineHeight: 1.2, fontWeight: 700 }}>ProductPulse</Typography>
          <Typography sx={{ color: "inherit", opacity: 0.72, fontSize: 11, lineHeight: 1.35 }}>Product Quality Intelligence</Typography>
        </Box>
      )}
    </Stack>
  );
}

function AuthBrand() {
  return (
    <Stack spacing={1.25} sx={{ mb: 3, color: "text.primary", alignItems: "center" }}>
      <Brand />
      <Typography variant="body2" color="text.secondary">Product Quality Intelligence</Typography>
    </Stack>
  );
}

function SmallIcon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    overview: <><rect x="3.5" y="3.5" width="7" height="7" rx="1" /><rect x="13.5" y="3.5" width="7" height="7" rx="1" /><rect x="3.5" y="13.5" width="7" height="7" rx="1" /><rect x="13.5" y="13.5" width="7" height="7" rx="1" /></>,
    products: <><path d="m12 3 8.5 4.5v9L12 21l-8.5-4.5v-9L12 3Z" /><path d="m3.8 7.7 8.2 4.4 8.2-4.4M12 12v9" /></>,
    feedback: <><path d="M5 4.5h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-8l-5.5 3v-3H5a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z" /><path d="M7 9h10M7 13h7" /></>,
    ingestion: <><path d="M12 3v11m0 0 4-4m-4 4-4-4" /><path d="M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4" /></>,
    conflict: <><path d="M12 3 3 20h18L12 3Z" /><path d="M12 9v5m0 3h.01" /></>,
    users: <><circle cx="9" cy="8" r="3.2" /><path d="M3.5 20v-1.7A4.3 4.3 0 0 1 7.8 14h2.4a4.3 4.3 0 0 1 4.3 4.3V20" /><path d="M16 5.2a3.2 3.2 0 0 1 0 6.1m2.1 3.2a4.2 4.2 0 0 1 2.4 3.8V20" /></>,
  };
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      {paths[name] ?? paths.overview}
    </svg>
  );
}

function LoginPage() {
  const { signIn, sessionExpired, clearSessionExpiredNotice } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (sessionExpired) headingRef.current?.focus();
  }, [sessionExpired]);

  useEffect(() => {
    let current = true;
    fetch("/auth/csrf", { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) throw new Error("bootstrap failed");
        return (await response.json()) as { csrf_token: string };
      })
      .then((result) => {
        if (current) setCsrfToken(result.csrf_token);
      })
      .catch(() => {
        if (current) setError("Sign-in is temporarily unavailable. Try again later.");
      });
    return () => {
      current = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearSessionExpiredNotice();
    setError("");
    setLoading(true);
    try {
      if (!csrfToken) throw new Error("Sign-in is temporarily unavailable. Try again later.");
      await signIn(email, password, csrfToken);
      setPassword("");
      setCsrfToken(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign-in failed. Try again.");
      setPassword("");
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageFrame>
      <Container maxWidth="sm" sx={{ py: { xs: 6, md: 10 } }}>
        <AuthBrand />
        <Card variant="outlined">
          <CardContent>
            <Typography ref={headingRef} component="h1" variant="h4" tabIndex={-1} gutterBottom>Sign in</Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>Use your ProductPulse account to continue.</Typography>
            <Box component="form" onSubmit={submit} noValidate>
              <Stack spacing={2}>
                {sessionExpired && <Alert role="alert" aria-live="assertive" severity="warning">Your session expired. Sign in again to continue.</Alert>}
                <TextField autoComplete="username" label="Email" name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required fullWidth />
                <TextField autoComplete="current-password" label="Password" name="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required fullWidth />
                {error && <Alert role="alert" severity="error">{error}</Alert>}
                <Button type="submit" variant="contained" disabled={loading || !csrfToken}>
                  {loading ? "Signing in…" : "Sign in"}
                </Button>
              </Stack>
            </Box>
          </CardContent>
        </Card>
      </Container>
    </PageFrame>
  );
}

function ForcedPasswordChangePage() {
  const { changePassword } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);
    try {
      await changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Password change failed. Try again.");
      setCurrentPassword("");
      setNewPassword("");
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageFrame>
      <Container maxWidth="sm" sx={{ py: { xs: 6, md: 10 } }}>
        <AuthBrand />
        <Card variant="outlined">
          <CardContent>
            <Typography component="h1" variant="h4" gutterBottom>Change your temporary password</Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>Set a new password before opening the application.</Typography>
            <Box component="form" onSubmit={submit} noValidate>
              <Stack spacing={2}>
                <TextField autoComplete="current-password" label="Temporary password" name="current_password" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required fullWidth />
                <TextField autoComplete="new-password" label="New password" name="new_password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required fullWidth />
                {error && <Alert role="alert" severity="error">{error}</Alert>}
                <Button type="submit" variant="contained" disabled={loading || !currentPassword || !newPassword}>
                  {loading ? "Updating password…" : "Update password"}
                </Button>
              </Stack>
            </Box>
          </CardContent>
        </Card>
      </Container>
    </PageFrame>
  );
}

type AppPage = "overview" | "products" | "feedback" | "ingestion" | "conflicts" | "users";
type NavigationItem = { key: AppPage; label: string; icon: string; admin?: boolean };

const navigationItems: NavigationItem[] = [
  { key: "overview", label: "Overview Dashboard", icon: "overview" },
  { key: "products", label: "Product Intelligence", icon: "products" },
  { key: "feedback", label: "Feedback Explorer", icon: "feedback" },
  { key: "ingestion", label: "Data Ingestion", icon: "ingestion", admin: true },
  { key: "conflicts", label: "Conflict Review", icon: "conflict", admin: true },
  { key: "users", label: "User Management", icon: "users", admin: true },
];

function ProductPulseWorkspace() {
  const { user, signOut } = useAuth();
  const muiTheme = useTheme();
  const mobile = useMediaQuery(muiTheme.breakpoints.down("md"));
  const [error, setError] = useState("");
  const [page, setPage] = useState<AppPage>("overview");
  const [demoContext, setDemoContext] = useState<DemoContext>({ classifier_provider: "", taxonomy_version_id: "" });
  const [feedbackProductId, setFeedbackProductId] = useState<string | undefined>();
  const [contributingFeedbackIds, setContributingFeedbackIds] = useState<string[] | undefined>();
  const [productToOpen, setProductToOpen] = useState<string | undefined>();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const isAdmin = user?.role === "ADMIN";
  const sidebarWidth = collapsed && !mobile ? collapsedDrawerWidth : drawerWidth;
  const currentLabel = navigationItems.find((item) => item.key === page)?.label ?? "Overview Dashboard";

  function openFeedback(productId?: string, feedbackIds?: string[]) {
    setFeedbackProductId(productId);
    setContributingFeedbackIds(feedbackIds);
    setPage("feedback");
  }

  function navigate(next: AppPage) {
    if (next === "feedback") openFeedback();
    else setPage(next);
    setMobileOpen(false);
  }

  async function logout() {
    try {
      setError("");
      await signOut();
    } catch {
      setError("Sign out could not be completed. Try again.");
    }
  }

  const drawer = (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", color: "#fff", bgcolor: NAVY }}>
      <Box sx={{ px: collapsed && !mobile ? 2.25 : 2.5, py: 2.25, minHeight: 82, display: "flex", alignItems: "center" }}>
        <Tooltip title="ProductPulse — Product Quality Intelligence" placement="right" disableHoverListener={!collapsed || mobile}>
          <Box><Brand compact={collapsed && !mobile} /></Box>
        </Tooltip>
      </Box>
      <Divider sx={{ borderColor: "rgba(255,255,255,.12)" }} />
      <Box component="nav" aria-label="Main navigation" sx={{ px: 1.25, py: 1.75 }}>
        <List disablePadding sx={{ display: "grid", gap: 0.5 }}>
          {navigationItems.filter((item) => !item.admin || isAdmin).map((item) => (
            <Tooltip key={item.key} title={collapsed && !mobile ? item.label : ""} placement="right" disableHoverListener={!collapsed || mobile}>
              <ListItemButton
                selected={page === item.key}
                aria-pressed={page === item.key}
                aria-label={item.label}
                onClick={() => navigate(item.key)}
                sx={{
                  minHeight: 46,
                  px: collapsed && !mobile ? 1.6 : 1.5,
                  borderRadius: 2,
                  color: "rgba(255,255,255,.76)",
                  "&:hover": { bgcolor: "rgba(255,255,255,.08)", color: "#fff" },
                  "&.Mui-selected": { bgcolor: "rgba(46,165,160,.2)", color: "#fff", boxShadow: "inset 3px 0 #43bbb4" },
                  "&.Mui-selected:hover": { bgcolor: "rgba(46,165,160,.25)" },
                }}
              >
                <ListItemIcon sx={{ color: "inherit", minWidth: collapsed && !mobile ? 34 : 40 }}><SmallIcon name={item.icon} /></ListItemIcon>
                {(!collapsed || mobile) && <ListItemText primary={item.label} sx={{ "& .MuiListItemText-primary": { fontSize: 13.5, fontWeight: page === item.key ? 650 : 500 } }} />}
              </ListItemButton>
            </Tooltip>
          ))}
        </List>
      </Box>
      <Box sx={{ mt: "auto", px: 2, py: 2.25 }}>
        {(!collapsed || mobile) && <>
          <Divider sx={{ mb: 1.5, borderColor: "rgba(255,255,255,.12)" }} />
          <Typography sx={{ color: "rgba(255,255,255,.78)", fontSize: 11, fontWeight: 700 }}>LOCAL CLASSIFICATION</Typography>
          <Typography sx={{ color: "rgba(255,255,255,.6)", fontSize: 11, mt: 0.5 }}>Rule-based · synthetic source data</Typography>
        </>}
      </Box>
    </Box>
  );

  return (
    <PageFrame>
      <Box sx={{ display: "flex", minHeight: "100vh" }}>
        <Drawer
          variant={mobile ? "temporary" : "permanent"}
          open={mobile ? mobileOpen : true}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{
            width: mobile ? drawerWidth : sidebarWidth,
            flexShrink: 0,
            "& .MuiDrawer-paper": {
              width: mobile ? drawerWidth : sidebarWidth,
              boxSizing: "border-box",
              border: 0,
              bgcolor: NAVY,
              color: "#fff",
              transition: "width 160ms ease",
            },
          }}
        >
          {drawer}
        </Drawer>
        <Box sx={{ minWidth: 0, flexGrow: 1, display: "flex", flexDirection: "column" }}>
          <Box component="header" sx={{ px: { xs: 1.5, sm: 2.5, lg: 3 }, py: 1.5, bgcolor: "background.paper", borderBottom: 1, borderColor: "divider", display: "flex", alignItems: "center", gap: 1.5, flexWrap: "wrap", minHeight: 76 }}>
            <IconButton
              onClick={() => mobile ? setMobileOpen(true) : setCollapsed((value) => !value)}
              aria-label={mobile ? "Open navigation" : collapsed ? "Expand navigation" : "Collapse navigation"}
              size="small"
            >
              <SmallIcon name="menu" />
            </IconButton>
            <Box sx={{ minWidth: 150, flexGrow: { xs: 1, md: 0 } }}>
              <Typography component="h1" variant="h2">{currentLabel}</Typography>
              <Typography variant="caption" color="text.secondary">Product Quality Intelligence</Typography>
            </Box>
            <Box sx={{ flexGrow: 1 }} />
            <DemoContextSelector value={demoContext} onChange={setDemoContext} />
            <Chip size="small" label="Local · rule-based" color="secondary" variant="outlined" />
            <Stack direction="row" spacing={1} sx={{ ml: { md: 0.5 }, minWidth: 0, alignItems: "center" }}>
              <Avatar aria-label={`${user?.email ?? "User"}, ${isAdmin ? "Administrator" : "Business User"}`} sx={{ width: 34, height: 34, bgcolor: "#e5eef6", color: "primary.dark", fontSize: 13, fontWeight: 700 }}>
                {(user?.email?.[0] ?? "U").toUpperCase()}
              </Avatar>
              <Box sx={{ minWidth: 0, maxWidth: { xs: 126, sm: 190 } }}>
                <Typography noWrap variant="body2" sx={{ fontWeight: 650 }}>{user?.email}</Typography>
                <Typography variant="caption" color="text.secondary">{isAdmin ? "Administrator" : "Business User"}</Typography>
              </Box>
              <Button onClick={() => void logout()} size="small" variant="outlined">Sign out</Button>
            </Stack>
          </Box>
          <Box component="main" sx={{ p: { xs: 2, sm: 2.5, lg: 3.5 }, width: "100%", maxWidth: 1640, mx: "auto" }}>
            {error && <Alert role="alert" severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            {page === "overview" && <OverviewDashboard context={demoContext} onExploreFeedback={openFeedback} />}
            {page === "products" && <ProductExplorer context={demoContext} initialProductId={productToOpen} onExploreFeedback={(productId) => openFeedback(productId)} />}
            {page === "feedback" && <FeedbackExplorer key={`${feedbackProductId ?? "all"}:${contributingFeedbackIds?.join(",") ?? "all"}`} context={demoContext} initialProductId={feedbackProductId} initialFeedbackIds={contributingFeedbackIds} onProductOpen={(productId) => { setProductToOpen(productId); setPage("products"); }} />}
            {isAdmin && page === "ingestion" && <AdminIngestion />}
            {isAdmin && page === "conflicts" && <AdminConflictReview />}
            {isAdmin && page === "users" && <AdminUserManagement />}
          </Box>
        </Box>
      </Box>
    </PageFrame>
  );
}

function AuthenticatedContent() {
  const { user, loading } = useAuth();
  if (loading) {
    return <PageFrame><Container maxWidth="md" sx={{ py: 5 }}><Stack spacing={2} sx={{ alignItems: "center" }}><AuthBrand /><Typography role="status">Checking your session…</Typography></Stack></Container></PageFrame>;
  }
  if (!user) return <LoginPage />;
  if (user.must_change_password) return <ForcedPasswordChangePage />;
  return <ProductPulseWorkspace />;
}

export function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <BrowserRouter>
        <AuthProvider>
          <AuthenticatedContent />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
