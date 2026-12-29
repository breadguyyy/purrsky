import {useEffect, useState} from 'react'
import {ScrollView, View} from 'react-native'
import {Image} from 'expo-image'
import {type LegacyCommunityView} from '@colibri-social/sdk'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQuery, useQueryClient} from '@tanstack/react-query'

import {type NavigationProp} from '#/lib/routes/types'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {accentForeground} from '#/features/themes/accentForeground'
import {HoverPressable as Pressable} from '../components/HoverPressable'
import {ColibriAuthGate, useColibriRuntime} from '../runtime/provider'
import {asColibriDid} from '../state/ids'
import {colibriKeys} from '../state/keys'
import {colibriEventBus} from '../state/liveSync'

export function ColibriLegacySpaceScreen() {
  return (
    <ColibriAuthGate>
      <LegacySpaces />
    </ColibriAuthGate>
  )
}

function LegacySpaces() {
  const {t: l} = useLingui()
  const t = useTheme()
  const navigation = useNavigation<NavigationProp>()
  const queryClient = useQueryClient()
  const {runtime} = useColibriRuntime()
  const [migrating, setMigrating] = useState<string | undefined>()
  const [progress, setProgress] = useState<string>('')
  const [error, setError] = useState('')

  const legacy = useQuery({
    queryKey: ['colibriLegacy'],
    queryFn: async (): Promise<LegacyCommunityView[]> => {
      if (!runtime) return []
      return runtime.client.spaces.communities.listLegacy()
    },
    enabled: !!runtime,
  })

  useEffect(() => {
    return colibriEventBus.subscribe(event => {
      if (event.type !== 'communityProgress') return
      setProgress(
        event.message ?? `${event.step} (${event.completed}/${event.total})`,
      )
    })
  }, [])

  const migrate = async (community: LegacyCommunityView) => {
    if (!runtime || migrating) return
    setMigrating(community.did)
    setError('')
    setProgress('')
    try {
      await runtime.client.spaces.communities.migrateLegacy(
        asColibriDid(community.did),
      )
      await queryClient.invalidateQueries({queryKey: colibriKeys.communities()})
      await queryClient.invalidateQueries({queryKey: ['colibriLegacy']})
      navigation.navigate('ColibriSpace', {space: community.did})
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setMigrating(undefined)
    }
  }

  return (
    <ScrollView
      style={[a.flex_1, t.atoms.bg]}
      contentContainerStyle={[
        a.p_lg,
        a.gap_md,
        {maxWidth: 640, width: '100%', alignSelf: 'center'},
      ]}>
      <Text style={[a.text_2xl, a.font_bold]}>
        <Trans>Migrate a community</Trans>
      </Text>
      <Text style={[t.atoms.text_contrast_medium]}>
        <Trans>
          Communities from before Spaces can be moved here. Migration creates a
          Space with one channel per legacy channel.
        </Trans>
      </Text>
      {error ? <Admonition type="error">{error}</Admonition> : null}
      {progress ? <Admonition type="info">{progress}</Admonition> : null}
      {legacy.isLoading ? (
        <Loader size="lg" />
      ) : legacy.data?.length ? (
        legacy.data.map(community => (
          <View
            key={community.did}
            style={[a.p_md, a.rounded_md, a.gap_sm, t.atoms.bg_contrast_25]}>
            <View style={[a.flex_row, a.align_center, a.gap_md]}>
              {community.picture ? (
                <Image
                  source={{uri: community.picture}}
                  style={{width: 40, height: 40, borderRadius: 8}}
                />
              ) : null}
              <View style={[a.flex_1]}>
                <Text style={[a.font_semi_bold]}>{community.name}</Text>
                {community.handle ? (
                  <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                    @{community.handle}
                  </Text>
                ) : null}
              </View>
            </View>
            {community.description ? (
              <Text>{community.description}</Text>
            ) : null}
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {l`${community.memberCount ?? 0} members · ${community.channelCount ?? 0} channels`}
            </Text>
            {community.viewerIsAdmin ? (
              <Pressable
                accessibilityRole="button"
                disabled={!!migrating}
                onPress={() => void migrate(community)}
                style={[
                  a.p_sm,
                  a.rounded_md,
                  a.align_center,
                  {backgroundColor: t.palette.primary_500},
                ]}>
                <Text
                  style={[
                    a.font_semi_bold,
                    {color: accentForeground(t, t.palette.primary_500)},
                  ]}>
                  {migrating === community.did ? (
                    <Trans>Migrating…</Trans>
                  ) : (
                    <Trans>Migrate community</Trans>
                  )}
                </Text>
              </Pressable>
            ) : (
              <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                <Trans>Only an administrator can migrate this community.</Trans>
              </Text>
            )}
          </View>
        ))
      ) : (
        <Text style={[t.atoms.text_contrast_medium]}>
          <Trans>There are no legacy communities to migrate.</Trans>
        </Text>
      )}
    </ScrollView>
  )
}
