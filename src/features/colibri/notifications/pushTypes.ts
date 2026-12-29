import {type ColibriRuntime} from '../runtime/createColibriRuntime'
import {type ColibriPushStatus} from './pushStatus'

export type PushStatusReporter = (state: {
  status: ColibriPushStatus
  error?: string
}) => void

export type ActivatePush = (
  runtime: ColibriRuntime,
  report: PushStatusReporter,
) => Promise<() => Promise<void> | void>
