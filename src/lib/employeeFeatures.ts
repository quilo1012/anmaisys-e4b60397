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
  /**
   * My Badge (BLOCO 177): the employee's kiosk code as a badge and QR on their phone.
   * Back on for the employee login (owner, 20/12/2026), shown as "My Badge" with no
   * mention of breaks while My Breaks stays off.
   */
  breakBadge: true,
  /**
   * My Breaks (BLOCO 176): the employee's own break used and remaining. Off on the
   * employee login while the break system is tested before going live (owner, 20/12/2026):
   * no menu row, no card or tile on the home screen, and the page sends them home.
   */
  myBreaks: false,
  /**
   * Ask for leave (BLOCO 194): the "My leave" card on the employee home screen, where the
   * employee asks for holiday or unpaid leave and withdraws a pending request. Off on the
   * employee login (owner, 22/12/2026): built and kept, not shown yet. The card is not
   * rendered, so nothing is read or sent; the database functions (`request_my_leave`,
   * `cancel_my_leave`, `my_leave_requests`) stay in production, and Annual Leave keeps
   * working for the people who decide leave.
   */
  askForLeave: false,
} as const;

export type EmployeeFeature = keyof typeof EMPLOYEE_FEATURES;

export const employeeFeatureOn = (f: EmployeeFeature): boolean => EMPLOYEE_FEATURES[f];
