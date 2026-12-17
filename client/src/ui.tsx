// Общие мелкие элементы интерфейса: иконки, вибро-отклик и тосты.
// Вынесены отдельно, чтобы экраны грузились кусками (код-сплиттинг) без общего бандла.
import { tg } from "./tg";

const ICONS: Record<string, string> = {
  spark: '<path d="M12 3l2.1 6.4L20.5 11l-6.4 2.1L12 19.5l-2.1-6.4L3.5 11l6.4-1.6Z"/>',
  moon: '<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.8 6.8 0 0 0 11 11Z"/>',
  chest:
    '<path d="M3.5 8.5h17V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M3.5 8.5A3.5 3.5 0 0 1 7 5h10a3.5 3.5 0 0 1 3.5 3.5"/><path d="M12 8.5v5"/>',
  album:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M3.5 15l4.5-4.5 3.5 3.5 3-3 5.5 5.5"/>',
  user: '<circle cx="12" cy="8" r="3.8"/><path d="M4.8 20.5a7.2 7.2 0 0 1 14.4 0"/>',
  star: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8Z"/>',
  bag: '<path d="M5 8.5h14l-1 11a2 2 0 0 1-2 1.8H8a2 2 0 0 1-2-1.8Z"/><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5"/>',
  close: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  check: '<path d="M4.5 12.5l5 5L19.5 6.5"/>',
  sound:
    '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z"/><path d="M15.5 9a4.2 4.2 0 0 1 0 6"/><path d="M18 6.5a7.6 7.6 0 0 1 0 11"/>',
  mute:
    '<path d="M4 9.5v5h3.5L12 18V6L7.5 9.5Z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 7.6v.4"/>',
  bell: '<path d="M6 16.5h12l-1.5-2.2V11a4.5 4.5 0 0 0-9 0v3.3Z"/><path d="M10 19a2 2 0 0 0 4 0"/>',
  share: '<path d="M12 15V4"/><path d="M8 8l4-4 4 4"/><path d="M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13"/>',
  heart: '<path d="M12 20.3 4.8 13.4a4.6 4.6 0 0 1 6.5-6.5l.7.7.7-.7a4.6 4.6 0 0 1 6.5 6.5Z"/>',
};

export function Icon({ name, cls = "" }: { name: string; cls?: string }) {
  return (
    <svg
      className={cls}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] ?? ICONS.spark }}
    />
  );
}

export function haptic(kind: "light" | "success" | "error" = "light") {
  const app = tg() as unknown as
    | { HapticFeedback?: { impactOccurred?(s: string): void; notificationOccurred?(s: string): void } }
    | null;
  try {
    if (kind === "success") app?.HapticFeedback?.notificationOccurred?.("success");
    else if (kind === "error") app?.HapticFeedback?.notificationOccurred?.("error");
    else app?.HapticFeedback?.impactOccurred?.("light");
  } catch {
    /* не в Telegram */
  }
}

export function toast(message: string, kind: "" | "good" | "error" = "") {
  const layer = document.getElementById("toasts");
  if (!layer) return;
  const el = document.createElement("div");
  el.className = `toast ${kind ? `is-${kind}` : ""}`;
  el.textContent = message;
  layer.append(el);
  setTimeout(() => {
    el.style.transition = "opacity 240ms, transform 240ms";
    el.style.opacity = "0";
    el.style.transform = "translateY(6px)";
    setTimeout(() => el.remove(), 260);
  }, 2600);
}
