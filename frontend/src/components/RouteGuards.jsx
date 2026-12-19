import { Navigate, Outlet, useLocation } from "react-router-dom";
import { getSessionUser, homeFor } from "../lib/session";

/** Pages behind the login: without a session, go to /login and come back after. */
export function RequireAuth() {
  const location = useLocation();
  if (!getSessionUser()) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <Outlet />;
}

/** Pages for one role only; anyone else goes to their own start page. */
export function RequireRole({ role }) {
  const user = getSessionUser();
  if (user?.role !== role) return <Navigate to={homeFor(user?.role)} replace state={{ denied: true }} />;
  return <Outlet />;
}
