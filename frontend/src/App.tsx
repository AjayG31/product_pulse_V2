import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Alert,
  Avatar,
  Box,
  Card,
  CardContent,
  Container,
  CssBaseline,
  Divider,
  Drawer,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  TextField,
  ThemeProvider,
  Tooltip,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { BrowserRouter, useLocation, useNavigate, useNavigationType } from "react-router";

import { AuthProvider, useAuth } from "./auth";
import { AdminConflictReview } from "./conflicts";
import { DemoContextSelector, FeedbackExplorer, OverviewDashboard, ProductExplorer, type DemoContext } from "./demo";
import { AdminIngestion } from "./ingestion";
import { theme } from "./theme/theme";
import { tokens } from "./theme/tokens";
import { AdminUserManagement } from "./users";
import { LiveAnnouncerProvider, SkipLink } from "./components/ui/AccessibilityFoundation";
import { ActionButton } from "./components/ui/ActionButton";
import { DEFAULT_FEEDBACK_ROUTE_STATE, parseWorkspaceRoute, serializeWorkspaceRoute, type FeedbackRouteState, type ProductListRouteState, type WorkspaceRouteState } from "./routeState";

const drawerWidth = 240;
const collapsedDrawerWidth = 64;
const collapsedNavigationStorageKey = "productpulse.navigation.collapsed";

function readCollapsedNavigation(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(collapsedNavigationStorageKey) === "true";
  } catch {
    return false;
  }
}

function PageFrame({ children }: { children: ReactNode }) {
  return <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}><SkipLink />{children}</Box>;
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <Stack direction="row" spacing={tokens.space.comfortable} sx={{ minWidth: 0, alignItems: "center" }}>
      <Box
        aria-hidden="true"
        sx={{
          width: 38,
          height: 38,
          borderRadius: 2,
          display: "grid",
          placeItems: "center",
          flexShrink: 0,
          bgcolor: tokens.brand.primary,
          color: tokens.text.inverse,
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
    <Stack spacing={tokens.space.comfortable} sx={{ mb: tokens.space.xl, color: "text.primary", alignItems: "center" }}>
      <Brand />
    </Stack>
  );
}

function SmallIcon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, ReactNode> = {
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    close: <><path d="m6 6 12 12M18 6 6 18" /></>,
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
      <Container component="main" id="main-content" tabIndex={-1} maxWidth="sm" sx={{ py: { xs: 6, md: 10 } }}>
        <AuthBrand />
        <Card variant="outlined">
          <CardContent>
            <Typography ref={headingRef} component="h1" variant="h4" tabIndex={-1} gutterBottom>Sign in</Typography>
            <Typography color="text.secondary" sx={{ mb: tokens.space.xl }}>Use your ProductPulse account to continue.</Typography>
            <Box component="form" onSubmit={submit} noValidate>
              <Stack spacing={tokens.space.lg}>
                {sessionExpired && <Alert role="alert" aria-live="assertive" severity="warning">Your session expired. Sign in again to continue.</Alert>}
                <TextField autoComplete="username" label="Email" name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required fullWidth />
                <TextField autoComplete="current-password" label="Password" name="password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required fullWidth />
                {error && <Alert role="alert" severity="error">{error}</Alert>}
                <ActionButton type="submit" intent="primary" disabled={loading || !csrfToken} disabledReason={loading ? "Sign-in is in progress." : "The sign-in security token is unavailable; try again later."}>
                  {loading ? "Signing in…" : "Sign in"}
                </ActionButton>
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
      <Container component="main" id="main-content" tabIndex={-1} maxWidth="sm" sx={{ py: { xs: 6, md: 10 } }}>
        <AuthBrand />
        <Card variant="outlined">
          <CardContent>
            <Typography component="h1" variant="h4" gutterBottom>Change your temporary password</Typography>
            <Typography color="text.secondary" sx={{ mb: tokens.space.xl }}>Set a new password before opening the application.</Typography>
            <Box component="form" onSubmit={submit} noValidate>
              <Stack spacing={tokens.space.lg}>
                <TextField autoComplete="current-password" label="Temporary password" name="current_password" type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} required fullWidth />
                <TextField autoComplete="new-password" label="New password" name="new_password" type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} required fullWidth />
                {error && <Alert role="alert" severity="error">{error}</Alert>}
                <ActionButton type="submit" intent="primary" disabled={loading || !currentPassword || !newPassword} disabledReason={loading ? "Password update is in progress." : "Enter both passwords to continue."}>
                  {loading ? "Updating password…" : "Update password"}
                </ActionButton>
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
  const location = useLocation();
  const navigateRoute = useNavigate();
  const navigationType = useNavigationType();
  const routeState = useMemo(() => parseWorkspaceRoute(location.search), [location.search]);
  const overviewFiltersKey = JSON.stringify(routeState.overviewFilters);
  const overviewFilters = useMemo(() => routeState.overviewFilters, [overviewFiltersKey]);
  const muiTheme = useTheme();
  const mobile = useMediaQuery("(max-width: 1023.95px)");
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [error, setError] = useState("");
  const [page, setPage] = useState<AppPage>(() => routeState.view);
  const [demoContext, setDemoContext] = useState<DemoContext>(() => ({ classifier_provider: routeState.classifier_provider, taxonomy_version_id: routeState.taxonomy_version_id }));
  const [contributingFeedbackIds, setContributingFeedbackIds] = useState<string[] | undefined>();
  const [productToOpen, setProductToOpen] = useState<string | undefined>(() => routeState.productId);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastLocationKeyRef = useRef(location.key);
  const [collapsed, setCollapsed] = useState(readCollapsedNavigation);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileAnchor, setProfileAnchor] = useState<HTMLElement | null>(null);
  const isAdmin = user?.role === "ADMIN";
  const sidebarWidth = collapsed && !mobile ? collapsedDrawerWidth : drawerWidth;
  const currentLabel = navigationItems.find((item) => item.key === page)?.label ?? "Overview Dashboard";
  const showAnalysisContext = page === "overview" || page === "products" || page === "feedback";
  const profileMenuOpen = Boolean(profileAnchor);

  useEffect(() => {
    const canonicalSearch = serializeWorkspaceRoute(routeState);
    if (canonicalSearch !== location.search) {
      navigateRoute({ pathname: location.pathname, search: canonicalSearch }, { replace: true });
    }
  }, [location.pathname, location.search, navigateRoute, routeState]);

  useEffect(() => {
    if (navigationType !== "POP") return;
    setPage(routeState.view);
    setDemoContext({ classifier_provider: routeState.classifier_provider, taxonomy_version_id: routeState.taxonomy_version_id });
    setProductToOpen(routeState.productId);
    setMobileOpen(false);
  }, [location.key, navigationType]);

  useEffect(() => {
    headingRef.current?.focus();
  }, [page]);

  useEffect(() => {
    if (location.key === lastLocationKeyRef.current) return;
    lastLocationKeyRef.current = location.key;
    if (navigationType === "POP") window.requestAnimationFrame(() => headingRef.current?.focus());
  }, [location.key, navigationType]);

  function writeWorkspaceRoute(next: WorkspaceRouteState, replace = false) {
    const search = serializeWorkspaceRoute(next);
    if (search === location.search) return;
    navigateRoute({ pathname: location.pathname, search }, { replace });
  }

  function changeAnalysisContext(next: DemoContext) {
    setDemoContext(next);
    setProductToOpen(undefined);
    setContributingFeedbackIds(undefined);
    writeWorkspaceRoute({
      ...routeState,
      classifier_provider: next.classifier_provider,
      taxonomy_version_id: next.taxonomy_version_id,
      productId: undefined,
      productList: { ...routeState.productList, page: 1 },
      feedback: { ...routeState.feedback, page: 1, feedbackId: undefined },
    });
  }

  function changeFeedbackRoute(next: FeedbackRouteState, replace = false, clearContributors = false) {
    if (clearContributors) setContributingFeedbackIds(undefined);
    writeWorkspaceRoute({ ...routeState, view: "feedback", productId: undefined, feedback: next }, replace);
  }

  function changeProductList(next: Partial<ProductListRouteState>, replace = false) {
    writeWorkspaceRoute({ ...routeState, productList: { ...routeState.productList, ...next } }, replace);
  }

  function openProduct(productId: string) {
    const dateContext = routeState.view === "feedback" ? routeState.feedback : routeState.view === "products" ? routeState.productList : routeState.overviewFilters;
    const nextRoute: WorkspaceRouteState = {
      ...routeState,
      view: "products",
      productId,
      productList: {
        ...routeState.productList,
        ...(dateContext.from_utc ? { from_utc: dateContext.from_utc } : {}),
        ...(dateContext.to_utc ? { to_utc: dateContext.to_utc } : {}),
      },
    };
    setPage("products");
    setProductToOpen(productId);
    writeWorkspaceRoute(nextRoute);
  }

  function openFeedback(filters: Partial<FeedbackRouteState> = {}, feedbackIds?: string[]) {
    setContributingFeedbackIds(feedbackIds);
    setPage("feedback");
    const dateContext = routeState.view === "overview" ? routeState.overviewFilters : routeState.view === "products" ? routeState.productList : routeState.feedback;
    const inherited = routeState.view === "feedback" ? routeState.feedback : {
      ...DEFAULT_FEEDBACK_ROUTE_STATE,
      ...(dateContext.from_utc ? { from_utc: dateContext.from_utc } : {}),
      ...(dateContext.to_utc ? { to_utc: dateContext.to_utc } : {}),
      ...(routeState.view === "overview" ? {
        source_type: routeState.overviewFilters.source_type,
        product_id: routeState.overviewFilters.product_id,
        supplier_id: routeState.overviewFilters.supplier_id,
        batch_id: routeState.overviewFilters.batch_id,
        category_code: routeState.overviewFilters.category_code,
        logical_defect_id: routeState.overviewFilters.logical_defect_id,
      } : {}),
    };
    const feedback = {
      ...inherited,
      page: 1,
      feedbackId: feedbackIds?.[0],
      ...filters,
    };
    writeWorkspaceRoute({ ...routeState, view: "feedback", productId: undefined, feedback });
  }

  function navigate(next: AppPage) {
    if (next === "feedback") openFeedback();
    else if (next === "overview" || next === "products") {
      const nextRoute: WorkspaceRouteState = next === "overview"
        ? {
            ...routeState,
            view: "overview",
            productId: undefined,
            overviewFilters: routeState.view === "overview" ? routeState.overviewFilters : {
              ...(routeState.productList.from_utc ? { from_utc: routeState.productList.from_utc } : {}),
              ...(routeState.productList.to_utc ? { to_utc: routeState.productList.to_utc } : {}),
            },
          }
        : { ...routeState, view: "products", productId: undefined };
      setPage(next);
      setProductToOpen(undefined);
      setContributingFeedbackIds(undefined);
      writeWorkspaceRoute(nextRoute);
    } else {
      setPage(next);
      setContributingFeedbackIds(undefined);
    }
    setMobileOpen(false);
  }

  function toggleDesktopNavigation() {
    const next = !collapsed;
    try {
      window.localStorage.setItem(collapsedNavigationStorageKey, String(next));
    } catch {
      // Navigation remains usable when browser storage is unavailable.
    }
    setCollapsed(next);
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
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column", color: tokens.navigation.railText, bgcolor: tokens.navigation.rail }}>
      <Box sx={{ px: collapsed && !mobile ? tokens.space.md : tokens.space.xl20, py: tokens.space.xl18, minHeight: 82, display: "flex", alignItems: "center" }}>
        <Tooltip title="ProductPulse — Product Quality Intelligence" placement="right" disableHoverListener={!collapsed || mobile}>
          <Box><Brand compact={collapsed && !mobile} /></Box>
        </Tooltip>
        {mobile && (
          <ActionButton intent="tertiary" aria-label="Close navigation" onClick={() => setMobileOpen(false)} sx={{ ml: "auto", color: tokens.navigation.railText }}>
            <SmallIcon name="close" />
          </ActionButton>
        )}
      </Box>
      <Divider sx={{ borderColor: tokens.navigation.railDivider }} />
      <Box component="nav" id="productpulse-navigation" aria-label="Main navigation" sx={{ px: collapsed && !mobile ? tokens.space.xs : tokens.space.comfortable, py: tokens.space.wide }}>
        <List component="div" disablePadding sx={{ display: "grid", gap: tokens.space.xs }}>
          {navigationItems.filter((item) => !item.admin || isAdmin).map((item) => (
            <Tooltip key={item.key} title={collapsed && !mobile ? item.label : ""} placement="right" disableHoverListener={!collapsed || mobile}>
              <ListItemButton
                selected={page === item.key}
                aria-pressed={page === item.key}
                aria-label={item.label}
                onClick={() => navigate(item.key)}
                sx={{
                  minHeight: 46,
                  px: collapsed && !mobile ? 1.5 : 1.5,
                  borderRadius: 2,
                  color: tokens.navigation.railMuted,
                  "&:hover": { bgcolor: tokens.navigation.railHover, color: tokens.navigation.railText },
                  "&.Mui-selected": { bgcolor: tokens.navigation.railSelected, color: tokens.navigation.railText },
                  "&.Mui-selected:hover": { bgcolor: tokens.navigation.railSelectedHover },
                  "&.Mui-focusVisible": { outline: "3px solid " + tokens.focus.onDark, outlineOffset: 2 },
                }}
              >
                <ListItemIcon sx={{ color: "inherit", minWidth: collapsed && !mobile ? 24 : 40 }}><SmallIcon name={item.icon} /></ListItemIcon>
                {(!collapsed || mobile) && <ListItemText primary={item.label} sx={{ "& .MuiListItemText-primary": { fontSize: 13.5, fontWeight: page === item.key ? 650 : 500 } }} />}
              </ListItemButton>
            </Tooltip>
          ))}
        </List>
      </Box>
      <Box sx={{ mt: "auto", px: tokens.space.lg, py: tokens.space.xl18 }}>
        {(!collapsed || mobile) && <>
          <Divider sx={{ mb: tokens.space.md, borderColor: tokens.navigation.railDivider }} />
          <Typography sx={{ color: tokens.navigation.railText, fontSize: 11, fontWeight: 700 }}>LOCAL CLASSIFICATION</Typography>
          <Typography sx={{ color: tokens.navigation.railMuted, fontSize: 11, mt: tokens.space.xs }}>Rule-based · synthetic source data</Typography>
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
          transitionDuration={reducedMotion ? 0 : undefined}
          ModalProps={{ keepMounted: true }}
          sx={{
            width: mobile ? drawerWidth : sidebarWidth,
            flexShrink: 0,
            "& .MuiDrawer-paper": {
              width: mobile ? drawerWidth : sidebarWidth,
              boxSizing: "border-box",
              border: 0,
              bgcolor: tokens.navigation.rail,
              color: tokens.navigation.railText,
              transition: reducedMotion ? "none" : muiTheme.transitions.create("width", { duration: muiTheme.transitions.duration.shortest }),
            },
          }}
        >
          {drawer}
        </Drawer>
        <Box sx={{ minWidth: 0, flexGrow: 1, display: "flex", flexDirection: "column" }}>
          <Box component="header" sx={{ px: { xs: tokens.space.md, sm: tokens.space.xl20, lg: tokens.space.xl }, py: tokens.space.md, bgcolor: "background.paper", borderBottom: 1, borderColor: "divider", display: "flex", alignItems: "center", gap: tokens.space.md, flexWrap: "wrap", minHeight: 76 }}>
            <ActionButton
              intent="tertiary"
              onClick={() => mobile ? setMobileOpen(true) : toggleDesktopNavigation()}
              aria-label={mobile ? "Open navigation" : collapsed ? "Expand navigation" : "Collapse navigation"}
              aria-expanded={mobile ? mobileOpen : !collapsed}
              aria-controls="productpulse-navigation"
              sx={{ p: tokens.space.sm }}
            >
              <SmallIcon name="menu" />
            </ActionButton>
            <Box sx={{ minWidth: 150, flexGrow: { xs: 1, md: 0 } }}>
              <Typography ref={headingRef} component="h1" variant="h2" tabIndex={-1} sx={{ outline: "none", "&:focus": { outline: "3px solid", outlineColor: tokens.focus.onLight, outlineOffset: 4, borderRadius: 1 } }}>{currentLabel}</Typography>
            </Box>
            <Box sx={{ flexGrow: 1 }} />
            {showAnalysisContext && <DemoContextSelector value={demoContext} onChange={changeAnalysisContext} />}
            <ActionButton
              intent="tertiary"
              aria-label="Open profile menu"
              aria-haspopup="menu"
              aria-expanded={profileMenuOpen}
              aria-controls={profileMenuOpen ? "profile-menu-list" : undefined}
              onClick={(event) => setProfileAnchor(event.currentTarget)}
              startIcon={(
                <Avatar aria-hidden="true" sx={{ width: 30, height: 30, bgcolor: tokens.brand.light, color: "primary.dark", fontSize: 13, fontWeight: 700 }}>
                  {(user?.email?.[0] ?? "U").toUpperCase()}
                </Avatar>
              )}
              sx={{ minHeight: 40, px: tokens.space.comfortable, flexShrink: 0 }}
            >
              Profile
            </ActionButton>
            <Menu
              anchorEl={profileAnchor}
              open={profileMenuOpen}
              onClose={() => setProfileAnchor(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
              transformOrigin={{ vertical: "top", horizontal: "right" }}
              slotProps={{ list: { id: "profile-menu-list", "aria-label": "Profile menu" } }}
            >
              <Box component="li" role="presentation" sx={{ px: tokens.space.lg, py: tokens.space.comfortable, listStyle: "none", minWidth: 220 }}>
                <Typography variant="body2" sx={{ fontWeight: 650, overflowWrap: "anywhere" }}>{user?.email}</Typography>
                <Typography variant="caption" color="text.secondary">{isAdmin ? "Administrator" : "Business User"}</Typography>
              </Box>
              <Divider component="li" role="separator" />
              <MenuItem onClick={() => { setProfileAnchor(null); void logout(); }}>Sign out</MenuItem>
            </Menu>
          </Box>
          <Box component="main" id="main-content" tabIndex={-1} sx={{ p: page === "overview" ? { xs: tokens.space.md, sm: tokens.space.lg, lg: tokens.space.xl } : { xs: 2, sm: 2.5, lg: 3.5 }, boxSizing: "border-box", width: "100%", maxWidth: 1640, mx: "auto", minWidth: 0 }}>
            {error && <Alert role="alert" severity="error" sx={{ mb: tokens.space.lg }}>{error}</Alert>}
            {page === "overview" && <OverviewDashboard context={demoContext} filters={overviewFilters} onExploreFeedback={openFeedback} onProductOpen={openProduct} />}
            {page === "products" && <ProductExplorer context={demoContext} initialProductId={productToOpen} productListState={routeState.productList} onProductListStateChange={changeProductList} onProductSelect={(productId) => writeWorkspaceRoute({ ...routeState, productId })} onExploreFeedback={(productId) => openFeedback(productId)} />}
            {page === "feedback" && <FeedbackExplorer key={contributingFeedbackIds?.join(",") ?? "all"} context={demoContext} initialFeedbackIds={contributingFeedbackIds} routeState={routeState.feedback} onRouteChange={(next) => changeFeedbackRoute(next, false, true)} onFeedbackSelect={(feedbackId) => changeFeedbackRoute({ ...routeState.feedback, feedbackId }, false, true)} onProductOpen={openProduct} />}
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
    return <PageFrame><Container component="main" id="main-content" tabIndex={-1} maxWidth="md" sx={{ py: 5 }}><Stack spacing={tokens.space.lg} sx={{ alignItems: "center" }}><AuthBrand /><Typography component="h1" variant="h4">Checking your session</Typography><Typography role="status">Checking your session…</Typography></Stack></Container></PageFrame>;
  }
  if (!user) return <LoginPage />;
  if (user.must_change_password) return <ForcedPasswordChangePage />;
  return <ProductPulseWorkspace />;
}

export function App() {
  return (
    <LiveAnnouncerProvider>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <BrowserRouter>
          <AuthProvider>
            <AuthenticatedContent />
          </AuthProvider>
        </BrowserRouter>
      </ThemeProvider>
    </LiveAnnouncerProvider>
  );
}
