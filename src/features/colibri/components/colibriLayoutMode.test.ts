import {
  computeKeyboardBottomPadding,
  getColibriLayoutMode,
} from './colibriLayoutMode'

describe('getColibriLayoutMode', () => {
  it('returns desktop on wide web for every route', () => {
    for (const routeName of [
      'MessagesConversation',
      'ColibriDirectMessages',
      'Messages',
      'ColibriChannel',
      'ColibriThread',
      'ColibriHome',
      'ColibriSpace',
      'ColibriInbox',
      'ColibriSettings',
    ]) {
      expect(
        getColibriLayoutMode({
          routeName,
          conversation: 'convo-1',
          isWeb: true,
          gtMobile: true,
        }),
      ).toBe('desktop')
    }
  })

  it.each([
    ['mobile web', true, false],
    ['native phone', false, false],
    ['native tablet', false, true],
  ])('classifies DM routes accurately on %s', (_label, isWeb, gtMobile) => {
    expect(
      getColibriLayoutMode({
        routeName: 'MessagesConversation',
        isWeb,
        gtMobile,
      }),
    ).toBe('dm')
    expect(
      getColibriLayoutMode({
        routeName: 'ColibriDirectMessages',
        conversation: 'convo-1',
        isWeb,
        gtMobile,
      }),
    ).toBe('dm')
    expect(
      getColibriLayoutMode({
        routeName: 'ColibriDirectMessages',
        isWeb,
        gtMobile,
      }),
    ).toBe('standard')
    expect(
      getColibriLayoutMode({
        routeName: 'Messages',
        conversation: 'convo-1',
        isWeb,
        gtMobile,
      }),
    ).toBe('dm')
    expect(
      getColibriLayoutMode({
        routeName: 'Messages',
        isWeb,
        gtMobile,
      }),
    ).toBe('standard')
  })

  it.each([
    ['mobile web', true, false],
    ['native phone', false, false],
    ['native tablet', false, true],
  ])(
    'classifies channel and thread rooms accurately on %s',
    (_label, isWeb, gtMobile) => {
      expect(
        getColibriLayoutMode({
          routeName: 'ColibriChannel',
          isWeb,
          gtMobile,
        }),
      ).toBe('room')
      expect(
        getColibriLayoutMode({
          routeName: 'ColibriThread',
          isWeb,
          gtMobile,
        }),
      ).toBe('room')
    },
  )

  it('returns standard for non-conversation, non-room routes', () => {
    for (const routeName of [
      'ColibriHome',
      'ColibriSpace',
      'ColibriInbox',
      'ColibriSettings',
    ]) {
      expect(
        getColibriLayoutMode({
          routeName,
          isWeb: false,
          gtMobile: false,
        }),
      ).toBe('standard')
    }
  })
})

describe('computeKeyboardBottomPadding', () => {
  it('uses the bottom inset when the keyboard is closed', () => {
    expect(computeKeyboardBottomPadding(0, 24)).toBe(24)
  })

  it('clamps to the bottom inset while partially opening below inset height', () => {
    expect(computeKeyboardBottomPadding(-10, 24)).toBe(24)
  })

  it('tracks the keyboard height once it exceeds the bottom inset', () => {
    expect(computeKeyboardBottomPadding(-310, 24)).toBe(310)
  })

  it('returns 0 when both keyboard height and bottom inset are 0', () => {
    expect(computeKeyboardBottomPadding(0, 0)).toBe(0)
  })

  it('never returns a negative padding for unexpected positive input', () => {
    expect(computeKeyboardBottomPadding(10, 0)).toBe(0)
  })
})
