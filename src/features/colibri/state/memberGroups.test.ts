import {type MemberView, type RoleView} from '@colibri-social/sdk'

import {groupMembers} from './memberGroups'

const role = (rkey: string, position: number, hoisted = true) =>
  ({rkey, name: rkey, position, hoisted}) as unknown as RoleView
const member = (name: string, ...roles: string[]) =>
  ({actor: {did: `did:plc:${name}`}, roles}) as unknown as MemberView

const names = (members: MemberView[]) =>
  members.map(entry => entry.actor.did.replace('did:plc:', ''))

it('lists everyone once, under their highest hoisted role', () => {
  const groups = groupMembers(
    [
      member('owner', 'everyone', 'mod', 'owner'),
      member('mod', 'mod'),
      member('plain', 'everyone'),
      member('mod', 'mod'),
      member('away', 'mod'),
    ],
    [role('everyone', 0, false), role('mod', 10), role('owner', 1000)],
    entry => entry.actor.did !== 'did:plc:away',
  )
  expect(
    groups.hoisted.map(group => [group.role.name, names(group.members)]),
  ).toEqual([
    ['owner', ['owner']],
    ['mod', ['mod']],
  ])
  expect(names(groups.online)).toEqual(['plain'])
  expect(names(groups.offline)).toEqual(['away'])
})
