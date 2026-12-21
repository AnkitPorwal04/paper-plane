// Validates the app version string from APP_VERSION (a CI tag's vX.Y.Z with the v already stripped).
// Returns null when unset, the value when it matches X.Y.Z, and throws otherwise.
const PATTERN = /^\d+\.\d+\.\d+$/;

export function appVersion(value) {
  if (value === undefined || value === '') return null;
  if (!PATTERN.test(value)) {
    throw new Error(`APP_VERSION must be X.Y.Z (got ${JSON.stringify(value)})`);
  }
  return value;
}
