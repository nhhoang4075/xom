import type { AnyConsumer } from "#src/consumer.ts";

import { chatMentionNotifier } from "#src/consumers/chat-mention-notifier.ts";
import { collabRewardsConsumer } from "#src/consumers/collab-rewards.ts";
import { focusCheckNotifier } from "#src/consumers/focus-check-notifier.ts";
import { focusRewardsConsumer } from "#src/consumers/focus-rewards.ts";
import { gatheringRewardsConsumer } from "#src/consumers/gathering-rewards.ts";
import { joinRequestNotifier } from "#src/consumers/join-request-notifier.ts";
import { meetupReminderScheduler } from "#src/consumers/meetup-reminder-scheduler.ts";
import { meetupRewardsConsumer } from "#src/consumers/meetup-rewards.ts";
import { notificationPushNotifier } from "#src/consumers/notification-push-notifier.ts";
import { socialNotificationsConsumer } from "#src/consumers/social-notifications.ts";
import { spaceEventNotifier } from "#src/consumers/space-event-notifier.ts";

import { thanksRewardsConsumer } from "#src/consumers/thanks-rewards.ts";

export const consumers: readonly AnyConsumer[] = [
  gatheringRewardsConsumer,
  focusRewardsConsumer,
  focusCheckNotifier,
  collabRewardsConsumer,
  meetupRewardsConsumer,
  chatMentionNotifier,
  thanksRewardsConsumer,
  socialNotificationsConsumer,
  spaceEventNotifier,
  joinRequestNotifier,
  meetupReminderScheduler,
  notificationPushNotifier,
];
