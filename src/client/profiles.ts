import { WORKSPACE_KEY } from './bridge'

export interface SessionProfile {
  id: string
  label: string
}

export interface SessionProfileState {
  profiles: SessionProfile[]
  selectedId: string
}

export const DEFAULT_PROFILE_ID = 'default'
const PROFILES_KEY = 'tw-dsh-browser:session-profiles:v1'
const SELECTED_PROFILE_KEY = 'tw-dsh-browser:selected-profile:v1'

function isProfile(value: unknown): value is SessionProfile {
  if (value === null || typeof value !== 'object') return false
  const profile = value as Partial<SessionProfile>
  return (
    typeof profile.id === 'string' &&
    profile.id !== DEFAULT_PROFILE_ID &&
    typeof profile.label === 'string' &&
    profile.label !== ''
  )
}

/**
 * Profiles are names for separate DSH Desktop browser partitions. DSH keys
 * those partitions by the workspace string we pass to acquire(); the partition
 * itself only exists for the current application process.
 */
export function workspaceKeyForProfile(profileId: string | null | undefined): string {
  if (profileId === null || profileId === undefined || profileId === DEFAULT_PROFILE_ID) {
    return WORKSPACE_KEY
  }
  return `${WORKSPACE_KEY}:profile:${encodeURIComponent(profileId)}`
}

export function loadSessionProfileState(defaultLabel: string): SessionProfileState {
  const profiles: SessionProfile[] = [{ id: DEFAULT_PROFILE_ID, label: defaultLabel }]
  try {
    const raw = globalThis.localStorage.getItem(PROFILES_KEY)
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) {
        for (const entry of parsed) {
          if (!isProfile(entry)) continue
          if (profiles.some((profile) => profile.id === entry.id)) continue
          profiles.push(entry)
        }
      }
    }
  } catch {
    // A malformed or unavailable store falls back to the default profile.
  }
  let selectedId = DEFAULT_PROFILE_ID
  try {
    const stored = globalThis.localStorage.getItem(SELECTED_PROFILE_KEY)
    if (stored !== null && profiles.some((profile) => profile.id === stored)) selectedId = stored
  } catch {
    // Use the default profile when storage is unavailable.
  }
  return { profiles, selectedId }
}

export function saveSessionProfileState(state: SessionProfileState): void {
  try {
    globalThis.localStorage.setItem(
      PROFILES_KEY,
      JSON.stringify(state.profiles.filter((profile) => profile.id !== DEFAULT_PROFILE_ID)),
    )
    globalThis.localStorage.setItem(SELECTED_PROFILE_KEY, state.selectedId)
  } catch {
    // Profile names are a convenience; the live partitions are unaffected.
  }
}
