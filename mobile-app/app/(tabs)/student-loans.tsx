/**
 * This file and app/student-loans/index.tsx both resolve to /student-loans, so
 * a redirect to that path can land back here and loop (see reports.tsx). The
 * tab re-exports the real screen instead.
 */

export { default } from "../student-loans/index";
