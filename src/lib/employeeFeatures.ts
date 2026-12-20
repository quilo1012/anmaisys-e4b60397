/**
 * Employee app features that are switched off for the employee login, kept whole so
 * they can come back with one change here (owner's request, 20/12/2026).
 *
 * Off means: no menu row for the employee login, and a typed address or old bookmark
 * lands on the employee's home screen (`EmployeeFeatureGate` in App.tsx). The page, its
 * route, its database functions and every record stay as they are, and every other role
 * that holds the page's permission still opens it.
 *
 * To bring a feature back, set it to `true`. Nothing else needs to change.
 */
export const EMPLOYEE_FEATURES = {
  /** My Break Badge (BLOCO 177): the employee's kiosk code as a badge and QR on their phone. */
  breakBadge: false,
  /**
   * My Breaks (BLOCO 176): the employee's own break used and remaining. Off on the
   * employee login while the break system is tested before going live (owner, 20/12/2026):
   * no menu row, no card or tile on the home screen, and the page sends them home.
   */
  myBreaks: false,
} as const;

export type EmployeeFeature = keyof typeof EMPLOYEE_FEATURES;

export const employeeFeatureOn = (f: EmployeeFeature): boolean => EMPLOYEE_FEATURES[f];
