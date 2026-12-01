interface ImportMetaEnv {
  /** Clerk publishable key. Unset builds are guest-only and never load Clerk. */
  readonly VITE_CLERK_PUBLISHABLE_KEY?: string;
}
