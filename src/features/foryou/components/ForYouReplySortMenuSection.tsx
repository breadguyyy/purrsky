import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {type NavigationProp} from '#/lib/routes/types'
import {useSession} from '#/state/session'
import * as InlineMenu from '#/components/InlineMenu'
import {REPLY_SORT_PRESETS} from '../pure'
import {setPersonalizedReplySortEnabled, useForYouStore} from '../state/store'

export function ForYouReplySortMenuSection({
  sort,
  setSort,
}: {
  sort: string
  setSort: (sort: string) => void
}) {
  const {t: l} = useLingui()
  const {hasSession} = useSession()
  const navigation = useNavigation<NavigationProp>()
  const store = useForYouStore()

  if (!hasSession || !store.enabled) return null

  const presetLabel =
    store.replySortPreset === 'custom'
      ? l`Custom`
      : REPLY_SORT_PRESETS[store.replySortPreset].label
  const isActive = store.personalizedReplySortEnabled && sort === 'top'

  return (
    <>
      <InlineMenu.LabelText>{l`For You`}</InlineMenu.LabelText>
      <InlineMenu.Item
        label={
          store.personalizedReplySortEnabled
            ? l`Disable For You reply sort`
            : l`Enable For You reply sort`
        }
        onPress={() => {
          const next = !store.personalizedReplySortEnabled
          setPersonalizedReplySortEnabled(next)
          if (next && sort !== 'top') {
            setSort('top')
          }
        }}>
        <InlineMenu.ItemRadio selected={isActive} />
        <InlineMenu.ItemText>
          {store.personalizedReplySortEnabled
            ? l`For You sort (${presetLabel})`
            : l`For You reply sort`}
        </InlineMenu.ItemText>
      </InlineMenu.Item>
      <InlineMenu.Item
        label={l`For You settings`}
        onPress={() => navigation.navigate('ForYouSettings')}>
        <InlineMenu.ItemText>{l`For You settings`}</InlineMenu.ItemText>
      </InlineMenu.Item>
    </>
  )
}
