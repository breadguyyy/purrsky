import React from 'react'
import {render} from '@testing-library/react-native'

import {ThemeProvider} from '#/alf'
import * as SettingsList from '../SettingsList'

jest.mock('#/state/preferences/enable-square-buttons', () => ({
  useEnableSquareButtons: () => false,
}))

jest.mock('#/platform/ui-text-view', () => {
  const {Text} = require('react-native')
  return {UITextView: Text}
})

jest.mock('#/components/Link', () => {
  const React = require('react')
  const {View} = require('react-native')
  return {
    Link: ({children, to}: {children: any; to: string}) => (
      <View testID={`link:${to}`}>
        {typeof children === 'function'
          ? children({hovered: false, pressed: false, focused: false})
          : children}
      </View>
    ),
  }
})

jest.mock('#/components/icons/Chevron', () => {
  const React = require('react')
  const {View} = require('react-native')
  return {
    ChevronRight_Stroke2_Corner0_Rounded: () => <View testID="icon-chevron" />,
  }
})

jest.mock('#/components/icons/Square', () => {
  const React = require('react')
  const {View} = require('react-native')
  return {
    SquareArrowTopRight_Stroke2_Corner0_Rounded: () => (
      <View testID="icon-external" />
    ),
  }
})

function wrap(node: React.ReactElement) {
  return render(<ThemeProvider theme="light">{node}</ThemeProvider>)
}

describe('SettingsList', () => {
  it('renders external link icon for external URLs and chevron for internal links', () => {
    const ext = wrap(
      <SettingsList.LinkItem to="https://foryou.club/turbo" label="Turbo">
        <SettingsList.ItemText>Turbo</SettingsList.ItemText>
      </SettingsList.LinkItem>,
    )
    expect(ext.getByTestId('icon-external')).toBeTruthy()
    expect(ext.queryByTestId('icon-chevron')).toBeNull()

    const internal = wrap(
      <SettingsList.LinkItem to="/settings/runes" label="Runes">
        <SettingsList.ItemText>Runes</SettingsList.ItemText>
      </SettingsList.LinkItem>,
    )
    expect(internal.getByTestId('icon-chevron')).toBeTruthy()
    expect(internal.queryByTestId('icon-external')).toBeNull()

    const bsky = wrap(
      <SettingsList.LinkItem to="https://bsky.app/profile/bsky.app" label="Bsky">
        <SettingsList.ItemText>Bsky</SettingsList.ItemText>
      </SettingsList.LinkItem>,
    )
    expect(bsky.getByTestId('icon-chevron')).toBeTruthy()
    expect(bsky.queryByTestId('icon-external')).toBeNull()
  })

  it('renders SectionHeading with header accessibility role', () => {
    const view = wrap(
      <SettingsList.SectionHeading>Notifications</SettingsList.SectionHeading>,
    )
    expect(view.getByRole('header')).toBeTruthy()
    expect(view.getByText('Notifications')).toBeTruthy()
  })
})
