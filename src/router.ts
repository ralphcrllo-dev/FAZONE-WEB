import { useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";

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

const SECTION_ANCHORS = new Set(["how-it-works", "curriculum", "analyzer", "faq"]);

function readRouteAndParams(): { route: Route; params: HashParams; unknownRoute: string | null } {
  const rawHash = window.location.hash;
  const raw = rawHash.replace(/^#\/?/, "");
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
    return { route: LEGACY_ALIASES[slug]!, params, unknownRoute: null };
  }

  if (!slug || (ROUTES as readonly string[]).includes(slug)) {
    return { route: (slug as Route) || "home", params, unknownRoute: null };
  }

  // Allow plain in-page section anchors (#how-it-works) on the home page without showing a 404 screen
  if (!rawHash.startsWith("#/") && SECTION_ANCHORS.has(slug)) {
    return { route: "home", params, unknownRoute: null };
  }

  return { route: "home", params, unknownRoute: slug };
}

export function parseHashParams(): HashParams {
  return readRouteAndParams().params;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true
  );
}

function transitionViewUpdate(apply: () => void) {
  const doc = typeof document !== "undefined" ? (document as Document & {
    startViewTransition?: (cb: () => void) => { finished: Promise<void> };
  }) : null;
  if (!doc?.startViewTransition || prefersReducedMotion()) {
    apply();
    return;
  }
  try {
    doc.startViewTransition(() => {
      flushSync(apply);
    });
  } catch {
    apply();
  }
}

export function useRoute() {
  const [state, setState] = useState<{ route: Route; params: HashParams; unknownRoute: string | null }>(() =>
    readRouteAndParams()
  );

  useEffect(() => {
    const onHash = () => {
      transitionViewUpdate(() => setState(readRouteAndParams()));
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = useCallback((next: Route, query?: string) => {
    const hash = next === "home" && !query ? "#/" : `#/${next}${query ? `?${query}` : ""}`;
    if (window.location.hash !== hash) {
      window.location.hash = hash;
    } else {
      transitionViewUpdate(() => setState(readRouteAndParams()));
    }
    window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, []);

  return { route: state.route, params: state.params, unknownRoute: state.unknownRoute, go };
}
