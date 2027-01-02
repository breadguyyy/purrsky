import {useCallback, useMemo, useState} from 'react'
import {Pressable, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
  type NavigationProp,
} from '#/lib/routes/types'
import {SHARP_CORNERS} from '#/lib/shapes'
import {useEnableSquareButtons} from '#/state/preferences/enable-square-buttons'
import {List} from '#/view/com/util/List'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {ArrowTopRight_Stroke2_Corner0_Rounded as ExternalIcon} from '#/components/icons/Arrow'
import * as Layout from '#/components/Layout'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {ForumCommentRow} from '../components/ForumCommentRow'
import {ForumPostCard} from '../components/ForumPostCard'
import {getForumProvider} from '../providers/registry'
import {useForumThreadByRefQuery} from '../state/queries'
import {buildVisibleComments} from '../threadTree'
import {type ForumCommentSort} from '../types'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'ForumThread'>

export function ForumThreadScreen({route}: Props) {
  const {
    provider: providerId,
    community: communityParam,
    author,
    rkey,
    host,
    postUri,
  } = route.params

  const t = useTheme()
  const {t: l} = useLingui()
  const openLink = useOpenLink()
  const navigation = useNavigation<NavigationProp>()
  const shapePreference = useEnableSquareButtons()
  const sharp = shapePreference === 'sharp' && SHARP_CORNERS

  const provider = getForumProvider(providerId, host)
  const effectiveHost = host ?? provider?.defaultHost
  const [commentSort, setCommentSort] = useState<ForumCommentSort>('best')
  const [collapsedUris, setCollapsedUris] = useState<Set<string>>(
    () => new Set(),
  )

  const getCommentSortLabel = (option: ForumCommentSort) => {
    switch (option) {
      case 'best':
        return l`Best`
      case 'new':
        return l`New`
      case 'top':
        return l`Top`
      case 'drama':
        return l`Drama`
    }
  }

  const threadQuery = useForumThreadByRefQuery({
    providerId,
    host: effectiveHost,
    community: communityParam,
    author,
    rkey,
    postUri,
    sort: commentSort,
  })

  const thread = threadQuery.data
  const post = thread?.post
  const visibleComments = useMemo(
    () => buildVisibleComments(thread?.comments ?? [], collapsedUris),
    [thread?.comments, collapsedUris],
  )

  const toggleCollapse = useCallback((uri: string) => {
    setCollapsedUris(prev => {
      const next = new Set(prev)
      if (next.has(uri)) next.delete(uri)
      else next.add(uri)
      return next
    })
  }, [])

  const openCommunity = useCallback(() => {
    const targetCommunity =
      thread?.community?.handle || post?.communityHandle || communityParam
    navigation.navigate('ForumCommunity', {
      provider: providerId,
      community: targetCommunity,
      host: host,
    })
  }, [
    navigation,
    thread?.community?.handle,
    post?.communityHandle,
    communityParam,
    providerId,
    host,
  ])

  const webUrl =
    post?.webUrl ??
    (provider
      ? provider.buildWebUrl({
          kind: 'post',
          providerId,
          host: effectiveHost ?? provider.defaultHost,
          community: communityParam,
          author,
          rkey,
        })
      : undefined)

  const headerTitle =
    thread?.community?.name ?? post?.communityName ?? communityParam

  return (
    <Layout.Screen testID="forumThreadScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content align="left">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={headerTitle}
            onPress={openCommunity}>
            <Layout.Header.TitleText>{headerTitle}</Layout.Header.TitleText>
          </Pressable>
        </Layout.Header.Content>
        {webUrl ? (
          <Layout.Header.Slot>
            <Button
              label={l`Open on web`}
              size="small"
              color="secondary"
              shape="round"
              onPress={() => void openLink(webUrl)}>
              <ButtonIcon icon={ExternalIcon} />
            </Button>
          </Layout.Header.Slot>
        ) : null}
      </Layout.Header.Outer>

      {!post ? (
        <View style={[a.flex_1, a.px_xl, a.py_3xl, a.align_center, a.gap_md]}>
          {!provider ? (
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              <Trans>Unsupported forum provider.</Trans>
            </Text>
          ) : threadQuery.isLoading ? (
            <Loader size="lg" />
          ) : (
            <>
              <Text style={[a.text_sm, a.text_center, t.atoms.text_contrast_medium]}>
                {threadQuery.error instanceof Error
                  ? threadQuery.error.message
                  : l`Failed to load forum thread.`}
              </Text>
              <Button
                label={l`Retry`}
                size="small"
                color="secondary"
                onPress={() => void threadQuery.refetch()}>
                <ButtonText>
                  <Trans>Retry</Trans>
                </ButtonText>
              </Button>
            </>
          )}
        </View>
      ) : (
        <List
          data={visibleComments}
          keyExtractor={row => row.item.uri}
          sideBorders
          refreshing={threadQuery.isRefetching}
          onRefresh={() => void threadQuery.refetch()}
          contentContainerStyle={{paddingBottom: 96}}
          ListHeaderComponent={
            <View>
              <ForumPostCard
                post={post}
                variant="detail"
                onPressCommunity={openCommunity}
              />

              <View
                style={[
                  a.px_lg,
                  a.py_sm,
                  a.flex_row,
                  a.align_center,
                  a.justify_between,
                  a.gap_sm,
                  t.atoms.bg_contrast_25,
                  a.border_b,
                  t.atoms.border_contrast_low,
                ]}>
                <Text
                  style={[a.text_xs, t.atoms.text_contrast_medium, a.flex_1]}>
                  <Trans>
                    Read-only preview — vote or reply on web for now.
                  </Trans>
                </Text>
                {webUrl ? (
                  <Button
                    label={l`Open on web`}
                    size="tiny"
                    color="secondary"
                    onPress={() => void openLink(webUrl)}>
                    <ButtonText>
                      <Trans>Open</Trans>
                    </ButtonText>
                  </Button>
                ) : null}
              </View>

              {provider ? (
                <View
                  style={[
                    a.px_lg,
                    a.py_sm,
                    a.flex_row,
                    a.align_center,
                    a.gap_xs,
                    a.border_b,
                    t.atoms.border_contrast_low,
                    t.atoms.bg,
                  ]}>
                  {provider.capabilities.commentSorts.map(option => (
                    <Pressable
                      key={option}
                      accessibilityRole="button"
                      accessibilityState={{selected: commentSort === option}}
                      onPress={() => setCommentSort(option)}
                      style={[
                        a.px_sm,
                        a.py_2xs,
                        a.rounded_full,
                        commentSort === option
                          ? {backgroundColor: t.palette.primary_100}
                          : t.atoms.bg_contrast_25,
                        sharp,
                      ]}>
                      <Text
                        style={[
                          a.text_xs,
                          a.font_semi_bold,
                          commentSort === option
                            ? {color: t.palette.primary_600}
                            : t.atoms.text_contrast_medium,
                        ]}>
                        {getCommentSortLabel(option)}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </View>
          }
          renderItem={({item}) => (
            <ForumCommentRow
              row={item}
              postAuthorDid={post.author.did}
              onToggleCollapse={toggleCollapse}
            />
          )}
          ListEmptyComponent={
            <View style={[a.px_xl, a.py_2xl, a.align_center]}>
              <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                <Trans>No comments yet.</Trans>
              </Text>
            </View>
          }
        />
      )}
    </Layout.Screen>
  )
}
