import { MOTION_STORAGE_KEY, REDUCED_MOTION_QUERY } from "@/lib/motion";
import { appearanceBootstrap } from "@/lib/account/appearance";

const initializeMotion = `(() => {
  ${appearanceBootstrap}
  let preference;
  try { preference = localStorage.getItem(${JSON.stringify(MOTION_STORAGE_KEY)}); } catch {}
  if (account?.[2] === "ON" || account?.[2] === "OFF") preference = account[2].toLowerCase();
  if (account?.[2] === "SYSTEM") preference = null;
  const enabled = preference === "on" ||
    (preference !== "off" && !matchMedia(${JSON.stringify(REDUCED_MOTION_QUERY)}).matches);
  document.documentElement.dataset.motion = enabled ? "on" : "off";
})();`;

export function MotionScript() {
  return <script dangerouslySetInnerHTML={{ __html: initializeMotion }} />;
}
