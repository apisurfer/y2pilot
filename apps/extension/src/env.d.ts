// Build-time settings. `make build LOCAL=1` sets them to the local servers; without
// them the extension uses production (see src/lib/config.ts).
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_SITE_URL?: string;
}
