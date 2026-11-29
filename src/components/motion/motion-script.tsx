import { MOTION_STORAGE_KEY, REDUCED_MOTION_QUERY } from "@/lib/motion";

const initializeMotion = `(() => {
  let preference;
  try { preference = localStorage.getItem(${JSON.stringify(MOTION_STORAGE_KEY)}); } catch {}
  const enabled = preference === "on" ||
    (preference !== "off" && !matchMedia(${JSON.stringify(REDUCED_MOTION_QUERY)}).matches);
  document.documentElement.dataset.motion = enabled ? "on" : "off";
})();`;

export function MotionScript() {
  return <script dangerouslySetInnerHTML={{ __html: initializeMotion }} />;
}
