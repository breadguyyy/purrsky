import {type ActivatePush} from './pushTypes'

export type {ActivatePush, PushStatusReporter} from './pushTypes'

export const activatePush: ActivatePush = (_runtime, report) => {
  report({status: 'unsupported'})
  return Promise.resolve(() => {})
}
