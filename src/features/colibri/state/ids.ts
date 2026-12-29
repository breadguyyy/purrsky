import {asSpaceRef} from '@colibri-social/lib'
import {type Did, type SpaceRef} from '@colibri-social/sdk'

/** Route params arrive as strings; SDK methods brand the same DID. */
export function asColibriDid(value: string): Did {
  return value as Did
}

/** Route params arrive as strings; SDK methods brand the same space ref. */
export function asColibriSpaceRef(value: string): SpaceRef {
  return asSpaceRef(value)
}
