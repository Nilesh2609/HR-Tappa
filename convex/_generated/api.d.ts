/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as employees from "../employees.js";
import type * as health from "../health.js";
import type * as jobs from "../jobs.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_notify from "../lib/notify.js";
import type * as lib_planTaps from "../lib/planTaps.js";
import type * as lib_staff from "../lib/staff.js";
import type * as lib_tokens from "../lib/tokens.js";
import type * as localSeed from "../localSeed.js";
import type * as locations from "../locations.js";
import type * as notifications from "../notifications.js";
import type * as paperRead from "../paperRead.js";
import type * as paperSheets from "../paperSheets.js";
import type * as report from "../report.js";
import type * as rota from "../rota.js";
import type * as seed from "../seed.js";
import type * as setup from "../setup.js";
import type * as shifts from "../shifts.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  employees: typeof employees;
  health: typeof health;
  jobs: typeof jobs;
  "lib/auth": typeof lib_auth;
  "lib/notify": typeof lib_notify;
  "lib/planTaps": typeof lib_planTaps;
  "lib/staff": typeof lib_staff;
  "lib/tokens": typeof lib_tokens;
  localSeed: typeof localSeed;
  locations: typeof locations;
  notifications: typeof notifications;
  paperRead: typeof paperRead;
  paperSheets: typeof paperSheets;
  report: typeof report;
  rota: typeof rota;
  seed: typeof seed;
  setup: typeof setup;
  shifts: typeof shifts;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
