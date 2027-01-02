import {useState} from 'react'
import {Pressable, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {type CommonNavigatorParams} from '#/lib/routes/types'
import {makeRecordUri} from '#/lib/strings/url-helpers'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {usePostQuery} from '#/state/queries/post'
import {useSession} from '#/state/session'
import {Post} from '#/view/com/post/Post'
import {atoms as a, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import * as Layout from '#/components/Layout'
import {SimpleInlineLinkText} from '#/components/Link'
import {Loader} from '#/components/Loader'
import * as ProfileCard from '#/components/ProfileCard'
import {Text} from '#/components/Typography'
import {ForYouApiError} from '../api'
import {FORYOU_ORIGIN} from '../pure'
import {useForYouContextQuery, useForYouExplainQuery} from '../state/queries'

function SectionHeader({
  title,
  subtitle,
}: {
  title: string
  subtitle?: string
}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.px_lg,
        a.py_sm,
        a.border_b,
        t.atoms.bg_contrast_25,
        t.atoms.border_contrast_low,
      ]}>
      <Text style={[a.text_sm, a.font_bold, t.atoms.text]}>{title}</Text>
      {subtitle ? (
        <Text style={[a.text_xs, t.atoms.text_contrast_medium, a.mt_2xs]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  )
}

export function ForYouPostExplainScreen({
  route,
}: NativeStackScreenProps<CommonNavigatorParams, 'ForYouPostExplain'>) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {hasSession} = useSession()
  const moderationOpts = useModerationOpts()
  const {name, rkey} = route.params
  const postUri = makeRecordUri(name, 'app.bsky.feed.post', rkey)

  const postQuery = usePostQuery(postUri)
  const explainQuery = useForYouExplainQuery(postUri)

  return (
    <Layout.Screen testID="forYouPostExplainScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Why recommended</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>

      <Layout.Content>
        {!hasSession ? (
          <View style={[a.p_lg]}>
            <Admonition type="info">
              <Trans>Sign in to see why For You recommended this post.</Trans>
            </Admonition>
          </View>
        ) : null}

        {postQuery.data ? (
          <View>
            <SectionHeader title={l`Selected post`} />
            <Post post={postQuery.data} hideTopBorder />
          </View>
        ) : null}

        {explainQuery.isLoading ? (
          <View style={[a.py_2xl, a.align_center]}>
            <Loader size="lg" />
          </View>
        ) : explainQuery.isError ? (
          <View style={[a.p_lg, a.gap_md, a.align_center]}>
            <Text style={[a.text_sm, t.atoms.text_contrast_medium, a.text_center]}>
              {explainQuery.error instanceof Error
                ? explainQuery.error.message
                : l`Could not load recommendation explanation.`}
            </Text>
            <Button
              label={l`Retry`}
              size="small"
              color="secondary"
              variant="solid"
              onPress={() => void explainQuery.refetch()}>
              <ButtonText>
                <Trans>Retry</Trans>
              </ButtonText>
            </Button>
          </View>
        ) : explainQuery.data ? (
          <>
            <SectionHeader
              title={l`Your seed likes`}
              subtitle={l`Posts you liked that led to this recommendation`}
            />
            {explainQuery.data.sourceItems.length === 0 ? (
              <View style={[a.p_lg]}>
                <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                  <Trans>No seed likes were found for this post.</Trans>
                </Text>
              </View>
            ) : (
              explainQuery.data.sourceItems.map(item => (
                <View key={item.uri}>
                  <View
                    style={[
                      a.px_lg,
                      a.pt_sm,
                      a.flex_row,
                      a.justify_between,
                      a.align_center,
                    ]}>
                    <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
                      {l`${item.numCoraters} shared likers`}
                    </Text>
                    <Text style={[a.text_xs, t.atoms.text_contrast_low]}>
                      {`score ${item.score.toFixed(2)}`}
                    </Text>
                  </View>
                  <Post post={item.post} hideTopBorder />
                </View>
              ))
            )}

            <SectionHeader
              title={l`Co-raters`}
              subtitle={l`People whose likes bridged your taste to this post`}
            />
            {explainQuery.data.sourceCoraters.length === 0 ? (
              <View style={[a.p_lg]}>
                <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                  <Trans>No co-raters reported for this post.</Trans>
                </Text>
              </View>
            ) : (
              explainQuery.data.sourceCoraters.map(corater => (
                <View
                  key={corater.did}
                  style={[
                    a.px_lg,
                    a.py_sm,
                    a.border_b,
                    t.atoms.border_contrast_low,
                    a.gap_xs,
                  ]}>
                  <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
                    {l`${corater.numCoratedItems} shared likes · score ${corater.score.toFixed(2)}`}
                  </Text>
                  {moderationOpts ? (
                    <ProfileCard.Default
                      profile={corater.profile}
                      moderationOpts={moderationOpts}
                    />
                  ) : null}
                </View>
              ))
            )}
          </>
        ) : null}
      </Layout.Content>
    </Layout.Screen>
  )
}

export function ForYouPostContextScreen({
  route,
}: NativeStackScreenProps<CommonNavigatorParams, 'ForYouPostContext'>) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {hasSession} = useSession()
  const {name, rkey} = route.params
  const postUri = makeRecordUri(name, 'app.bsky.feed.post', rkey)

  const [tab, setTab] = useState<'prior' | 'quoted'>('prior')
  const postQuery = usePostQuery(postUri)
  const contextQuery = useForYouContextQuery(postUri)

  const quota = contextQuery.data?.freeQuota
  const isTurboError =
    contextQuery.error instanceof ForYouApiError &&
    contextQuery.error.code === 'TurboSubscriptionRequired'
  const items =
    tab === 'quoted'
      ? (contextQuery.data?.quotedPosts ?? [])
      : (contextQuery.data?.priorPosts ?? [])

  return (
    <Layout.Screen testID="forYouPostContextScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>Find context</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>

      <Layout.Content>
        {!hasSession ? (
          <View style={[a.p_lg]}>
            <Admonition type="info">
              <Trans>Sign in to look up post context via For You.</Trans>
            </Admonition>
          </View>
        ) : null}

        {quota ? (
          <View
            style={[
              a.px_lg,
              a.py_sm,
              a.border_b,
              t.atoms.bg_contrast_25,
              t.atoms.border_contrast_low,
              a.flex_row,
              a.align_center,
              a.justify_between,
              a.gap_sm,
            ]}>
            <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text]}>
              {l`${quota.remaining} of ${quota.limit} free lookups left this week`}
            </Text>
            <SimpleInlineLinkText
              to={quota.subscribe_url || `${FORYOU_ORIGIN}/turbo`}
              label={l`Get Turbo`}>
              <Trans>Get Turbo</Trans>
            </SimpleInlineLinkText>
          </View>
        ) : null}

        {postQuery.data ? (
          <View>
            <SectionHeader title={l`Selected post`} />
            <Post post={postQuery.data} hideTopBorder />
          </View>
        ) : null}

        <View
          style={[
            a.flex_row,
            a.border_b,
            a.border_t,
            t.atoms.border_contrast_low,
          ]}>
          {(
            [
              {
                id: 'prior',
                label: l`Prior posts (${contextQuery.data?.priorPosts.length ?? 0})`,
              },
              {
                id: 'quoted',
                label: l`Most quoted (${contextQuery.data?.quotedPosts.length ?? 0})`,
              },
            ] as const
          ).map(entry => {
            const active = tab === entry.id
            return (
              <Pressable
                key={entry.id}
                accessibilityRole="tab"
                accessibilityState={{selected: active}}
                onPress={() => setTab(entry.id)}
                style={[
                  a.flex_1,
                  a.py_md,
                  a.align_center,
                  active
                    ? {
                        borderBottomWidth: 3,
                        borderBottomColor: t.palette.primary_500,
                      }
                    : {borderBottomWidth: 3, borderBottomColor: 'transparent'},
                ]}>
                <Text
                  style={[
                    a.text_sm,
                    a.font_semi_bold,
                    active ? t.atoms.text : t.atoms.text_contrast_medium,
                  ]}>
                  {entry.label}
                </Text>
              </Pressable>
            )
          })}
        </View>

        {contextQuery.isLoading ? (
          <View style={[a.py_2xl, a.align_center]}>
            <Loader size="lg" />
          </View>
        ) : contextQuery.isError ? (
          <View style={[a.p_lg, a.gap_md, a.align_center]}>
            <Text style={[a.text_sm, t.atoms.text_contrast_medium, a.text_center]}>
              {contextQuery.error instanceof Error
                ? contextQuery.error.message
                : l`Could not load post context.`}
            </Text>
            {isTurboError ? (
              <SimpleInlineLinkText
                to={
                  (contextQuery.error as ForYouApiError).subscribeUrl ||
                  `${FORYOU_ORIGIN}/turbo`
                }
                label={l`Subscribe to For You Turbo`}>
                <Trans>Subscribe to For You Turbo</Trans>
              </SimpleInlineLinkText>
            ) : (
              <Button
                label={l`Retry`}
                size="small"
                color="secondary"
                variant="solid"
                onPress={() => void contextQuery.refetch()}>
                <ButtonText>
                  <Trans>Retry</Trans>
                </ButtonText>
              </Button>
            )}
          </View>
        ) : items.length === 0 ? (
          <View style={[a.p_lg]}>
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {contextQuery.data?.numInputRatings === 0 ? (
                <Trans>
                  This post is not in the For You database yet (or is older than
                  90 days).
                </Trans>
              ) : (
                <Trans>No clear context found for this post yet.</Trans>
              )}
            </Text>
          </View>
        ) : (
          items.map(item => (
            <View key={item.uri}>
              <View
                style={[
                  a.px_lg,
                  a.pt_sm,
                  a.flex_row,
                  a.justify_between,
                  a.align_center,
                ]}>
                <Text style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
                  {tab === 'quoted'
                    ? l`${item.metaCount} quotes · ${item.secondaryCount ?? 0} co-rater likes`
                    : l`${item.metaCount} shared likers`}
                </Text>
                <Text style={[a.text_xs, t.atoms.text_contrast_low]}>
                  {`score ${item.score.toFixed(2)}`}
                </Text>
              </View>
              <Post post={item.post} hideTopBorder />
            </View>
          ))
        )}
      </Layout.Content>
    </Layout.Screen>
  )
}
