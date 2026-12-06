import { useEffect, useState } from "react";

export type Route =
  | "home"
  | "book"
  | "payment"
  | "success"
  | "dashboard"
  | "directory"
  | "contact"
  | "admin"
  | "measure"
  | "deficit";

const ROUTES: Route[] = [
  "home",
  "book",
  "payment",
  "success",
  "dashboard",
  "directory",
  "contact",
  "admin",
  "measure",
  "deficit",
];

export interface HashParams {
  src?: string;
  program?: string;
  coach?: string;
  booking?: string;
  token?: string;
  gateway?: string;
  cancelled?: string;
}

const parseRoute = (): Route => {
  const withoutHash = window.location.hash.replace(/^#\/?/, "");
  const routeSegment = withoutHash.split("?")[0] ?? "";
  return (ROUTES as string[]).includes(routeSegment) ? (routeSegment as Route) : "home";
};

export const parseHashParams = (): HashParams => {
  const out: HashParams = {};
  const parts = window.location.hash.split("?");
  const searchPart = parts[1] || window.location.search.replace(/^\?/, "");
  if (!searchPart) return out;
  const params = new URLSearchParams(searchPart);
  const src = params.get("src");
  const program = params.get("program");
  const coach = params.get("coach");
  const booking = params.get("booking");
  const token = params.get("token");
  const gateway = params.get("gateway");
  const cancelled = params.get("cancelled");
  if (src) out.src = src;
  if (program) out.program = program;
  if (coach) out.coach = coach;
  if (booking) out.booking = booking;
  if (token) out.token = token;
  if (gateway) out.gateway = gateway;
  if (cancelled) out.cancelled = cancelled;
  return out;
};

export function useRoute(): [Route, (r: Route, query?: string) => void] {
  const [route, setRoute] = useState<Route>(parseRoute);

  useEffect(() => {
    const onChange = () => {
      setRoute(parseRoute());
      window.scrollTo({ top: 0, behavior: "instant" });
    };
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);

  const go = (r: Route, query?: string) => {
    const targetHash = r === "home" ? (query ? `/?${query}` : "/") : `/${r}${query ? `?${query}` : ""}`;
    if (window.location.hash === `#${targetHash}` || (r === "home" && !query && !window.location.hash)) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    window.location.hash = targetHash;
  };

  return [route, go];
}
