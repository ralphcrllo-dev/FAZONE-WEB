// Progressive Web App registration, install prompt & connectivity observers

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferredInstallPrompt: BeforeInstallPromptEvent | null = null;
const installListeners = new Set<() => void>();

export function isRunningStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    nav.standalone === true
  );
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function hasInstallPrompt(): boolean {
  return deferredInstallPrompt !== null;
}

export async function triggerInstallPrompt(): Promise<"accepted" | "dismissed" | "unavailable"> {
  if (!deferredInstallPrompt) return "unavailable";
  try {
    await deferredInstallPrompt.prompt();
    const res = await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    for (const cb of installListeners) cb();
    return res.outcome;
  } catch {
    return "unavailable";
  }
}

export function subscribeInstallState(cb: () => void): () => void {
  installListeners.add(cb);
  return () => {
    installListeners.delete(cb);
  };
}

export function registerPwaLifecycle(): void {
  if (typeof window === "undefined") return;

  window.addEventListener("beforeinstallprompt", (ev) => {
    ev.preventDefault();
    deferredInstallPrompt = ev as BeforeInstallPromptEvent;
    for (const cb of installListeners) cb();
  });

  window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    for (const cb of installListeners) cb();
  });

  if ("serviceWorker" in navigator) {
    const startRegister = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // Ignore registration issues in non-SW test sandboxes
      });
    };
    if (document.readyState === "complete") {
      startRegister();
    } else {
      window.addEventListener("load", startRegister, { once: true });
    }
  }
}

export function subscribeConnectivity(cb: (online: boolean) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const emit = () => cb(typeof navigator !== "undefined" ? navigator.onLine !== false : true);
  window.addEventListener("online", emit);
  window.addEventListener("offline", emit);
  return () => {
    window.removeEventListener("online", emit);
    window.removeEventListener("offline", emit);
  };
}
