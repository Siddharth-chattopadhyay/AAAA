import { argv, parallel, series, task, tscTask } from "just-scripts";
import {
  BundleTaskParameters,
  CopyTaskParameters,
  bundleTask,
  cleanTask,
  cleanCollateralTask,
  copyTask,
  coreLint,
  mcaddonTask,
  setupEnvironment,
  ZipTaskParameters,
  STANDARD_CLEAN_PATHS,
  DEFAULT_CLEAN_DIRECTORIES,
  getOrThrowFromProcess,
  watchTask,
  zipTask,
} from "@minecraft/core-build-tasks";
import path from "path";
import { readFileSync, writeFileSync, rmSync, mkdirSync, Mode, cpSync } from "fs";
import { exec } from "child_process";

// Setup env variables
setupEnvironment(path.resolve(__dirname, ".env"));
const projectName = getOrThrowFromProcess("PROJECT_NAME");

const bundleTaskOptions: BundleTaskParameters = {
  entryPoint: path.join(__dirname, "./scripts/main.ts"),
  external: ["@minecraft/server", "@minecraft/server-ui"],
  outfile: path.resolve(__dirname, "./dist/scripts/main.js"),
  minifyWhitespace: false,
  sourcemap: true,
  outputSourcemapPath: path.resolve(__dirname, "./dist/debug"),
};

const copyTaskOptions: CopyTaskParameters = {
  copyToBehaviorPacks: [`./behavior_packs/${projectName}`],
  copyToScripts: ["./dist/scripts"],
  copyToResourcePacks: [`./resource_packs/${projectName}`],
};

const mcaddonTaskOptions: ZipTaskParameters = {
  ...copyTaskOptions,
  outputFile: `./dist/packages/${projectName}.mcaddon`,
};

// Lint
task("lint", coreLint(["scripts/**/*.ts"], argv().fix));

// Build
task("typescript", tscTask());
task("bundle", bundleTask(bundleTaskOptions));
task("build", series("typescript", "bundle"));

// Clean
task("clean-local", cleanTask(DEFAULT_CLEAN_DIRECTORIES));
task("clean-collateral", cleanCollateralTask(STANDARD_CLEAN_PATHS));
task("clean", parallel("clean-local", "clean-collateral"));

// Package
task("copyArtifacts", copyTask(copyTaskOptions));
task("package", series("clean-collateral", "copyArtifacts"));

// Local Deploy used for deploying local changes directly to output via the bundler. It does a full build and package first just in case.
task(
  "local-deploy",
  watchTask(
    ["scripts/**/*.ts", "behavior_packs/**/*.{json,lang,png}", "resource_packs/**/*.{json,lang,png}"],
    series("clean-local", "build", "package")
  )
);

// Mcaddon
task("createMcaddonFile", mcaddonTask(mcaddonTaskOptions));
task("mcaddon", series("clean-local", "build", "createMcaddonFile"));

task("compile", () => {
  rmSync("dist/separated/*", {"recursive": true, "force": true});
  exec("npx tsc");
});

task("syncbp", () => {
  try {
    console.log("Synchronizing...");
    const manifestPath = path.join(__dirname + "/behavior_packs/" + projectName + "/manifest.json");
    console.log("Retrieving behavior pack manifest.json file of " + projectName + " pack...\nGetting package.json of this project...");
    const manifest = JSON.parse(readFileSync(manifestPath, { "encoding": "utf-8" }));
    console.log("manifest.json done!");
    const package_json = JSON.parse(readFileSync(path.join(__dirname + "/package.json"), { "encoding": "utf-8" }));
    console.log("package.json done!\nReplacing the dependencies of manifest.json");
    manifest["dependencies"] = [
      {
        "module_name": "@minecraft/server",
        "version": (package_json["dependencies"]["@minecraft/server"] ?? "0").replace(/\^/, "")
      },
      {
        "module_name": "@minecraft/server-ui",
        "version": (package_json["dependencies"]["@minecraft/server-ui"] ?? "0").replace(/\^/, "")
      }
    ]
    console.log("Done!\n \"dependencies\": " + JSON.stringify(manifest["dependencies"], null, 4));
    console.log("Synchronizing manifest.json file");
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 4));
    console.log("Done! manifest.json file of Behavior packs are synchronized!");
  } catch (err) { throw err };
});