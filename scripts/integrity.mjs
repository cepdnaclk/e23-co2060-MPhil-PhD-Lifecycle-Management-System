import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";

const git = (...args) => execFileSync("git", ["--no-optional-locks", ...args], {
  encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 32 * 1024 * 1024,
});
function optional(...args) {
  try { return git(...args).trim(); } catch { return null; }
}
const paths = (...args) => git(...args).split("\0").filter(Boolean);
const commit = ref => optional("rev-parse", "--verify", "--end-of-options", ref + "^{commit}");

function assetStatus(ref, disk = false) {
  const files = new Set(paths("ls-tree", "-r", "-z", "--name-only", ref));
  const required = readFileSync("scripts/required-assets.txt", "utf8").trim().split(/\r?\n/);
  if (!required.length || required.some(p => !/^(public|src\/app\/fonts)\//.test(p) || p.includes(".."))) {
    throw Error("Invalid asset manifest");
  }
  const missing = required.filter(p => !files.has(p));
  const absentOnDisk = disk ? required.filter(p => {
    const file = lstatSync(p, { throwIfNoEntry: false });
    return !file?.isFile() || !file.size;
  }) : [];
  const unlisted = [...files].filter(p => /^(public|src\/app\/fonts)\//.test(p) && !required.includes(p));
  return { missing, absentOnDisk, unlisted };
}

function relation(local, remote) {
  if (!local) return { state: "NO_LOCAL_MAIN" };
  const [ahead, behind] = git("rev-list", "--left-right", "--count", local + "..." + remote)
    .trim().split(/\s+/).map(Number);
  const state = ahead && behind ? "DIVERGED" : ahead ? "AHEAD" : behind ? "BEHIND" : "SYNCHRONIZED";
  return { state, ahead, behind, differences: paths("diff", "--name-only", "--no-renames", "-z", remote, local) };
}

// Fetch only the named head. Leave local branches, remote-tracking refs and FETCH_HEAD alone.
function remoteTip(name) {
  const ref = "refs/heads/" + name;
  git("check-ref-format", ref);
  const resolve = () => git("ls-remote", "--exit-code", "--refs", "origin", ref).trim().split("\t")[0];
  const sha = resolve();
  git("fetch", "--no-tags", "--no-prune", "--no-write-fetch-head", "--no-auto-maintenance",
    "--no-recurse-submodules", "--refmap=", "origin", ref);
  if (resolve() !== sha || commit(sha) !== sha) throw Error("Unstable remote");
  return sha;
}

function inspect() {
  const { values: args } = parseArgs({ options: {
    assets: { type: "boolean" }, branch: { type: "string" },
    expect: { type: "string" }, base: { type: "string" },
  } });
  const head = commit("HEAD");
  const branch = optional("symbolic-ref", "-q", "--short", "HEAD");
  const main = commit("refs/heads/main");
  const assets = assetStatus(head, true);
  if (args.assets) {
    console.log(JSON.stringify(assets));
    if (Object.values(assets).some(items => items.length)) process.exitCode = 1;
    return;
  }
  const tree = {
    staged: paths("diff", "--cached", "--name-only", "-z"),
    unstaged: paths("diff", "--name-only", "-z"),
    untracked: paths("ls-files", "--others", "--exclude-standard", "-z"),
    ignoredSource: paths("ls-files", "--others", "--ignored", "--exclude-standard", "-z", "--",
      "public", "src", "tests", "scripts", "prisma/migrations"),
  };
  const dirty = Boolean(git("status", "--porcelain=v1", "-z", "--untracked-files=all"));
  console.log(JSON.stringify({ branch, head, main, kind: !branch ? "DETACHED" : branch === "main" ? "MAIN" : "FEATURE",
    dirty, ...tree, assets }, null, 2));
  if (git("rev-parse", "--is-shallow-repository").trim() === "true") throw Error("Shallow repository");
  const remoteMain = remoteTip("main");
  const target = args.branch || "main";
  const remote = target === "main" ? remoteMain : remoteTip(target);
  const localMain = relation(main, remoteMain);
  const remoteAssets = assetStatus(remote);
  const result = { remoteMain, localMain, headVsMain: relation(head, remoteMain), target,
    remote, headVsTarget: relation(head, remote), remoteAssets };
  if (args.expect || args.base) {
    const expected = commit(args.expect || "HEAD");
    const base = args.base ? commit(args.base) : optional("merge-base", expected, remoteMain);
    if (!expected || !base || optional("merge-base", base, expected) !== base) throw Error("Invalid comparison");
    const intended = new Set(paths("diff", "--no-renames", "--name-only", "-z", base, expected));
    if (!intended.size && expected !== remote) throw Error("Supply the original pre-merge base");
    const differences = paths("diff", "--name-only", "--no-renames", "-z", expected, remote).filter(p => intended.has(p));
    result.expectation = { base, expected, changedPaths: intended.size, differences,
      state: differences.length ? "EXPECTED_CHANGES_MISSING_OR_MODIFIED" : "EXPECTED_PATHS_MATCH" };
    if (differences.length) process.exitCode = 1;
  }
  console.log(JSON.stringify(result, null, 2));
  if (dirty || tree.ignoredSource.length || [assets, remoteAssets].some(a => Object.values(a).some(v => v.length))) {
    console.error("Review local changes and required assets before claiming a clean checkout.");
    process.exitCode = 1;
  }
  if (localMain.state !== "SYNCHRONIZED") console.error("Inspect main history in isolation. Preserve local commits before any integration.");
  if (branch === "main" && localMain.state !== "SYNCHRONIZED") process.exitCode = 1;
  if (branch !== "main") console.error("Review intentional feature differences and verify the pushed SHA separately.");
}
try { inspect(); } catch {
  console.error("Verification incomplete. Check full history, origin access, branch names, expected base and assets. Retry if the remote moved.");
  process.exitCode = 2;
}
