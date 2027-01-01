import {defaults} from '../schema'
import {normalizeData} from '../util'

jest.mock('#/lib/translation/bergamot/availability', () => ({
  IS_BERGAMOT_SUPPORTED: false,
}))

test('devices without the on-device models keep Google translation', () => {
  expect(defaults.translationServicePreference).toBe('google')
  expect(
    normalizeData({
      ...defaults,
      translationServicePreference: 'google',
      translationServiceDefaultsVersion: undefined,
    }).translationServicePreference,
  ).toBe('google')
})
