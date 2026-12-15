import { StrictMode, useEffect, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  BrowserRouter,
  Outlet,
  Routes,
  Route,
  Link,
  Navigate,
  useLocation,
} from "react-router";
import { MotionConfig } from "framer-motion";

import { Skeleton } from "./components/ui";
import { Dashboard } from "./preview/Dashboard";

import { modules, destinations } from "./navigation";
import "@fontsource-variable/inter";
import "./styles.css";
import { Placeholder } from "./Pages";
import { StaffAccess } from "./StaffAccess";
import { AuthProvider, Protected } from "./auth";
const Consultations = lazy(() => import("./consultations/Consultations"));
import type { Destination } from "./navigation";
const Admissions = lazy(() => import("./ipd/Admissions"));
const Billing = lazy(() => import("./billing/Billing"));
const Settings = lazy(() => import("./billing/Settings"));
const Doctors = lazy(() => import("./opd/Doctors"));
const Appointments = lazy(() => import("./opd/Appointments"));
const Patients = lazy(() => import("./patients/Patients"));
const Users = lazy(() => import("./Users").then((m) => ({ default: m.Users })));
function Module({ page }: { page: Destination }) {
  if (page.path === "/dashboard") return <Dashboard />;
  if (page.path === "/admissions") return <Admissions />;
  if (page.path === "/billing") return <Billing />;
  if (page.path === "/settings") return <Settings />;
  if (page.path === "/patients") return <Patients />;
  if (page.path === "/users") return <Users />;
  if (page.path === "/consultations") return <Consultations />;
  if (page.path === "/appointments") return <Appointments />;
  if (page.path === "/doctors") return <Doctors />;
  return <Placeholder page={page} />;
}
const Shell = lazy(() => import("./Shell").then((m) => ({ default: m.Shell })));
const StatusPage = lazy(() =>
  import("./StatusPage").then((m) => ({ default: m.StatusPage })),
);
function PageTitle() {
  const { pathname } = useLocation();
  useEffect(() => {
    document.title =
      (destinations.find((d) => d.path === pathname)?.title ?? "HIMS") +
      " · HIMS";
  }, [pathname]);
  return null;
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <PageTitle />
        <Suspense
          fallback={
            <div
              role="status"
              aria-label="Loading workspace"
              className="mx-auto max-w-5xl p-8"
            >
              <Skeleton className="mb-8 h-12 w-1/2" />
              <Skeleton className="h-44" />
            </div>
          }
        >
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route
              element={
                <AuthProvider>
                  <Outlet />
                </AuthProvider>
              }
            >
              <Route path="/login" element={<StaffAccess />} />
              <Route element={<Protected />}>
                <Route
                  path="/change-password"
                  element={<StaffAccess change />}
                />
                <Route element={<Shell />}>
                  {modules.map((page) => (
                    <Route
                      key={page.path}
                      path={page.path}
                      element={<Module page={page} />}
                    />
                  ))}
                </Route>
              </Route>
            </Route>
            <Route path="/status" element={<StatusPage />} />
            <Route
              path="*"
              element={
                <main className="p-12 text-center">
                  <h1 className="mb-4 text-2xl font-bold">Page not found</h1>
                  <Link className="underline" to="/dashboard">
                    Return to dashboard
                  </Link>
                </main>
              }
            />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
