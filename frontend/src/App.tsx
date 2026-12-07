import { useEffect, useState, type FormEvent } from "react";
import {
  Alert,
  AppBar,
  Box,
  Button,
  Card,
  CardContent,
  Container,
  CssBaseline,
  Stack,
  TextField,
  ThemeProvider,
  Toolbar,
  Typography,
  createTheme,
} from "@mui/material";
import { BrowserRouter } from "react-router";

import { AuthProvider, useAuth } from "./auth";
import { AdminConflictReview } from "./conflicts";
import { DemoContextSelector, FeedbackExplorer, OverviewDashboard, ProductExplorer, type DemoContext } from "./demo";
import { AdminIngestion } from "./ingestion";
import { AdminUserManagement } from "./users";

const theme = createTheme({
  palette: {
    primary: { main: "#17324d" },
    background: { default: "#f4f7fa" },
  },
});

function PageFrame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AppBar position="static">
        <Toolbar>
          <Typography component="span" variant="h6">
            ProductPulse
          </Typography>
        </Toolbar>
      </AppBar>
      {children}
    </>
  );
}

function LoginPage() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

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
      <Container maxWidth="sm" sx={{ py: 6 }}>
        <Card variant="outlined">
          <CardContent>
            <Typography component="h1" variant="h4" gutterBottom>
              Sign in
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>
              Use your ProductPulse account to continue.
            </Typography>
            <Box component="form" onSubmit={submit} noValidate>
              <Stack spacing={2}>
                <TextField
                  autoComplete="username"
                  label="Email"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  fullWidth
                />
                <TextField
                  autoComplete="current-password"
                  label="Password"
                  name="password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  fullWidth
                />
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
      <Container maxWidth="sm" sx={{ py: 6 }}>
        <Card variant="outlined">
          <CardContent>
            <Typography component="h1" variant="h4" gutterBottom>
              Change your temporary password
            </Typography>
            <Typography color="text.secondary" sx={{ mb: 3 }}>
              Set a new password before opening the application.
            </Typography>
            <Box component="form" onSubmit={submit} noValidate>
              <Stack spacing={2}>
                <TextField
                  autoComplete="current-password"
                  label="Temporary password"
                  name="current_password"
                  type="password"
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  required
                  fullWidth
                />
                <TextField
                  autoComplete="new-password"
                  label="New password"
                  name="new_password"
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  slotProps={{ htmlInput: { minLength: 15, maxLength: 128 } }}
                  helperText="Use 15 to 128 characters. Spaces and Unicode are allowed."
                  required
                  fullWidth
                />
                {error && <Alert role="alert" severity="error">{error}</Alert>}
                <Button type="submit" variant="contained" disabled={loading || !currentPassword || !newPassword}>
                  {loading ? "Updating password…" : "Change password"}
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

function ProductPulseWorkspace() {
  const { user, signOut } = useAuth();
  const [error, setError] = useState("");
  const [page, setPage] = useState<AppPage>("overview");
  const [demoContext, setDemoContext] = useState<DemoContext>({ classifier_provider: "", taxonomy_version_id: "" });
  const [feedbackProductId, setFeedbackProductId] = useState<string | undefined>();
  const [contributingFeedbackIds, setContributingFeedbackIds] = useState<string[] | undefined>();
  const [productToOpen, setProductToOpen] = useState<string | undefined>();

  function openFeedback(productId?: string, feedbackIds?: string[]) {
    setFeedbackProductId(productId);
    setContributingFeedbackIds(feedbackIds);
    setPage("feedback");
  }

  async function logout() {
    try {
      setError("");
      await signOut();
    } catch {
      setError("Sign out could not be completed. Try again.");
    }
  }

  return (
    <PageFrame>
      <Container maxWidth="xl" sx={{ py: 4 }}>
        <Stack direction="row" sx={{ mb: 3, justifyContent: "space-between", alignItems: "center" }}>
          <Typography component="h1" variant="h4">
            ProductPulse leadership demo
          </Typography>
          <Button onClick={logout} variant="outlined">Sign out</Button>
        </Stack>
        {error && <Alert role="alert" severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Typography color="text.secondary">Signed in as {user?.email} · {user?.role === "ADMIN" ? "Administrator" : "Business User"}</Typography>
        <DemoContextSelector value={demoContext} onChange={setDemoContext} />
        <Stack direction="row" spacing={1} sx={{ mb: 3, flexWrap: "wrap" }} aria-label="Main navigation">
          {([
            ["overview", "Overview Dashboard"],
            ["products", "Product Intelligence"],
            ["feedback", "Feedback Explorer"],
          ] as const).map(([key, label]) => (
            <Button key={key} variant={page === key ? "contained" : "outlined"} aria-pressed={page === key} onClick={() => {
              if (key === "feedback") openFeedback();
              else setPage(key);
            }}>{label}</Button>
          ))}
          {user?.role === "ADMIN" && ([
            ["ingestion", "CSV upload"],
            ["conflicts", "Conflict review"],
            ["users", "Users"],
          ] as const).map(([key, label]) => (
            <Button key={key} variant={page === key ? "contained" : "outlined"} aria-pressed={page === key} onClick={() => setPage(key)}>{label}</Button>
          ))}
        </Stack>
        {page === "overview" && <OverviewDashboard context={demoContext} onExploreFeedback={openFeedback} />}
        {page === "products" && <ProductExplorer context={demoContext} initialProductId={productToOpen} onExploreFeedback={(productId) => openFeedback(productId)} />}
        {page === "feedback" && <FeedbackExplorer key={`${feedbackProductId ?? "all"}:${contributingFeedbackIds?.join(",") ?? "all"}`} context={demoContext} initialProductId={feedbackProductId} initialFeedbackIds={contributingFeedbackIds} onProductOpen={(productId) => { setProductToOpen(productId); setPage("products"); }} />}
        {user?.role === "ADMIN" && page === "ingestion" && <AdminIngestion />}
        {user?.role === "ADMIN" && page === "conflicts" && <AdminConflictReview />}
        {user?.role === "ADMIN" && page === "users" && <AdminUserManagement />}
      </Container>
    </PageFrame>
  );
}

function AuthenticatedContent() {
  const { user, loading } = useAuth();
  if (loading) {
    return <PageFrame><Container maxWidth="md" sx={{ py: 5 }}><Typography role="status">Checking your session…</Typography></Container></PageFrame>;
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
