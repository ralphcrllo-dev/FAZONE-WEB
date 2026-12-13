import { useCallback, useEffect, useState } from "react";

export type Route =
  | "home"
  | "login"
  | "register"
  | "enroll"
  | "payment"
  | "success"
  | "app"
  | "measure"
  | "deficit"
  | "contact"
  | "admin";

export const ROUTES: readonly Route[] = [
  "home",
  "login",
  "register",
  "enroll",
  "payment",
  "success",
  "app",
  "measure",
  "deficit",
  "contact",
  "admin",
];

export type HashParams = Record<string, string>;

const LEGACY_ALIASES: Record<string, Route> = {
  book: "enroll",
  dashboard: "app",
  portal: "app",
  programs: "home",
  directory: "home",
};

function readRouteAndParams(): { route: Route; params: HashParams } {
  const raw = window.location.hash.replace(/^#\/?/, "");
  const qIndex = raw.indexOf("?");
  const slug = (qIndex >= 0 ? raw.slice(0, qIndex) : raw).split("/")[0]?.toLowerCase() ?? "";
  const query = qIndex >= 0 ? raw.slice(qIndex + 1) : "";

  const params: HashParams = {};
  if (query) {
    const sp = new URLSearchParams(query);
    sp.forEach((v, k) => {
      params[k] = v;
    });
  }

  if (slug in LEGACY_ALIASES) {
    return { route: LEGACY_ALIASES[slug]!, params };
  }

  const found = ROUTES.includes(slug as Route) ? (slug as Route) : "home";
  return { route: found, params };
}

export function parseHashParams(): HashParams {
  return readRouteAndParams().params;
}

export function useRoute() {
  const [state, setState] = useState<{ route: Route; params: HashParams }>(() => readRouteAndParams());

  useEffect(() => {
    const onHash = () => setState(readRouteAndParams());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = useCallback((next: Route, query?: string) => {
    const hash = next === "home" && !query ? "#/" : `#/${next}${query ? `?${query}` : ""}`;
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    } else {
      setState(readRouteAndParams());
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  return { route: state.route, params: state.params, go };
}
