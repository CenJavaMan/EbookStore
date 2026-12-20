/**
 * Demo mode (DEMO_MODE=true): for a public showcase or test deployment. The site shows a
 * banner, tells search engines to stay away, and should never hold real customer data.
 */
export const isDemoMode = (): boolean => process.env.DEMO_MODE === 'true'
