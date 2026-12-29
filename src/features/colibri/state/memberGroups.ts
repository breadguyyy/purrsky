import {type MemberView, type RoleView} from '@colibri-social/sdk'

export type MemberGroups = {
  hoisted: {role: RoleView; members: MemberView[]}[]
  online: MemberView[]
  offline: MemberView[]
}

/**
 * Sorts members into the sections of the member list. Everyone appears once:
 * under their highest hoisted role while online, and under "offline" if not.
 */
export function groupMembers(
  members: readonly MemberView[],
  roles: readonly RoleView[],
  isOnline: (member: MemberView) => boolean,
): MemberGroups {
  const hoisted = roles
    .filter(role => role.hoisted)
    .sort((left, right) => right.position - left.position)
    .map(role => ({role, members: [] as MemberView[]}))
  const online: MemberView[] = []
  const offline: MemberView[] = []
  const listed = new Set<string>()

  for (const member of members) {
    if (listed.has(member.actor.did)) continue
    listed.add(member.actor.did)
    if (!isOnline(member)) {
      offline.push(member)
      continue
    }
    const group = hoisted.find(({role}) => member.roles.includes(role.rkey))
    if (group) group.members.push(member)
    else online.push(member)
  }

  return {
    hoisted: hoisted.filter(group => group.members.length > 0),
    online,
    offline,
  }
}
