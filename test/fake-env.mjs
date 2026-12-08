// Imported first by every test: the fake Atlas is on for the test and for every process it starts, which
// inherit it. The gate (skills/blockout/scripts/atlas.mjs) then never reads ATLASCLOUD_API_KEY or the
// Keychain, and sends nothing but to the fake on this Mac (atlas-fake.mjs): a test can never spend.
// A test gives the fake's key in PRONTEND_ATLAS_FAKE_KEY.
process.env.PRONTEND_ATLAS = 'fake'
delete process.env.ATLASCLOUD_API_KEY
delete process.env.ATLASCLOUD_API_BASE
