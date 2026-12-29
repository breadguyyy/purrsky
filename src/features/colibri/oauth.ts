import {getMissingScopeSets} from '@colibri-social/lib'

/**
 * Whether a stored OAuth grant covers Colibri's permission sets, wildcard RPCs,
 * emoji collections, and blob uploads. `transition:generic` covers blobs on
 * older transition grants; Colibri's explicit scope requests the wildcard blob
 * scope.
 */
export function isColibriScopeGranted(scope: string | undefined): boolean {
  if (!scope) return false
  if (getMissingScopeSets(scope).length > 0) return false
  return scope
    .split(/\s+/)
    .some(token => token === 'blob:*/*' || token === 'transition:generic')
}
