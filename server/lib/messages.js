/** Fields of the outreach log that the app may read. */
export const COLUMNS = 'id, supplier_key, supplier_name, supplier, language, body, status, sent_to, sent_at, created_at'

/** Test emails are logged in the same table under this key, and kept out of the supplier threads. */
export const TEST_KEY = 'sourcelens:test-email'
