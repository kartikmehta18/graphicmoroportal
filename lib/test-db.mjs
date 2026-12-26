// Reads the TEST_DB switch from the settings file. Used by next.config.ts and scripts/dev.mjs.
const ON = ["true", "1", "yes", "on"];
const OFF = ["", "false", "0", "no", "off"];

/** @param {string} name @param {string | undefined} value @param {string} fallback */
function address(name, value, fallback) {
  const text = value?.trim() || fallback;
  const m = /^([\w.-]+):(\d{1,5})$/.exec(text);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 65535) throw new Error(`${name} must look like 127.0.0.1:8081, but it is "${text}".`);
  return { host: m[1], port: Number(m[2]), text };
}

/**
 * TEST_DB=true uses the test database; false or empty uses the real one. Anything else stops the app,
 * so a typing mistake can never send test data to the real database.
 * @param {Record<string, string | undefined>} env
 */
export function readTestDb(env) {
  // The automated tests set this directly and always use their own fixed addresses.
  if (env.NEXT_PUBLIC_USE_EMULATORS === "1") {
    return { on: true, automated: true, db: address("", "", "127.0.0.1:8080"), login: address("", "", "127.0.0.1:9099"), folder: "" };
  }
  const value = (env.TEST_DB ?? "").trim().toLowerCase();
  if (!ON.includes(value) && !OFF.includes(value)) throw new Error(`TEST_DB must be true or false, but it is "${env.TEST_DB}".`);
  const on = ON.includes(value);
  return {
    on,
    automated: false,
    db: address("TEST_DB_ADDRESS", on ? env.TEST_DB_ADDRESS : "", "127.0.0.1:8081"),
    login: address("TEST_LOGIN_ADDRESS", on ? env.TEST_LOGIN_ADDRESS : "", "127.0.0.1:9098"),
    folder: env.TEST_DB_FOLDER?.trim() || "./.test-db",
  };
}
